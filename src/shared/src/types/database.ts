export type UserRole = 'owner' | 'staff';
export type OrderStatus = 'draft' | 'pending_payment' | 'paid' | 'cancelled';
export type TransactionType = 'IN' | 'OUT';
export type TransactionStatus = 'draft' | 'confirmed' | 'void';
export type ChatSenderType = 'user' | 'assistant' | 'tool';

export interface Tenant {
  id: string;
  business_name: string;
  wa_phone_number_id: string;
  wa_display_number: string;
  qris_image_url: string | null;
  bot_persona: string;
  is_active: boolean;
  created_at: string;
}

export interface TenantUser {
  id: string;
  tenant_id: string;
  phone_number: string;
  full_name: string;
  role: UserRole;
  created_at: string;
}

export interface Product {
  id: string;
  tenant_id: string;
  sku: string | null;
  name: string;
  category: string | null;
  /** Whole IDR amount stored as PostgreSQL BIGINT */
  price_idr: number;
  stock: number;
  description: string | null;
  is_active: boolean;
  updated_at: string;
}

export interface Order {
  id: string;
  tenant_id: string;
  order_code: string;
  customer_phone: string;
  customer_name: string | null;
  /** Whole IDR amount stored as PostgreSQL BIGINT */
  total_amount_idr: number;
  status: OrderStatus;
  payment_proof_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  tenant_id: string;
  order_id: string;
  product_id: string;
  product_name_snapshot: string;
  /** Whole IDR amount stored as PostgreSQL BIGINT */
  unit_price_idr: number;
  quantity: number;
  /** Whole IDR amount stored as PostgreSQL BIGINT */
  subtotal_idr: number;
}

export interface Transaction {
  id: string;
  tenant_id: string;
  order_id: string | null;
  type: TransactionType;
  category: string;
  /** Whole IDR amount stored as PostgreSQL BIGINT */
  amount_idr: number;
  payment_method: string;
  description: string;
  receipt_url: string | null;
  status: TransactionStatus;
  recorded_by_phone: string | null;
  transaction_date: string;
  created_at: string;
}

export interface ChatSession {
  id: string;
  tenant_id: string;
  contact_phone: string;
  is_human_handover: boolean;
  handover_reason: string | null;
  last_message_at: string;
}

export interface ChatMessage {
  id: string;
  tenant_id: string;
  session_id: string;
  sender_type: ChatSenderType;
  content: string;
  media_url: string | null;
  created_at: string;
}
