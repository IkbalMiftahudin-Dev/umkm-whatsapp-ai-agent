-- seed.sql
-- Dummy development data for 1 UMKM tenant ("Warung Kopi Santai"),
-- 1 owner in tenant_users, and 5 sample products.

INSERT INTO tenants (
    id,
    business_name,
    wa_phone_number_id,
    wa_display_number,
    qris_image_url,
    bot_persona,
    is_active
) VALUES (
    '11111111-1111-4111-8111-111111111111',
    'Warung Kopi Santai',
    'waha-default-session',
    '628111000222',
    'https://placehold.co/400x400/png?text=QRIS+Warung+Kopi+Santai',
    'Ramah, hangat, santai tapi sopan. Panggil pelanggan dengan Kak. Jawab singkat dan jelas.',
    TRUE
) ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_users (
    id,
    tenant_id,
    phone_number,
    full_name,
    role
) VALUES (
    '22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111111',
    '6281234567890',
    'Budi Santoso',
    'owner'
) ON CONFLICT (tenant_id, phone_number) DO NOTHING;

INSERT INTO products (
    id,
    tenant_id,
    sku,
    name,
    category,
    price_idr,
    stock,
    description,
    is_active
) VALUES
(
    '33333333-3333-4333-8333-333333333301',
    '11111111-1111-4111-8111-111111111111',
    'KSA-001',
    'Kopi Susu Gula Aren',
    'Kopi',
    18000,
    50,
    'Espresso house blend dengan susu segar dan gula aren asli (cup 16oz).',
    TRUE
),
(
    '33333333-3333-4333-8333-333333333302',
    '11111111-1111-4111-8111-111111111111',
    'AMD-002',
    'Americano Dingin',
    'Kopi',
    15000,
    40,
    'Double shot espresso arabika dengan air dingin dan es batu.',
    TRUE
),
(
    '33333333-3333-4333-8333-333333333303',
    '11111111-1111-4111-8111-111111111111',
    'MTL-003',
    'Matcha Latte',
    'Non-Kopi',
    22000,
    30,
    'Pure Uji matcha dengan susu creamy, tersedia dingin atau panas.',
    TRUE
),
(
    '33333333-3333-4333-8333-333333333304',
    '11111111-1111-4111-8111-111111111111',
    'RBC-004',
    'Roti Bakar Cokelat Keju',
    'Makanan',
    16000,
    25,
    'Roti bakar tebal dengan meses cokelat dan parutan keju cheddar.',
    TRUE
),
(
    '33333333-3333-4333-8333-333333333305',
    '11111111-1111-4111-8111-111111111111',
    'PGC-005',
    'Pisang Goreng Crispy',
    'Makanan',
    14000,
    35,
    'Pisang kepok goreng tepung renyah isi 5 potong per porsi.',
    TRUE
) ON CONFLICT (tenant_id, sku) DO NOTHING;
