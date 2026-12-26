export const WORKER_BASE_URL =
  process.env.NEXT_PUBLIC_WORKER_URL ||
  'https://gamyasarthi-payments-api.sarwatemihika.workers.dev';

export function parsePriceToNumber(priceStr: string): number {
  const cleaned = String(priceStr || '').replace(/,/g, '');
  const match = cleaned.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

export function formatINR(amount: number): string {
  return `₹ ${amount.toLocaleString('en-IN')}`;
}

export interface CouponValidationResult {
  valid: boolean;
  code?: string;
  discountType?: 'percent' | 'fixed';
  discountValue?: number;
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
  description?: string;
  error?: string;
}

export async function validateCoupon(payload: {
  code: string;
  packageId: string;
  amount: number;
}): Promise<CouponValidationResult> {
  const res = await fetch(`${WORKER_BASE_URL}/api/coupon/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export interface CreateOrderResponse {
  ok: boolean;
  keyId?: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
  couponCode?: string | null;
  error?: string;
}

export async function createRazorpayOrder(payload: {
  packageId: string;
  packageTitle: string;
  amount: number;
  couponCode?: string;
  customer: {
    name: string;
    email: string;
    phone: string;
    category?: string;
    notes?: string;
  };
}): Promise<CreateOrderResponse> {
  const res = await fetch(`${WORKER_BASE_URL}/api/razorpay/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function verifyRazorpayPayment(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<{ ok: boolean; verified?: boolean; orderId?: string; paymentId?: string; error?: string }> {
  const res = await fetch(`${WORKER_BASE_URL}/api/razorpay/verify-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function submitContactEnquiry(payload: {
  name: string;
  email: string;
  phone: string;
  category: string;
  message: string;
}): Promise<{ ok: boolean; enquiryId?: string; emailStatus?: string; message?: string; error?: string }> {
  const res = await fetch(`${WORKER_BASE_URL}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}
