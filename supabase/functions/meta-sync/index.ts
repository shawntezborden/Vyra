// Vyra: copies each client's Meta ad numbers into the dashboard tables.
//
// An hourly job in the database (pg_cron, see supabase/meta-sync.sql) calls this function. For every
// client with a Meta ad account it saves Meta's own numbers:
//   ad_daily  spend, impressions, link clicks and leads for each day
//   reach     people reached each month, and over the whole time with Vyra
// Meta keeps adjusting recent days for about four weeks, so the last 35 days are pulled again every
// hour. The first time a client is pulled, everything since their start date comes in.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   META_ACCESS_TOKEN  the Vyra system user's token, with ads_read (required)
//   META_APP_SECRET    only needed if the Meta app has "Require app secret" turned on
//
// Only the hourly job can start it: the job sends a key kept in the database's Vault, and this
// function checks it with public.check_sync_key. Body options: {"force": true} retries right away
// after a problem, {"client_id": "..."} pulls one client, {"full": true} re-pulls everything.

import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const GRAPH = 'https://graph.facebook.com/v25.0';
const RECENT_DAYS = 35; // pulled again every hour
const RETRY_AFTER_HOURS = 6; // after a token or access problem, wait this long before trying again
const KEEP_RUNS_DAYS = 90;

type Kind = 'token' | 'access' | 'rate' | 'other';
type Client = { id: string; name: string; start_date: string | null; meta_account_id: string };
type Action = { action_type: string; value: string };
type Row = Record<string, unknown>;

class MetaError extends Error {
  constructor(message: string, public kind: Kind) {
    super(message);
  }
}

function kindOf(code?: number, subcode?: number): Kind {
  if (code === 190 || code === 102 || code === 2500) return 'token'; // expired, revoked or missing token
  if (code === 10 || (code !== undefined && code >= 200 && code <= 299)) return 'access'; // missing permission
  if (code === 100 && subcode === 33) return 'access'; // ad account doesn't exist or wasn't shared
  if ([4, 17, 32, 341, 613].includes(code ?? -1) || (code !== undefined && code >= 80000 && code <= 80014)) return 'rate';
  return 'other';
}

