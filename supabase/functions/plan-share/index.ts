// plan-share: shares one plan canvas (vyracreate.com/plan) with one email.
//
// Called from the canvas page by its owner, signed in. Checks the caller owns the canvas, makes sure the
// email has a Vyra login (new sign-ups are off, so this is the only way in), and adds the share. No email
// is sent here: the person opens the canvas link, types their email, and gets the usual login email.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization') ?? '';

    // Act as the caller, so the database's own access rules decide what they can do
    const asCaller = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: who } = await asCaller.auth.getUser();
    if (!who?.user) return json({ error: 'Sign in again, then try sharing.' }, 401);

    const body = await req.json().catch(() => ({}));
    const boardId = String(body.board_id ?? '');
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'That email doesn’t look right.' }, 400);

    const { data: board } = await asCaller.from('plan_boards').select('id, owner_id').eq('id', boardId).maybeSingle();
    if (!board || board.owner_id !== who.user.id) return json({ error: 'Only the canvas owner can share it.' }, 403);

    // Give the email a login if it doesn't have one yet (confirmed, no email sent)
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { error: createErr } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (createErr && !(createErr as { code?: string }).code?.includes('email_exists') && !/already|registered|exists/i.test(createErr.message)) {
      return json({ error: 'Couldn’t set up a login for that email: ' + createErr.message }, 400);
    }

    const { error: shareErr } = await asCaller.from('plan_board_shares').upsert({ board_id: boardId, email }, { onConflict: 'board_id,email', ignoreDuplicates: true });
    if (shareErr) return json({ error: 'Couldn’t share it: ' + shareErr.message }, 400);
    return json({ ok: true, email });
  } catch (err) {
    return json({ error: String((err as Error)?.message ?? err) }, 500);
  }
});
