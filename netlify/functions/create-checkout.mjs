// Creates a Stripe Checkout Session for a photo or video order and returns its client secret.
// The page then shows Stripe's payment form right inside the order form (embedded checkout).
//
// Needs one environment variable in Netlify: STRIPE_SECRET_KEY (starts with sk_test_ or sk_live_).
// Prices live here so nobody can change them in their browser. If you change prices,
// change them here AND in start.html (data-unit, data-bulk-unit on each card).

const STRIPE_VERSION = '2026-10-28.endive';

const PRICES = {
  photos: { name: 'Photos', unit: 50, bulkUnit: 40, from: 3 },
  videos: { name: 'Videos', unit: 150, bulkUnit: 400 / 3, from: 3 },
};
const MAX_QTY = 20;

const totalFor = (p, qty) => (qty >= p.from ? Math.round(qty * p.bulkUnit) : qty * p.unit);

// Stripe's API takes form-encoded fields with nested names like line_items[0][price_data][currency]
const encode = (obj, prefix = '', out = new URLSearchParams()) => {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') encode(v, name, out);
    else out.append(name, String(v));
  }
  return out;
};

const clean = (v, max = 200) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return json({ error: 'not-configured' }, 500);

  let input;
  try { input = await req.json(); } catch { return json({ error: 'bad-request' }, 400); }
  const p = PRICES[input.key];
  const qty = Number(input.qty);
  if (!p || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return json({ error: 'bad-order' }, 400);

  const total = totalFor(p, qty);
  const order = `${p.name} x ${qty}`;
  const email = clean(input.email, 120);
  const details = {
    order,
    total: `$${total}`,
    business: clean(input.business),
    name: clean(input.name),
    phone: clean(input.phone, 40),
    email,
    kind: clean(input.kind, 20),
    item: clean(input.item),
  };

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host;
  const site = (process.env.URL || `https://${host}`).replace(/\/$/, '');

  const params = encode({
    ui_mode: 'embedded_page',
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'usd',
        unit_amount: total * 100,
        product_data: { name: `Vyra ${order}`, description: details.item || undefined },
      },
    }],
    customer_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined,
    metadata: details,
    payment_intent_data: { description: `Vyra ${order}`, metadata: details },
    redirect_on_completion: 'if_required',
    return_url: `${site}/thanks.html?order=${input.key}&session_id={CHECKOUT_SESSION_ID}`,
  });

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Stripe-Version': STRIPE_VERSION,
    },
    body: params.toString(),
  });
  const session = await res.json().catch(() => ({}));
  if (!res.ok || !session.client_secret) {
    console.error('Stripe error', res.status, session.error && session.error.message);
    return json({ error: 'stripe-error' }, 502);
  }
  return json({ clientSecret: session.client_secret, sessionId: session.id });
};
