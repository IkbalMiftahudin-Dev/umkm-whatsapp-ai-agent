-- 0002_rls_and_functions.sql
-- Enables Row Level Security (RLS) across all multi-tenant tables
-- and defines atomic stock decrement function to prevent race conditions.

-- ============================================================================
-- 1. Helper function to resolve active tenant_id from session or Supabase JWT
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT COALESCE(
        NULLIF(current_setting('app.current_tenant_id', true), '')::UUID,
        NULLIF((auth.jwt() -> 'app_metadata' ->> 'tenant_id'), '')::UUID
    );
$$;

-- ============================================================================
-- 2. Enable Row Level Security (RLS) on all tables
-- ============================================================================
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. Tenant Isolation Policies
-- Note: Wrapping current_tenant_id() in (SELECT ...) enables Postgres initPlan
-- caching so the function is evaluated once per statement rather than per row.
-- ============================================================================

-- tenants
CREATE POLICY tenants_isolation_select ON tenants
    FOR SELECT TO authenticated
    USING (id = (SELECT public.current_tenant_id()));

CREATE POLICY tenants_isolation_update ON tenants
    FOR UPDATE TO authenticated
    USING (id = (SELECT public.current_tenant_id()))
    WITH CHECK (id = (SELECT public.current_tenant_id()));

-- tenant_users
CREATE POLICY tenant_users_isolation_all ON tenant_users
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- products
CREATE POLICY products_isolation_all ON products
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- orders
CREATE POLICY orders_isolation_all ON orders
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- order_items
CREATE POLICY order_items_isolation_all ON order_items
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- transactions
CREATE POLICY transactions_isolation_all ON transactions
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- chat_sessions
CREATE POLICY chat_sessions_isolation_all ON chat_sessions
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- chat_messages
CREATE POLICY chat_messages_isolation_all ON chat_messages
    FOR ALL TO authenticated
    USING (tenant_id = (SELECT public.current_tenant_id()))
    WITH CHECK (tenant_id = (SELECT public.current_tenant_id()));

-- ============================================================================
-- 4. Atomic Stock Decrement Function (Anti Race Condition / Negative Stock)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.decrement_product_stock(
    p_tenant_id UUID,
    p_product_id UUID,
    p_quantity INTEGER
)
RETURNS TABLE (
    id UUID,
    name VARCHAR(150),
    remaining_stock INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RAISE EXCEPTION 'Jumlah pengurangan stok harus lebih besar dari 0 (qty: %)', p_quantity
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    UPDATE products AS p
    SET stock = p.stock - p_quantity,
        updated_at = NOW()
    WHERE p.id = p_product_id
      AND p.tenant_id = p_tenant_id
      AND p.is_active = TRUE
      AND p.stock >= p_quantity
    RETURNING p.id, p.name, p.stock AS remaining_stock;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stok tidak mencukupi atau produk tidak ditemukan (product_id: %, qty: %)', p_product_id, p_quantity
            USING ERRCODE = 'P0001';
    END IF;
END;
$$;

-- ============================================================================
-- 5. Role Privileges for Supabase API Roles (service_role & authenticated)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decrement_product_stock(UUID, UUID, INTEGER) TO authenticated, service_role;

