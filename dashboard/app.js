/* Vyra dashboard: who's looking, and whose numbers to show.
 *
 * With no Supabase key in config.js, the page shows the sample numbers. With one, people log in with
 * their email (Supabase emails a one-tap link, no password), and the page loads only the client they're
 * linked to. Supabase's access rules (supabase/schema.sql) enforce that on the server, not just here.
 */
(function () {
  'use strict';

  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js';
  const cfg = window.VYRA_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const VIEWS = ['db-loading', 'db-login', 'db-message', 'main'];
  const show = (id) => VIEWS.forEach((v) => { $(v).hidden = v !== id; });

  // vyracreate.com/dashboard/demo is this same page with the sample numbers and no login, for people
  // deciding whether to work with Vyra (netlify.toml serves this page at that address)
  const demo = /^\/dashboard\/demo(\/|$)/.test(location.pathname);
  if (demo || !cfg.supabaseUrl || !cfg.supabaseKey) {
    if (demo) {
      document.title = 'Dashboard demo | Vyra';
      $('db-demo-cta').hidden = false;
      $('db-demo-note').hidden = false;
    }
    show('main');
    window.VyraDashboard.start(window.VYRA_SAMPLE);
    return;
  }

  const pad = (n) => String(n).padStart(2, '0');
  const localToday = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  let sb = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load ' + src));
      document.head.append(s);
    });
  }

  function message(title, text) {
    $('db-message-title').textContent = title;
    $('db-message-text').textContent = text;
    $('db-account').hidden = true;
    show('db-message');
  }

  function say(text) {
    const m = $('db-login-msg');
    m.textContent = text || '';
    m.hidden = !text;
  }

  function showLogin(note) {
    $('db-account').hidden = true;
    $('db-login-ask').hidden = false;
    $('db-login-sent').hidden = true;
    say(note);
    show('db-login');
  }

  async function signOut() {
    try { await sb.auth.signOut(); } catch (e) { /* signing out locally still works */ }
    location.replace(location.pathname);
  }

  // Supabase sends at most 1,000 rows per request, so long histories come in pages
  async function fetchAll(table, columns, clientId, orderBy) {
    const rows = [];
    const size = 1000;
    for (let from = 0; ; from += size) {
      const { data, error } = await sb.from(table).select(columns).eq('client_id', clientId).order(orderBy).range(from, from + size - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < size) return rows;
    }
  }

  function fillPicker(clients, currentId) {
    const pick = $('db-pick');
    pick.replaceChildren(...clients.map((c) => {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.name;
      o.selected = c.id === currentId;
      return o;
    }));
    pick.addEventListener('change', () => { location.search = '?client=' + encodeURIComponent(pick.value); });
    $('db-pick-wrap').hidden = false;
    $('db-client-name').hidden = true;
  }

  async function openDashboard(session) {
    show('db-loading');
    $('db-account').hidden = false;
    // Vyra staff, and anyone with a plan canvas, get a button over to their canvases
    Promise.all([sb.rpc('plan_is_staff'), sb.from('plan_boards').select('id').limit(1)])
      .then(([staff, canvases]) => { if (staff.data === true || (canvases.data && canvases.data.length)) $('db-canvases').hidden = false; })
      .catch(() => { /* the dashboard works without it */ });
    const { data: clients, error } = await sb.from('clients').select('id, name, trade, start_date, retainer').order('name');
    if (error) throw error;
    if (!clients.length) {
      // People who only have plan canvases shared with them (no dashboard numbers) go to their canvases
      const { data: canvases } = await sb.from('plan_boards').select('id').limit(1);
      if (canvases && canvases.length) { location.replace('/plan/'); return; }
      message('Your dashboard is almost ready', 'You’re logged in as ' + session.user.email + ', but your numbers aren’t connected yet. We’ll let you know as soon as they are.');
      return;
    }
    const wanted = new URLSearchParams(location.search).get('client');
    const client = clients.find((c) => c.id === wanted) || clients[0];
    if (clients.length > 1) fillPicker(clients, client.id);

    const [ads, reach, payments, appointments, jobs] = await Promise.all([
      fetchAll('ad_daily', 'date, spend, impressions, clicks, leads', client.id, 'date'),
      fetchAll('reach', 'period, people', client.id, 'period'),
      fetchAll('retainer_payments', 'date, amount', client.id, 'date'),
      fetchAll('appointments', 'date', client.id, 'date'),
      fetchAll('jobs', 'id, customer, amount, date', client.id, 'date'),
    ]);
    const lifetime = reach.find((r) => r.period === 'lifetime');
    const data = {
      sample: false,
      client: { name: client.name, trade: client.trade, startDate: client.start_date, retainer: num(client.retainer) },
      today: localToday(),
      retainerPayments: payments.map((r) => ({ date: r.date, amount: num(r.amount) })),
      adDaily: ads.map((r) => ({ date: r.date, spend: num(r.spend), impressions: num(r.impressions), clicks: num(r.clicks), leads: num(r.leads) })),
      reachByMonth: Object.fromEntries(reach.filter((r) => r.period !== 'lifetime').map((r) => [r.period, num(r.people)])),
      reachLifetime: lifetime ? num(lifetime.people) : 0,
      appointments: appointments.map((r) => ({ date: r.date })),
      jobs: jobs.map((r) => ({ id: String(r.id), customer: String(r.customer), amount: num(r.amount), date: r.date })),
    };
    show('main');
    window.VyraDashboard.start(data);
  }

  function loginError(error) {
    const text = String((error && error.message) || '').toLowerCase();
    if ((error && error.status === 429) || text.includes('security purposes') || text.includes('rate limit')) {
      return 'A link was just sent. Wait a minute, then try again.';
    }
    if (text.includes('signups not allowed') || text.includes('not allowed') || text.includes('not found')) {
      return 'That email isn’t set up for a Vyra dashboard. Check the spelling, or email contact@vyracreate.com.';
    }
    return 'We couldn’t send the link. Try again in a minute.';
  }

  $('db-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('db-email').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Type your full email address.'); $('db-email').focus(); return; }
    const btn = $('db-login-btn');
    btn.disabled = true;
    btn.textContent = 'Sending…';
    say('');
    let error = null;
    try {
      // shouldCreateUser: false means only emails Vyra has added can get a link
      ({ error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } }));
    } catch (err) {
      error = err;
    }
    btn.disabled = false;
    btn.textContent = 'Email me a login link';
    if (error) { say(loginError(error)); return; }
    $('db-sent-to').textContent = email;
    $('db-login-ask').hidden = true;
    $('db-login-sent').hidden = false;
  });
  $('db-login-again').addEventListener('click', () => { showLogin(''); $('db-email').focus(); });
  $('db-signout').addEventListener('click', signOut);
  $('db-message-signout').addEventListener('click', signOut);

  async function boot() {
    show('db-loading');
    await loadScript(SUPABASE_JS);
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });

    // Coming back from the email. If the email template sends people straight here (see README), the
    // link carries a one-time token_hash. Otherwise Supabase sends them through its own address first
    // and the session arrives in the address bar, which the library picks up on its own.
    const params = new URLSearchParams(location.search);
    const hash = new URLSearchParams(location.hash.slice(1));
    let badLink = Boolean(params.get('error') || hash.get('error'));
    if (params.get('token_hash')) {
      const { error } = await sb.auth.verifyOtp({ token_hash: params.get('token_hash'), type: params.get('type') === 'magiclink' ? 'magiclink' : 'email' });
      if (error) badLink = true;
    }
    const { data } = await sb.auth.getSession();

    // Tidy the address bar so the one-time code isn't left in history (keeps ?client= for staff)
    const keep = params.get('client');
    if (params.has('token_hash') || params.has('type') || params.has('error') || params.has('code') || location.hash) {
      history.replaceState(null, '', location.pathname + (keep ? '?client=' + encodeURIComponent(keep) : ''));
    }

    sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') location.replace(location.pathname); });

    // Sign-ins started on a plan canvas (vyracreate.com/plan) come back through this page, because the
    // login email always opens the dashboard. Send them back to the canvas they were on.
    if (data.session) {
      let back = null;
      try { back = JSON.parse(localStorage.getItem('vyra-after-login') || 'null'); } catch (e) { back = null; }
      if (back && typeof back.to === 'string' && /^\/plan\//.test(back.to) && Date.now() - (back.at || 0) < 2 * 3600e3) {
        try { localStorage.removeItem('vyra-after-login'); } catch (e) { /* nothing to tidy */ }
        location.replace(back.to);
        return;
      }
    }
    if (!data.session) {
      showLogin(badLink ? 'That login link expired or was already used. Type your email and we’ll send a new one.' : '');
      return;
    }
    await openDashboard(data.session);
  }

  boot().catch((err) => {
    console.error(err);
    message('Something went wrong', 'We couldn’t open your dashboard. Refresh the page to try again. If it keeps happening, email contact@vyracreate.com.');
  });
})();
