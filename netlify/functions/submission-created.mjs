// Sends every book-a-call form (start.html) into GoHighLevel: it creates or updates the contact, then adds
// all of their answers to that contact as a note. When they book on the calendar with the same email or
// phone, GoHighLevel puts the appointment on that same contact, so the note is there when you open it.
//
// Netlify runs this file by itself after it accepts a form submission (the file name is what subscribes it).
// It needs two environment variables in Netlify (Site configuration > Environment variables), then a new deploy:
//   GHL_TOKEN        a Private Integration token from the Vyra sub-account, with the View Contacts and
//                    Edit Contacts scopes. It's a secret: it only ever goes in Netlify, never in this file.
//   GHL_LOCATION_ID  the Vyra sub-account's Location ID.
// Without them it does nothing, and the form still works as before.

const API = 'https://services.leadconnectorhq.com';
const headers = (token) => ({
  Authorization: `Bearer ${token}`, Version: '2021-07-28', 'Content-Type': 'application/json', Accept: 'application/json',
});
const text = (v) => (Array.isArray(v) ? v.filter(Boolean).join(', ') : v == null ? '' : String(v).trim());
const usPhone = (raw) => {
  const d = text(raw).replace(/\D/g, '');
  if (d.length === 10) return '+1' + d;
  if (d.length === 11 && d[0] === '1') return '+' + d;
  return text(raw);
};
const done = (msg) => new Response(msg || 'ok');

export default async (req) => {
  const token = process.env.GHL_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;
  if (!token || !locationId) { console.log('GoHighLevel: GHL_TOKEN or GHL_LOCATION_ID is not set, skipped'); return done('not-configured'); }

  let payload;
  try { ({ payload } = await req.json()); } catch { return done('bad-payload'); }
  if (!payload || payload.form_name !== 'ads-intake') return done('other-form');
  const d = payload.data || {};

  const name = text(d.name);
  const [firstName = '', ...rest] = name.split(/\s+/);
  const trade = text(d.trade);
  const contact = {
    locationId, name, firstName, lastName: rest.join(' '),
    email: text(d.email), phone: usPhone(d.phone),
    companyName: text(d.business), website: text(d.link),
    source: 'vyracreate.com book-a-call form',
    tags: ['website lead', ...(trade ? [trade.toLowerCase()] : [])],
  };
  for (const k of Object.keys(contact)) if (contact[k] === '') delete contact[k];

  const up = await fetch(`${API}/contacts/upsert`, { method: 'POST', headers: headers(token), body: JSON.stringify(contact) });
  const upBody = await up.json().catch(() => ({}));
  const id = upBody && upBody.contact && upBody.contact.id;
  // Logs carry status codes and trace ids only, never the person's details.
  if (!up.ok || !id) { console.log('GoHighLevel: contact failed', up.status, upBody.traceId || ''); return done('contact-failed'); }

  const rows = [
    ['Company', d.business], ['Website', d.link], ['Trade', d.trade], ['Works in', d.service_area],
    ['Yearly revenue', d.revenue], ['Average job size', d.job_size],
    ['Jobs come from', d['lead_sources[]'] ?? d.lead_sources], ['Ad spend per month', d.ad_spend],
    ['Biggest problem', d.problem], ['Anything else', d.notes], ['Heard about us', d.source],
  ].filter(([, v]) => text(v));
  const body = ['Book-a-call form on vyracreate.com', '', ...rows.map(([k, v]) => `${k}: ${text(v)}`)].join('\n');

  const note = await fetch(`${API}/contacts/${encodeURIComponent(id)}/notes`, { method: 'POST', headers: headers(token), body: JSON.stringify({ body }) });
  if (!note.ok) { const nb = await note.json().catch(() => ({})); console.log('GoHighLevel: note failed', note.status, nb.traceId || ''); return done('note-failed'); }
  return done();
};
