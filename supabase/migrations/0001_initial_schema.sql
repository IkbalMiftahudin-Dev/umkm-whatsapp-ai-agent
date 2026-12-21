-- 0001_initial_schema.sql
-- Multi-tenant core schema for AI Agent & Otomasi Pembukuan UMKM
-- All monetary columns use BIGINT (whole IDR, no decimals).
-- All WhatsApp phone numbers use E.164 digits without '+' (e.g. 6281234567890).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Custom ENUM types
CREATE TYPE user_role AS ENUM ('owner', 'staff');
CREATE TYPE order_status AS ENUM ('draft', 'pending_payment', 'paid', 'cancelled');
CREATE TYPE trx_type AS ENUM ('IN', 'OUT');
CREATE TYPE trx_status AS ENUM ('draft', 'confirmed', 'void');

-- 1. Profil Toko UMKM
CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_name VARCHAR(150) NOT NULL,
    wa_phone_number_id VARCHAR(100) UNIQUE NOT NULL,
    wa_display_number VARCHAR(30) NOT NULL CHECK (wa_display_number ~ '^[1-9][0-9]{7,14}$'),
    qris_image_url TEXT,
    bot_persona TEXT NOT NULL DEFAULT 'Ramah, singkat, bahasa Indonesia santai tapi sopan.',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Whitelist Owner & Staf
CREATE TABLE tenant_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    phone_number VARCHAR(30) NOT NULL CHECK (phone_number ~ '^[1-9][0-9]{7,14}$'),
    full_name VARCHAR(100) NOT NULL,
    role user_role NOT NULL DEFAULT 'owner',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, phone_number)
);

-- 3. Katalog Produk & Stok
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    sku VARCHAR(50),
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80),
    price_idr BIGINT NOT NULL CHECK (price_idr >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, sku)
);

-- 4. Pesanan Pelanggan
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_code VARCHAR(30) NOT NULL,
    customer_phone VARCHAR(30) NOT NULL CHECK (customer_phone ~ '^[1-9][0-9]{7,14}$'),
    customer_name VARCHAR(100),
    total_amount_idr BIGINT NOT NULL CHECK (total_amount_idr >= 0),
    status order_status NOT NULL DEFAULT 'draft',
    payment_proof_url TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, order_code)
);

-- 5. Detail Item Pesanan
CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    product_name_snapshot VARCHAR(150) NOT NULL,
    unit_price_idr BIGINT NOT NULL CHECK (unit_price_idr >= 0),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    subtotal_idr BIGINT NOT NULL CHECK (subtotal_idr >= 0)
);

-- 6. Buku Kas / Pembukuan Otomatis
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    type trx_type NOT NULL,
    category VARCHAR(80) NOT NULL,
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    payment_method VARCHAR(50) NOT NULL DEFAULT 'TUNAI',
    description TEXT NOT NULL,
    receipt_url TEXT,
    status trx_status NOT NULL DEFAULT 'draft',
    recorded_by_phone VARCHAR(30) CHECK (recorded_by_phone IS NULL OR recorded_by_phone ~ '^[1-9][0-9]{7,14}$'),
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Sesi Chat & Status Human Handover
CREATE TABLE chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_phone VARCHAR(30) NOT NULL CHECK (contact_phone ~ '^[1-9][0-9]{7,14}$'),
    is_human_handover BOOLEAN NOT NULL DEFAULT FALSE,
    handover_reason TEXT,
    last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, contact_phone)
);

-- 8. Riwayat Pesan (Short-Term Memory LLM)
CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    sender_type VARCHAR(20) NOT NULL CHECK (sender_type IN ('user', 'assistant', 'tool')),
    content TEXT NOT NULL,
    media_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Composite & Foreign-Key Indexes (multi-tenant & RLS performance)
CREATE INDEX idx_products_tenant_name ON products (tenant_id, name);
CREATE INDEX idx_products_tenant_active ON products (tenant_id, is_active) WHERE is_active = TRUE;
CREATE INDEX idx_orders_tenant_status ON orders (tenant_id, status, created_at DESC);
CREATE INDEX idx_orders_tenant_customer ON orders (tenant_id, customer_phone);
CREATE INDEX idx_order_items_tenant_order ON order_items (tenant_id, order_id);
CREATE INDEX idx_order_items_product_id ON order_items (product_id);
CREATE INDEX idx_trx_tenant_date_status ON transactions (tenant_id, status, transaction_date);
CREATE INDEX idx_trx_order_id ON transactions (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX idx_chat_messages_session ON chat_messages (session_id, created_at DESC);
CREATE INDEX idx_chat_messages_tenant ON chat_messages (tenant_id, created_at DESC);
