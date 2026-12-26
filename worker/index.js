const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Razorpay-Signature',
  'Access-Control-Max-Age': '86400',
};

const CANONICAL_PRICES = {
  '8-9 STUDENTS:Discover': 5500,
  '8-9 STUDENTS:Discover plus+': 15000,
  '10-12 STUDENTS:Achieve Online': 5999,
  '10-12 STUDENTS:Achieve Plus+': 10599,
  'COLLEGE GRADUATES:Ascend Online': 6499,
  'COLLEGE GRADUATES:Ascend Plus+': 10599,
  'WORKING PROFESSIONALS:Ascend Online': 6499,
  'WORKING PROFESSIONALS:Ascend Plus+': 10599,
  'addon-cv-building': 2000,
  'addon-linkedin-building': 2000,
  'addon-linkedin-cv-combo': 3500,
  'addon-job-strategy': 4000,
  'addon-career-report': 2500,
  'addon-career-report-counselling': 4000,
  'addon-knowledge-gateway-helpline': 250,
  'addon-one-to-one-expert': 3500,
  'addon-overseas-planner': 3000,
  'addon-sop-brainstorm': 3000,
  'addon-sop-review': 2500,
  'addon-interview-prep': 2000,
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function parseAmount(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const match = raw.replace(/,/g, '').match(/\d+/);
    if (match) {
      const n = parseInt(match[0], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return 0;
}

function resolvePackageAmount(packageId, fallbackAmount) {
  if (packageId && Object.prototype.hasOwnProperty.call(CANONICAL_PRICES, packageId)) {
    return CANONICAL_PRICES[packageId];
  }
  return parseAmount(fallbackAmount);
}

async function computeCouponDiscount(env, codeRaw, originalAmount) {
  const code = String(codeRaw || '').trim().toUpperCase();
  if (!code) {
    return { valid: false, error: 'Please enter a coupon code.' };
  }

  const coupon = await env.DB.prepare(
    'SELECT code, discount_type, discount_value, min_amount, max_discount, active, expires_at, usage_limit, used_count, description FROM coupons WHERE code = ?'
  )
    .bind(code)
    .first();

  if (!coupon || coupon.active !== 1) {
    return { valid: false, error: 'Invalid or inactive coupon code.' };
  }

  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
    return { valid: false, error: 'This coupon code has expired.' };
  }

  if (coupon.usage_limit !== null && coupon.usage_limit !== undefined && coupon.used_count >= coupon.usage_limit) {
    return { valid: false, error: 'This coupon code has reached its usage limit.' };
  }

  if (originalAmount < (coupon.min_amount || 0)) {
    return {
      valid: false,
      error: `Minimum order amount of ₹${coupon.min_amount} is required for ${coupon.code}.`,
    };
  }

  let discountAmount = 0;
  if (coupon.discount_type === 'percent') {
    discountAmount = Math.round((originalAmount * coupon.discount_value) / 100);
    if (coupon.max_discount !== null && coupon.max_discount !== undefined && discountAmount > coupon.max_discount) {
      discountAmount = coupon.max_discount;
    }
  } else {
    discountAmount = coupon.discount_value;
  }

  if (discountAmount >= originalAmount) {
    discountAmount = Math.max(0, originalAmount - 1);
  }

  const finalAmount = Math.max(1, originalAmount - discountAmount);

  return {
    valid: true,
    code: coupon.code,
    discountType: coupon.discount_type,
    discountValue: coupon.discount_value,
    originalAmount,
    discountAmount,
    finalAmount,
    description: coupon.description || '',
  };
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function parseJsonBody(request) {
  const text = await request.text();
  if (!text) return {};
  return JSON.parse(text);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/api/health' && request.method === 'GET') {
        return jsonResponse({
          ok: true,
          service: 'gamyasarthi-payments-api',
          sanityProjectId: env.SANITY_PROJECT_ID || null,
          timestamp: new Date().toISOString(),
        });
      }

      if (path === '/api/coupon/validate' && request.method === 'POST') {
        const body = await parseJsonBody(request);
        const originalAmount = resolvePackageAmount(body.packageId, body.amount);
        if (!originalAmount || originalAmount <= 0) {
          return jsonResponse({ valid: false, error: 'Invalid package amount.' }, 400);
        }
        const result = await computeCouponDiscount(env, body.code, originalAmount);
        return jsonResponse(result, result.valid ? 200 : 400);
      }

      if (path === '/api/razorpay/create-order' && request.method === 'POST') {
        const body = await parseJsonBody(request);
        const customer = body.customer || {};
        const name = String(customer.name || '').trim();
        const email = String(customer.email || '').trim();
        const phone = String(customer.phone || '').trim();
        const category = String(customer.category || '').trim();
        const notes = String(customer.notes || '').trim();
        const packageId = String(body.packageId || 'custom').trim();
        const packageTitle = String(body.packageTitle || 'Mentoria Career Package').trim();

        if (!name || !email || !phone) {
          return jsonResponse(
            { ok: false, error: 'Name, email, and phone number are required.' },
            400
          );
        }

        const originalAmount = resolvePackageAmount(packageId, body.amount);
        if (!originalAmount || originalAmount <= 0) {
          return jsonResponse({ ok: false, error: 'Invalid package price.' }, 400);
        }

        let discountAmount = 0;
        let finalAmount = originalAmount;
        let appliedCoupon = null;

        if (body.couponCode && String(body.couponCode).trim()) {
          const couponResult = await computeCouponDiscount(env, body.couponCode, originalAmount);
          if (!couponResult.valid) {
            return jsonResponse({ ok: false, error: couponResult.error }, 400);
          }
          discountAmount = couponResult.discountAmount;
          finalAmount = couponResult.finalAmount;
          appliedCoupon = couponResult.code;
        }

        const orderUuid = crypto.randomUUID();
        const receipt = `gamya_${orderUuid.replace(/-/g, '').slice(0, 16)}`;

        const authHeader = 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: finalAmount * 100,
            currency: 'INR',
            receipt,
            notes: {
              packageId,
              packageTitle,
              customerName: name,
              customerEmail: email,
              customerPhone: phone,
              couponCode: appliedCoupon || 'NONE',
            },
          }),
        });

        const rzpOrder = await rzpRes.json();
        if (!rzpRes.ok || !rzpOrder.id) {
          return jsonResponse(
            {
              ok: false,
              error: rzpOrder?.error?.description || 'Failed to create Razorpay order.',
            },
            502
          );
        }

        await env.DB.prepare(
          `INSERT INTO orders (
            id, razorpay_order_id, package_id, package_title,
            customer_name, customer_email, customer_phone, customer_category, notes,
            original_amount, discount_amount, final_amount, coupon_code, currency, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'created')`
        )
          .bind(
            orderUuid,
            rzpOrder.id,
            packageId,
            packageTitle,
            name,
            email,
            phone,
            category || null,
            notes || null,
            originalAmount,
            discountAmount,
            finalAmount,
            appliedCoupon
          )
          .run();

        return jsonResponse({
          ok: true,
          keyId: env.RAZORPAY_KEY_ID,
          orderId: rzpOrder.id,
          amount: rzpOrder.amount,
          currency: rzpOrder.currency || 'INR',
          originalAmount,
          discountAmount,
          finalAmount,
          couponCode: appliedCoupon,
        });
      }

      if (path === '/api/razorpay/verify-payment' && request.method === 'POST') {
        const body = await parseJsonBody(request);
        const orderId = String(body.razorpay_order_id || '').trim();
        const paymentId = String(body.razorpay_payment_id || '').trim();
        const signature = String(body.razorpay_signature || '').trim();

        if (!orderId || !paymentId || !signature) {
          return jsonResponse({ ok: false, error: 'Missing payment verification parameters.' }, 400);
        }

        const expected = await hmacSha256Hex(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`);
        if (!constantTimeEqual(expected, signature)) {
          return jsonResponse({ ok: false, error: 'Invalid payment signature.' }, 400);
        }

        const existing = await env.DB.prepare(
          'SELECT id, status, coupon_code FROM orders WHERE razorpay_order_id = ?'
        )
          .bind(orderId)
          .first();

        if (existing && existing.status !== 'paid') {
          await env.DB.prepare(
            `UPDATE orders
             SET status = 'paid', razorpay_payment_id = ?, razorpay_signature = ?, paid_at = datetime('now')
             WHERE razorpay_order_id = ?`
          )
            .bind(paymentId, signature, orderId)
            .run();

          if (existing.coupon_code) {
            await env.DB.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?')
              .bind(existing.coupon_code)
              .run();
          }
        }

        return jsonResponse({
          ok: true,
          verified: true,
          orderId,
          paymentId,
        });
      }

      if (path === '/api/razorpay/webhook' && request.method === 'POST') {
        const rawBody = await request.text();
        const sig = request.headers.get('x-razorpay-signature') || '';
        const expected = await hmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, rawBody);

        if (!constantTimeEqual(expected, sig)) {
          return jsonResponse({ ok: false, error: 'Invalid webhook signature.' }, 401);
        }

        const event = JSON.parse(rawBody);
        const eventType = event?.event;
        const paymentEntity = event?.payload?.payment?.entity;
        const orderEntity = event?.payload?.order?.entity;
        const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;

        if (rzpOrderId && (eventType === 'payment.captured' || eventType === 'order.paid')) {
          const existing = await env.DB.prepare(
            'SELECT status, coupon_code FROM orders WHERE razorpay_order_id = ?'
          )
            .bind(rzpOrderId)
            .first();

          if (existing && existing.status !== 'paid') {
            await env.DB.prepare(
              `UPDATE orders
               SET status = 'paid', razorpay_payment_id = COALESCE(razorpay_payment_id, ?), paid_at = datetime('now')
               WHERE razorpay_order_id = ?`
            )
              .bind(paymentEntity?.id || null, rzpOrderId)
              .run();

            if (existing.coupon_code) {
              await env.DB.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?')
                .bind(existing.coupon_code)
                .run();
            }
          }
        } else if (rzpOrderId && eventType === 'payment.failed') {
          await env.DB.prepare(
            `UPDATE orders SET status = 'failed' WHERE razorpay_order_id = ? AND status = 'created'`
          )
            .bind(rzpOrderId)
            .run();
        }

        return jsonResponse({ ok: true });
      }

      if (path === '/api/contact' && request.method === 'POST') {
        const body = await parseJsonBody(request);
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim();
        const phone = String(body.phone || '').trim();
        const category = String(body.category || 'General Enquiry').trim();
        const message = String(body.message || '').trim();

        if (!name || !email || !phone || !message) {
          return jsonResponse(
            { ok: false, error: 'Please fill in all required fields.' },
            400
          );
        }

        const enquiryId = crypto.randomUUID();
        let emailStatus = 'stored_in_db';

        await env.DB.prepare(
          `INSERT INTO enquiries (id, name, email, phone, category, message, email_status)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(enquiryId, name, email, phone, category, message, emailStatus)
          .run();

        // Optional Resend email delivery if RESEND_API_KEY is configured in Worker secrets
        if (env.RESEND_API_KEY) {
          try {
            const resendRes = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${env.RESEND_API_KEY}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                from: env.RESEND_FROM_EMAIL || 'Gamyasarthi <onboarding@resend.dev>',
                to: ['Bhanumurthy.punnamaraju@gmail.com'],
                reply_to: email,
                subject: `New Consultation Enquiry from ${name} (${category})`,
                text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone}\nCategory: ${category}\n\nMessage:\n${message}`,
              }),
            });
            if (resendRes.ok) {
              emailStatus = 'sent_via_resend';
              await env.DB.prepare('UPDATE enquiries SET email_status = ? WHERE id = ?')
                .bind(emailStatus, enquiryId)
                .run();
            }
          } catch {
            // Keep D1 persistence as success even if external email relay fails
          }
        }

        return jsonResponse({
          ok: true,
          enquiryId,
          emailStatus,
          message: 'Your enquiry has been received and saved.',
        });
      }

      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: err instanceof Error ? err.message : 'Internal server error',
        },
        500
      );
    }
  },
};