async function hmacHex(secret: string, text: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Talks to Meta and counts calls (Meta wants 500+ calls in 15 days, under 15% failed, before full access)
class Meta {
  calls = 0;
  failed = 0;
  private proof?: string;

  constructor(private token: string, private appSecret?: string) {}

  private async get(url: URL): Promise<Row> {
    url.searchParams.set('access_token', this.token);
    if (this.appSecret) {
      this.proof ??= await hmacHex(this.appSecret, this.token);
      url.searchParams.set('appsecret_proof', this.proof);
    }
    this.calls++;
    let res: Response;
    let body: Row;
    try {
      res = await fetch(url);
      body = await res.json();
    } catch (e) {
      this.failed++;
      throw new MetaError('Could not reach Meta: ' + (e instanceof Error ? e.message : String(e)), 'other');
    }
    const err = body?.error as { message?: string; code?: number; error_subcode?: number } | undefined;
    if (!res.ok || err) {
      this.failed++;
      const code = err?.code;
      const detail = code !== undefined ? ` (code ${code}${err?.error_subcode ? '/' + err.error_subcode : ''})` : ` (HTTP ${res.status})`;
      throw new MetaError((err?.message ?? 'Meta said no') + detail, kindOf(code, err?.error_subcode));
    }
    return body;
  }

  one(path: string, params: Record<string, string>): Promise<Row> {
    const url = new URL(GRAPH + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return this.get(url);
  }

  async all(path: string, params: Record<string, string>): Promise<Row[]> {
    const rows: Row[] = [];
    let url: URL | null = new URL(GRAPH + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    while (url) {
      const body = await this.get(url);
      rows.push(...((body.data as Row[]) ?? []));
      const next = (body.paging as { next?: string } | undefined)?.next;
      url = next ? new URL(next) : null;
    }
    return rows;
  }
}

function dateIn(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)!.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const whole = (v: unknown) => Math.round(Number(v ?? 0)) || 0;
const money = (v: unknown) => Math.round((Number(v ?? 0) || 0) * 100) / 100;

function leadsOf(actions?: Action[]): number {
  if (!actions) return 0;
  const get = (type: string) => whole(actions.find((a) => a.action_type === type)?.value);
  // 'lead' is Meta's total (forms on Facebook plus website leads). Some accounts only report the parts.
  return get('lead') || get('onsite_conversion.lead_grouped') + get('offsite_conversion.fb_pixel_lead');
}

function serverKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (keys.default) return keys.default;
  } catch {
    // fall back to the older key below
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const db = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

async function syncClient(c: Client, meta: Meta, full: boolean) {
  const act = `/act_${c.meta_account_id}`;
  const account = await meta.one(act, { fields: 'name,timezone_name,account_status,currency' });
  const today = dateIn(String(account.timezone_name || 'America/New_York')); // Meta's days follow the ad account's time zone
  const start = c.start_date && c.start_date <= today ? c.start_date : today;

  // First pull (or a full re-pull): every day since the start. After that: just the recent days.
  const { count, error: countError } = await db.from('ad_daily').select('date', { count: 'exact', head: true }).eq('client_id', c.id);
  if (countError) throw new Error('Reading saved days: ' + countError.message);
  const recent = addDays(today, -RECENT_DAYS);
  const since = full || !count ? start : start > recent ? start : recent;
  const range = (from: string) => JSON.stringify({ since: from, until: today });

  const daily = await meta.all(`${act}/insights`, {
    level: 'account',
    time_increment: '1',
    time_range: range(since),
    fields: 'spend,impressions,inline_link_clicks,actions',
    limit: '500',
  });
  const byDate = new Map(daily.map((r) => [String(r.date_start), r]));
  const days: { client_id: string; date: string; spend: number; impressions: number; clicks: number; leads: number }[] = [];
  for (let d = since; d <= today; d = addDays(d, 1)) {
    const r = byDate.get(d); // Meta leaves out days with no ads running, so those are saved as zero
    days.push({
      client_id: c.id,
      date: d,
      spend: r ? money(r.spend) : 0,
      impressions: r ? whole(r.impressions) : 0,
      clicks: r ? whole(r.inline_link_clicks) : 0,
      leads: r ? leadsOf(r.actions as Action[] | undefined) : 0,
    });
  }
  const { error: dayError } = await db.from('ad_daily').upsert(days, { onConflict: 'client_id,date' });
  if (dayError) throw new Error('Saving days: ' + dayError.message);

  // People reached can't be added up across days, so Meta's own count is saved per month and for all time
  const months = await meta.all(`${act}/insights`, { level: 'account', time_increment: 'monthly', time_range: range(start), fields: 'reach', limit: '100' });
  const allTime = await meta.all(`${act}/insights`, { level: 'account', time_range: range(start), fields: 'reach' });
  const reach = months.map((r) => ({ client_id: c.id, period: String(r.date_start).slice(0, 7), people: whole(r.reach) }));
  reach.push({ client_id: c.id, period: 'lifetime', people: allTime[0] ? whole(allTime[0].reach) : 0 });
  const { error: reachError } = await db.from('reach').upsert(reach, { onConflict: 'client_id,period' });
  if (reachError) throw new Error('Saving reach: ' + reachError.message);

  return {
    account: account.name,
    account_status: account.account_status,
    currency: account.currency,
    from: since,
    to: today,
    days: days.length,
    spend: money(days.reduce((s, d) => s + d.spend, 0)),
    leads: days.reduce((s, d) => s + d.leads, 0),
  };
}

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405);

  const { data: allowed, error: keyError } = await db.rpc('check_sync_key', { k: req.headers.get('x-sync-key') ?? '' });
  if (keyError) {
    console.error('Key check failed:', keyError.message);
    return reply({ error: 'Key check failed.' }, 500);
  }
  if (allowed !== true) return reply({ error: 'Not allowed.' }, 401);

  const body = (await req.json().catch(() => ({}))) as { force?: boolean; client_id?: string; full?: boolean };
  const token = Deno.env.get('META_ACCESS_TOKEN');
  if (!token) return reply({ skipped: 'META_ACCESS_TOKEN is not set yet.' });

  let query = db.from('clients').select('id, name, start_date, meta_account_id').not('meta_account_id', 'is', null).order('name');
  if (body.client_id) query = query.eq('id', body.client_id);
  const { data: clients, error } = await query;
  if (error) return reply({ error: error.message }, 500);
  if (!clients?.length) return reply({ skipped: 'No client has a Meta ad account yet.' });

  const { data: states } = await db.from('sync_state').select('client_id, error, error_at').eq('source', 'meta');
  const stateOf = new Map((states ?? []).map((s) => [s.client_id as string, s]));

  const { data: run, error: runError } = await db.from('sync_runs').insert({ source: 'meta' }).select('id').single();
  if (runError) return reply({ error: runError.message }, 500);

  const meta = new Meta(token, Deno.env.get('META_APP_SECRET') || undefined);
  const results: Row[] = [];
  let stopped: Kind | null = null;
  const now = () => new Date().toISOString();

  for (const c of clients as Client[]) {
    const s = stateOf.get(c.id);
    const waiting = s?.error && s.error_at && Date.now() - Date.parse(s.error_at) < RETRY_AFTER_HOURS * 3600e3;
    if (waiting && !body.force) {
      results.push({ client_id: c.id, client: c.name, waiting: s!.error });
      continue;
    }
    if (stopped) {
      results.push({ client_id: c.id, client: c.name, skipped: 'Stopped early: ' + stopped });
      continue;
    }
    try {
      const stats = await syncClient(c, meta, Boolean(body.full));
      await db.from('sync_state').upsert({ client_id: c.id, source: 'meta', synced_at: now(), error: null, error_at: null });
      results.push({ client_id: c.id, client: c.name, ...stats });
    } catch (e) {
      const err = e instanceof MetaError ? e : new MetaError(e instanceof Error ? e.message : String(e), 'other');
      results.push({ client_id: c.id, client: c.name, error: err.message, kind: err.kind });
      // A bad token breaks every client, so all of them wait. A missing permission only breaks this one.
      const waitIds = err.kind === 'token' ? (clients as Client[]).map((x) => x.id) : err.kind === 'access' ? [c.id] : [];
      if (waitIds.length) {
        await db.from('sync_state').upsert(waitIds.map((id) => ({ client_id: id, source: 'meta', error: err.message, error_at: now() })));
      }
      if (err.kind === 'token' || err.kind === 'rate') stopped = err.kind;
    }
  }

  const ok = results.every((r) => !('error' in r) && !('waiting' in r));
  const errorKind = stopped ?? (results.find((r) => 'kind' in r)?.kind as Kind | undefined) ?? null;
  await db.from('sync_runs').update({ finished_at: now(), ok, calls: meta.calls, failed_calls: meta.failed, error_kind: errorKind, detail: results }).eq('id', run.id);
  await db.from('sync_runs').delete().lt('started_at', new Date(Date.now() - KEEP_RUNS_DAYS * 86400e3).toISOString());

  console.log(`meta-sync: ${meta.calls} calls, ${meta.failed} failed, ok=${ok}`);
  return reply({ ok, calls: meta.calls, failed: meta.failed, results });
});
