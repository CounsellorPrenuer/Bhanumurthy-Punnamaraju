'use client';

import { useState } from 'react';
import {
  X,
  Tag,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  CreditCard,
  Sparkles,
} from 'lucide-react';
import {
  formatINR,
  validateCoupon,
  createRazorpayOrder,
  verifyRazorpayPayment,
  CouponValidationResult,
} from '@/lib/workerApi';

export interface SelectedPackage {
  packageId: string;
  title: string;
  subtitle?: string;
  priceLabel: string;
  amount: number;
  defaultCategory?: string;
}

interface CheckoutModalProps {
  selectedPackage: SelectedPackage | null;
  onClose: () => void;
}

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CheckoutModal({ selectedPackage, onClose }: CheckoutModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState(
    selectedPackage?.defaultCategory || 'Grades 8-9 Student'
  );
  const [notes, setNotes] = useState('');

  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);

  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState<{
    orderId: string;
    paymentId: string;
    amountPaid: number;
  } | null>(null);

  if (!selectedPackage) return null;

  const originalAmount = selectedPackage.amount;
  const discountAmount = appliedCoupon?.valid ? appliedCoupon.discountAmount || 0 : 0;
  const finalAmount = appliedCoupon?.valid
    ? appliedCoupon.finalAmount ?? originalAmount
    : originalAmount;

  const handleApplyCoupon = async () => {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) {
      setCouponError('Please enter a coupon code.');
      return;
    }
    setCouponLoading(true);
    setCouponError('');
    try {
      const res = await validateCoupon({
        code: trimmed,
        packageId: selectedPackage.packageId,
        amount: originalAmount,
      });
      if (res.valid) {
        setAppliedCoupon(res);
        setCouponInput(res.code || trimmed);
      } else {
        setAppliedCoupon(null);
        setCouponError(res.error || 'Invalid coupon code.');
      }
    } catch {
      setCouponError('Unable to verify coupon right now. Please try again.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError('');

    if (!name.trim() || !email.trim() || !phone.trim()) {
      setPayError('Please fill in your name, email, and phone number.');
      return;
    }

    setPayLoading(true);
    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        setPayError('Unable to load Razorpay checkout. Please check your internet connection.');
        setPayLoading(false);
        return;
      }

      const orderRes = await createRazorpayOrder({
        packageId: selectedPackage.packageId,
        packageTitle: selectedPackage.title,
        amount: originalAmount,
        couponCode: appliedCoupon?.valid ? appliedCoupon.code : undefined,
        customer: {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          category,
          notes: notes.trim(),
        },
      });

      if (!orderRes.ok || !orderRes.orderId || !orderRes.keyId) {
        setPayError(orderRes.error || 'Could not initiate payment order.');
        setPayLoading(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: orderRes.keyId,
        amount: orderRes.amount,
        currency: orderRes.currency || 'INR',
        name: 'Gamyasarthi - Bhanumurthy Punnamaraju',
        description: selectedPackage.title,
        order_id: orderRes.orderId,
        prefill: {
          name: name.trim(),
          email: email.trim(),
          contact: phone.trim(),
        },
        notes: {
          package: selectedPackage.title,
          coupon: orderRes.couponCode || 'NONE',
        },
        theme: {
          color: '#1e3a8a',
        },
        modal: {
          ondismiss: () => {
            setPayLoading(false);
          },
        },
        handler: async (response: RazorpaySuccessResponse) => {
          try {
            const verifyRes = await verifyRazorpayPayment(response);
            if (verifyRes.ok && verifyRes.verified) {
              setPaymentSuccess({
                orderId: response.razorpay_order_id,
                paymentId: response.razorpay_payment_id,
                amountPaid: orderRes.finalAmount ?? finalAmount,
              });
            } else {
              setPayError(
                verifyRes.error ||
                  'Payment received, but verification failed. Please contact support with your Payment ID: ' +
                    response.razorpay_payment_id
              );
            }
          } catch {
            setPayError(
              'Payment verification error. Please save your Payment ID: ' +
                response.razorpay_payment_id
            );
          } finally {
            setPayLoading(false);
          }
        },
      });

      rzp.on('payment.failed', (resp) => {
        setPayError(resp?.error?.description || 'Payment failed. Please try again.');
        setPayLoading(false);
      });

      rzp.open();
    } catch {
      setPayError('Something went wrong while starting checkout. Please try again.');
      setPayLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-8">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-950 px-6 py-5 text-white flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              Gamyasarthi Secure Checkout
            </div>
            <h3 id="checkout-modal-title" className="text-xl font-extrabold leading-tight">
              {selectedPackage.title}
            </h3>
            {selectedPackage.subtitle && (
              <p className="text-xs text-slate-300 mt-0.5">{selectedPackage.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {paymentSuccess ? (
          <div className="p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div>
              <h4 className="text-2xl font-extrabold text-slate-900">Payment Successful!</h4>
              <p className="text-sm text-slate-600 mt-2">
                Thank you, <span className="font-semibold text-slate-900">{name}</span>. Your booking for{' '}
                <span className="font-semibold text-slate-900">{selectedPackage.title}</span> is confirmed.
              </p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-left text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Amount Paid</span>
                <span className="font-bold text-slate-900">{formatINR(paymentSuccess.amountPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment ID</span>
                <span className="font-mono font-semibold text-slate-800">{paymentSuccess.paymentId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Order ID</span>
                <span className="font-mono font-semibold text-slate-800">{paymentSuccess.orderId}</span>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Bhanumurthy Punnamaraju&apos;s team will reach out to you on {phone} / {email} shortly to schedule your session.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3.5 px-6 rounded-full bg-blue-900 hover:bg-blue-800 text-white font-bold text-sm transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleCheckout} className="p-6 sm:p-7 space-y-5 max-h-[82vh] overflow-y-auto">
            {/* Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ramesh@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Profile / Stage
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                >
                  <option value="Grades 8-9 Student">Grades 8-9 Student</option>
                  <option value="Grades 10-12 Student">Grades 10-12 Student</option>
                  <option value="College Graduate">College Graduate</option>
                  <option value="Working Professional">Working Professional</option>
                  <option value="Parent Enquiring">Parent Enquiring</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any specific goals or preferred session timing"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            {/* Coupon Code Box */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <Tag className="w-3.5 h-3.5 text-blue-900" />
                Have a Coupon Code?
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  disabled={Boolean(appliedCoupon?.valid)}
                  placeholder="Enter coupon code"
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold uppercase tracking-wider focus:outline-hidden focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100"
                />
                {appliedCoupon?.valid ? (
                  <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={couponLoading}
                    className="px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {couponLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
                  </button>
                )}
              </div>

              {couponError && (
                <p className="text-xs text-red-600 flex items-center gap-1.5 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {couponError}
                </p>
              )}

              {appliedCoupon?.valid && (
                <p className="text-xs text-green-700 flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {appliedCoupon.code} applied!{' '}
                    {appliedCoupon.description ? `(${appliedCoupon.description})` : ''}
                  </span>
                </p>
              )}
            </div>

            {/* Price Breakdown */}
            <div className="bg-blue-50/70 rounded-2xl p-4 border border-blue-100 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Package Price</span>
                <span className="font-semibold text-slate-900">{formatINR(originalAmount)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-green-700 font-medium">
                  <span>Coupon Discount ({appliedCoupon?.code})</span>
                  <span>- {formatINR(discountAmount)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-blue-200/70 flex justify-between items-baseline">
                <span className="font-bold text-slate-900">Total Payable</span>
                <span className="text-2xl font-black text-blue-950">{formatINR(finalAmount)}</span>
              </div>
            </div>

            {payError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{payError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={payLoading}
              className="w-full py-4 px-6 rounded-full bg-gradient-to-r from-blue-900 to-indigo-900 hover:from-blue-800 hover:to-indigo-800 text-white font-bold text-sm shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {payLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening Razorpay Checkout...</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4" />
                  <span>Pay {formatINR(finalAmount)} with Razorpay</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-green-600" />
              <span>100% Secure Payment via Razorpay</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
