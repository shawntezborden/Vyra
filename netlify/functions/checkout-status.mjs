// Tells the order confirmation page (thanks.html) whether a Checkout Session was paid, and what was ordered.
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
  const meta = session.metadata || {};
  return json({
    status: session.status, payment_status: session.payment_status, order: meta.order || '', total: meta.total || '',
    amount: typeof session.amount_total === 'number' ? session.amount_total / 100 : null, currency: session.currency || 'usd',
  });
};
