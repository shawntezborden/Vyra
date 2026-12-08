// Tells the page whether a Checkout Session was paid, for buyers Stripe sends back to start.html
// (some payment methods finish on another page and come back with ?session_id=...).
const STRIPE_VERSION = '2026-10-28.endive';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export default async (req) => {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return json({ error: 'not-configured' }, 500);
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return json({ error: 'bad-request' }, 400);
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${id}`, {
    headers: { Authorization: `Bearer ${secret}`, 'Stripe-Version': STRIPE_VERSION },
  });
  const session = await res.json().catch(() => ({}));
  if (!res.ok) return json({ error: 'stripe-error' }, 502);
  return json({ status: session.status, payment_status: session.payment_status });
};
