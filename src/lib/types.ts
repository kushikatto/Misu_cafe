export type Role = "admin" | "customer";
export type Category = { id: string; name: string; description: string | null; sort_order: number; is_published: boolean };
export type Extra = { id: string; name: string; price: number; is_active: boolean };
export type Product = {
  id: string; category_id: string | null; name: string; description: string | null;
  price: number; image_url: string | null; is_available: boolean; is_published: boolean;
  sort_order: number; menu_item_extras?: { extra_id: string; extras: Extra }[];
  product_discounts?: { id: string; discount_type: "fixed"|"percent"; discount_value: number; starts_at: string; ends_at: string; is_active: boolean }[];
};
export type CartLine = { product: Product; quantity: number; extras: Extra[] };
export type CafeOrder = {
  id: string; customer_name: string; status: "pending" | "approved" | "paid" | "cancelled";
  order_number: number | null; total: number; discount_total: number; cash_amount: number; card_amount: number; approved_at: string | null;
  payment_type: "cash" | "card" | "mixed" | null; created_at: string;
  paid_at: string | null; order_items?: { id: string; item_name: string; quantity: number; unit_price: number; line_total: number; order_item_extras?: { extra_name: string; extra_price: number }[] }[];
};
