/* Vyra client dashboard
 *
 * Plain JavaScript, no framework, nothing to build. app.js calls VyraDashboard.start(data) once, with
 * either the sample numbers (sample-data.js) or the logged-in client's numbers from Supabase. Both come
 * in the same shape, described at the top of sample-data.js.
 *
 *   Profit  = revenue - ad spend - Vyra retainer
 *   ROAS    = revenue / ad spend
 *   Revenue = jobs won in GoHighLevel from leads the ads brought in
 */
window.VyraDashboard = (function () {
  'use strict';

  let started = false;

  function start(DATA) {
    if (started || !DATA) return;
    started = true;
    const $ = (id) => document.getElementById(id);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---------- dates: 'YYYY-MM-DD' strings, which sort and compare as text ----------
    const DAY = 86400000;
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const pad = (n) => String(n).padStart(2, '0');
    const toMs = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    const toIso = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
    const keyOf = (s) => s.slice(0, 7);
    const firstOf = (key) => key + '-01';
    const lastOf = (key) => toIso(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0));
    const shiftMonth = (key, n) => toIso(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1 + n, 1)).slice(0, 7);
    const monthName = (key) => MONTHS[+key.slice(5, 7) - 1];
    const monthShort = (key) => monthName(key).slice(0, 3);
    const monthLong = (key) => monthName(key) + ' ' + key.slice(0, 4);
    const dayShort = (s) => monthShort(keyOf(s)) + ' ' + (+s.slice(8, 10));
    const dayLong = (s) => dayShort(s) + ', ' + s.slice(0, 4);
    const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
    const minIso = (a, b) => (a < b ? a : b);
    const maxIso = (a, b) => (a > b ? a : b);
    const inRange = (d, start, end) => d >= start && d <= end;
    const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

    const TODAY = DATA.today;
    const START = DATA.client.startDate;
    const FIRST_KEY = keyOf(START);
    const LAST_KEY = keyOf(TODAY);
    const MULTI_YEAR = FIRST_KEY.slice(0, 4) !== LAST_KEY.slice(0, 4); // only then do dates need the year
    const startLabel = START.slice(0, 4) === TODAY.slice(0, 4) ? dayShort(START) : dayLong(START);

    // Each customer's first job, so a repeat job isn't counted as a new customer
    const firstJobOf = new Map();
    DATA.jobs.slice().sort(byDate).forEach((j) => { if (!firstJobOf.has(j.customer)) firstJobOf.set(j.customer, j.id); });

    // ---------- numbers ----------
    const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
    const trimZero = (s) => s.replace(/\.0$/, '');
    const money = (n) => (Math.round(n) < 0 ? '−$' : '$') + nf.format(Math.abs(Math.round(n)));
    const cents = (n) => '$' + n.toFixed(2);
    const count = (n) => nf.format(Math.round(n));
    const percent = (r, digits) => {
      const v = (r * 100).toFixed(digits);
      return (Number(v) === 0 ? (0).toFixed(digits) : Number(v) < 0 ? '−' + v.slice(1) : v) + '%';
    };
    // When they're down money, every profit number says "loss" instead (the amount keeps its minus sign)
    const profitWord = (n) => (Math.round(n) < 0 ? 'Loss' : 'Profit');
    const times = (r) => r.toFixed(1) + 'x';
    function compact(n) {
      const a = Math.abs(n);
      const sign = n < 0 ? '−' : '';
      if (a >= 1e6) return sign + '$' + trimZero((a / 1e6).toFixed(1)) + 'M';
      if (a >= 1e4) return sign + '$' + Math.round(a / 1e3) + 'K';
      if (a >= 1e3) return sign + '$' + trimZero((a / 1e3).toFixed(1)) + 'K';
      return sign + '$' + Math.round(a);
    }
    const plural = (n, one, many) => count(n) + ' ' + (n === 1 ? one : many);

    // ---------- DOM helpers (outside text always goes in as text, never as HTML) ----------
    function el(tag, attrs) {
      const node = document.createElement(tag);
      if (attrs) {
        for (const k in attrs) {
          const v = attrs[k];
          if (v == null || v === false) continue;
          if (k === 'class') node.className = v;
          else if (k === 'text') node.textContent = v;
          else node.setAttribute(k, v === true ? '' : v);
        }
      }
      for (let i = 2; i < arguments.length; i++) {
        const kids = [].concat(arguments[i]);
        for (const kid of kids) if (kid != null && kid !== false) node.append(kid.nodeType ? kid : String(kid));
      }
      return node;
    }
    const SVG_NS = 'http://www.w3.org/2000/svg';
    function arrowIcon(up) {
      const s = document.createElementNS(SVG_NS, 'svg');
      [['width', '12'], ['height', '12'], ['viewBox', '0 0 16 16'], ['fill', 'none'], ['stroke', 'currentColor'],
        ['stroke-width', '1.8'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]
        .forEach(([k, v]) => s.setAttribute(k, v));
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', up ? 'M8 13V3.5M4 7.5l4-4 4 4' : 'M8 3v9.5M4 8.5l4 4 4-4');
      s.append(p);
      return s;
    }

    // ---------- state ----------
    const state = { mode: 'lifetime', month: LAST_KEY, view: 'chart', hover: null };

    function period() {
      if (state.mode === 'lifetime') {
        return { mode: 'lifetime', key: null, start: START, end: TODAY, axisStart: START, axisEnd: TODAY, partial: false };
      }
      const key = state.month;
      return {
        mode: 'month', key,
        start: maxIso(firstOf(key), START), end: minIso(lastOf(key), TODAY),
        axisStart: firstOf(key), axisEnd: lastOf(key),
        partial: lastOf(key) > TODAY,
      };
    }

    // ---------- the math ----------
    function totals(start, end, reach) {
      const t = { spend: 0, impressions: 0, clicks: 0, leads: 0, retainer: 0, retainerMonths: 0, revenue: 0, jobs: 0, newCustomers: 0, appts: 0, reach: reach || 0 };
      for (const r of DATA.adDaily) {
        if (!inRange(r.date, start, end)) continue;
        t.spend += r.spend; t.impressions += r.impressions; t.clicks += r.clicks; t.leads += r.leads;
      }
      for (const p of DATA.retainerPayments) if (inRange(p.date, start, end)) { t.retainer += p.amount; t.retainerMonths++; }
      for (const a of DATA.appointments) if (inRange(a.date, start, end)) t.appts++;
      const paidSoFar = new Map(); // what each customer has paid up to the end of the period
      for (const j of DATA.jobs) {
        if (inRange(j.date, start, end)) {
          t.revenue += j.amount; t.jobs++;
          if (firstJobOf.get(j.customer) === j.id) t.newCustomers++;
        }
        if (j.date <= end) paidSoFar.set(j.customer, (paidSoFar.get(j.customer) || 0) + j.amount);
      }
      let paidTotal = 0;
      paidSoFar.forEach((v) => { paidTotal += v; });
      t.customers = paidSoFar.size;
      t.ltv = t.customers ? paidTotal / t.customers : 0; // lifetime value as of the end of the period
      t.putIn = t.spend + t.retainer;
      t.profit = t.revenue - t.putIn;
      t.backPerDollar = t.putIn ? t.revenue / t.putIn : 0;
      t.roas = t.spend ? t.revenue / t.spend : 0;
      t.roi = t.putIn ? t.profit / t.putIn : 0;
      t.cpa = t.jobs ? t.spend / t.jobs : 0;
      t.avgJob = t.jobs ? t.revenue / t.jobs : 0;
      t.closeRate = t.leads ? t.newCustomers / t.leads : 0;
      t.bookRate = t.leads ? t.appts / t.leads : 0;
      t.cpl = t.leads ? t.spend / t.leads : 0;
      t.ctr = t.impressions ? t.clicks / t.impressions : 0;
      t.cpc = t.clicks ? t.spend / t.clicks : 0;
      t.cpm = t.impressions ? (t.spend / t.impressions) * 1000 : 0;
      t.frequency = t.reach ? t.impressions / t.reach : 0;
      return t;
    }
    const monthTotals = (key) => totals(maxIso(firstOf(key), START), minIso(lastOf(key), TODAY), DATA.reachByMonth[key]);
    const periodTotals = (p) => (p.mode === 'lifetime' ? totals(START, TODAY, DATA.reachLifetime) : monthTotals(p.key));
    function previousMonth(p) {
      if (p.mode !== 'month') return null;
      const key = shiftMonth(p.key, -1);
      return key < FIRST_KEY ? null : { key, t: monthTotals(key) };
    }

    // Change vs last month. Money shows the dollar difference, everything else the percent change.
    function change(cur, prev, better, asMoney) {
      if (!isFinite(cur) || !isFinite(prev)) return null;
      const diff = cur - prev;
      let text;
      if (asMoney) {
        if (Math.round(diff) === 0) return { dir: 0, text: 'Same', tone: 'flat' };
        text = money(Math.abs(diff));
      } else {
        if (prev === 0) return null;
        const rel = diff / Math.abs(prev);
        if (Math.abs(rel) < 0.005) return { dir: 0, text: 'Same', tone: 'flat' };
        text = Math.round(Math.abs(rel) * 100) + '%';
      }
      const dir = diff > 0 ? 1 : -1;
      const tone = !better ? 'flat' : (better === 'up') === (dir > 0) ? 'good' : 'bad';
      return { dir, text, tone };
    }
    function changeNode(c, vsKey) {
      const node = el('span', { class: 'db-delta is-' + c.tone });
      if (c.dir) node.append(arrowIcon(c.dir > 0), el('span', { class: 'sr-only', text: c.dir > 0 ? 'Up ' : 'Down ' }));
      node.append(c.text + ' ', el('span', { class: 'db-delta-vs', text: 'vs ' + monthShort(vsKey) }));
      return node;
    }

    // ---------- summary ----------
    function renderPeriod(p) {
      document.querySelectorAll('.db-period [data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === p.mode)));
      $('db-month').hidden = p.mode !== 'month';
      if (p.mode === 'month') {
        $('db-month-label').textContent = monthLong(p.key) + (p.partial ? ' (so far)' : '');
        document.querySelector('.db-step[data-step="-1"]').disabled = p.key <= FIRST_KEY;
        document.querySelector('.db-step[data-step="1"]').disabled = p.key >= LAST_KEY;
      }
      $('db-stats-sub').textContent = p.mode === 'lifetime'
        ? 'Lifetime, since ' + startLabel + '.'
        : monthLong(p.key) + (p.partial ? ', so far.' : '.');
    }

    function renderSentence(t, p) {
      const b = (text) => el('strong', { text });
      const parts = [];
      if (p.mode === 'lifetime') parts.push('Since ' + startLabel + ', you’ve put in ', b(money(t.putIn)), ' (ads + Vyra)');
      else if (p.partial) parts.push('So far in ' + monthName(p.key) + ', you’ve put in ', b(money(t.putIn)));
      else parts.push('In ' + monthName(p.key) + ', you put in ', b(money(t.putIn)));

      const loss = Math.round(t.profit) < 0;
      const soFar = p.mode === 'lifetime' || p.partial ? ' so far' : '';
      if (t.revenue > 0) {
        parts.push(' and brought in ', b(money(t.revenue)), ' from ', b(plural(t.jobs, 'job', 'jobs')), '. ');
        if (loss) parts.push('That’s a ', b(money(t.profit)), ' loss' + soFar + ', or ', b(cents(t.backPerDollar)), ' back for every $1.');
        else parts.push('That’s ', b(money(t.profit)), ' profit, or ', b(cents(t.backPerDollar)), ' back for every $1.');
      } else {
        const when = p.mode === 'lifetime' ? 'yet' : p.partial ? 'yet this month' : 'in ' + monthName(p.key);
        if (loss) parts.push('. No jobs closed ' + when + ', so that’s a ', b(money(t.profit)), ' loss' + soFar + '.');
        else parts.push('. No jobs closed ' + when + '.');
      }
      $('db-sentence').replaceChildren(...parts.map((x) => (typeof x === 'string' ? document.createTextNode(x) : x)));
    }

    function renderTiles(t, p, prev) {
      const withChange = prev && !p.partial; // totals for a month in progress aren't comparable yet
      const tiles = [
        { label: 'Ad spend', value: t.spend, note: 'Paid to Meta for your ads', prev: prev && prev.t.spend, better: null },
        { label: 'Retainer', value: t.retainer, note: p.mode === 'lifetime' ? plural(t.retainerMonths, 'month', 'months') + ' with Vyra' : 'Paid to Vyra', noChange: true },
        { label: 'Gross revenue', value: t.revenue, note: 'From ' + plural(t.jobs, 'closed job', 'closed jobs'), prev: prev && prev.t.revenue, better: 'up' },
        { label: profitWord(t.profit), value: t.profit, note: 'Revenue minus ad spend and retainer', prev: prev && prev.t.profit, better: 'up', hero: true },
      ];
      $('db-tiles').replaceChildren(...tiles.map((x) => {
        const card = el('div', { class: 'db-tile' + (x.hero ? ' db-tile-hero' : '') },
          el('span', { class: 'db-tile-label', text: x.label }),
          el('strong', { class: 'db-tile-value', text: money(x.value) }),
          el('span', { class: 'db-tile-note', text: x.note }));
        if (withChange && !x.noChange) {
          const c = change(x.value, x.prev, x.better, true);
          if (c) card.append(changeNode(c, prev.key));
        }
        return card;
      }));
    }

    // ---------- chart: running totals of revenue vs. what went in ----------
    const chartBox = $('db-chart');
    let chart = null;
    let drawnWidth = 0;

    function seriesFor(p) {
      const add = (map, k, v) => map.set(k, (map.get(k) || 0) + v);
      const putIn = new Map();
      const revenue = new Map();
      DATA.adDaily.forEach((r) => { if (inRange(r.date, p.start, p.end)) add(putIn, r.date, r.spend); });
      DATA.retainerPayments.forEach((r) => { if (inRange(r.date, p.start, p.end)) add(putIn, r.date, r.amount); });
      DATA.jobs.forEach((j) => { if (inRange(j.date, p.start, p.end)) add(revenue, j.date, j.amount); });
      const out = [];
      let rev = 0;
      let put = 0;
      for (let t = toMs(p.start), end = toMs(p.end); t <= end; t += DAY) {
        const d = toIso(t);
        put += putIn.get(d) || 0;
        rev += revenue.get(d) || 0;
        out.push({ date: d, rev, put });
      }
      return out;
    }

    function niceScale(max) {
      if (!(max > 0)) max = 1000;
      const raw = max / 4;
      const pow = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw);
      let top = Math.ceil(max / step) * step;
      if (top - max < step * 0.12) top += step; // headroom for the end labels
      const ticks = [];
      for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
      return { top, ticks };
    }

    function xTicks(p) {
      const ticks = [];
      if (p.mode === 'lifetime') {
        const multiYear = FIRST_KEY.slice(0, 4) !== LAST_KEY.slice(0, 4);
        for (let k = FIRST_KEY; k <= LAST_KEY; k = shiftMonth(k, 1)) {
          const d = firstOf(k);
          if (d < p.axisStart) continue;
          const showYear = multiYear && (k.endsWith('-01') || k === FIRST_KEY);
          ticks.push({ date: d, label: monthShort(k) + (showYear ? ' ’' + k.slice(2, 4) : '') });
        }
      } else {
        const last = +p.axisEnd.slice(8, 10);
        [1, 8, 15, 22, 29].forEach((day) => {
          if (day <= last) ticks.push({ date: p.key + '-' + pad(day), label: monthShort(p.key) + ' ' + day });
        });
      }
      return ticks;
    }

    function renderChart() {
      const p = period();
      const pts = seriesFor(p);
      const W = Math.max(280, Math.round(chartBox.clientWidth || 0));
      drawnWidth = chartBox.clientWidth;
      const narrow = W < 560;
      const H = narrow ? 232 : 292;
      const m = { top: 12, right: narrow ? 54 : 66, bottom: 32, left: narrow ? 46 : 58 };
      const iw = W - m.left - m.right;
      const ih = H - m.top - m.bottom;
      const span = Math.max(1, daysBetween(p.axisStart, p.axisEnd));
      const xOf = (d) => m.left + (daysBetween(p.axisStart, d) / span) * iw;
      const maxV = pts.reduce((mx, q) => Math.max(mx, q.rev, q.put), 0);
      const { top, ticks } = niceScale(maxV);
      const yOf = (v) => m.top + (1 - v / top) * ih;
      const tickText = top >= 10000 ? compact : money;
      const f = (n) => n.toFixed(1);

      const last = pts[pts.length - 1];
      const label = last
        ? 'Running totals from ' + dayShort(p.start) + ' to ' + dayShort(last.date) + ': revenue ' + money(last.rev) + ', put in ' + money(last.put) + '.'
        : 'No data yet.';

      // Everything in this SVG is numbers or fixed words from this file
      let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + label.replace(/"/g, '') + '">';
      ticks.forEach((v) => {
        const y = f(yOf(v));
        s += '<line x1="' + m.left + '" x2="' + (W - m.right) + '" y1="' + y + '" y2="' + y + '" stroke="' + (v === 0 ? '#D4D4D8' : '#EDEDEF') + '" stroke-width="1" shape-rendering="crispEdges"/>';
        s += '<text class="tick" x="' + (m.left - 10) + '" y="' + y + '" dy="0.32em" text-anchor="end">' + tickText(v) + '</text>';
      });
      let lastX = -Infinity;
      xTicks(p).forEach((tk) => {
        const x = xOf(tk.date);
        if (x - lastX < (narrow ? 44 : 52)) return;
        lastX = x;
        s += '<line x1="' + f(x) + '" x2="' + f(x) + '" y1="' + (m.top + ih) + '" y2="' + (m.top + ih + 4) + '" stroke="#D4D4D8" stroke-width="1" shape-rendering="crispEdges"/>';
        s += '<text class="tick" x="' + f(x) + '" y="' + (H - 8) + '" text-anchor="' + (x - m.left < 14 ? 'start' : 'middle') + '">' + tk.label + '</text>';
      });

      if (pts.length) {
        const path = (key) => pts.map((q, i) => (i ? 'L' : 'M') + f(xOf(q.date)) + ' ' + f(yOf(q[key]))).join('');
        const revPath = path('rev');
        const base = f(yOf(0));
        s += '<path d="' + revPath + 'L' + f(xOf(last.date)) + ' ' + base + 'L' + f(xOf(pts[0].date)) + ' ' + base + 'Z" fill="rgba(17,17,19,.07)"/>';
        s += '<path d="' + path('put') + '" fill="none" stroke="#8E8E93" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
        s += '<path d="' + revPath + '" fill="none" stroke="#111113" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
        const lx = xOf(last.date);
        const yr = yOf(last.rev);
        const yp = yOf(last.put);
        s += '<circle cx="' + f(lx) + '" cy="' + f(yp) + '" r="4.5" fill="#8E8E93" stroke="#fff" stroke-width="2"/>';
        s += '<circle cx="' + f(lx) + '" cy="' + f(yr) + '" r="4.5" fill="#111113" stroke="#fff" stroke-width="2"/>';
        if (Math.abs(yr - yp) >= 16) {
          s += '<text class="end" x="' + f(lx + 10) + '" y="' + f(yr) + '" dy="0.32em">' + compact(last.rev) + '</text>';
          s += '<text class="end end-put" x="' + f(lx + 10) + '" y="' + f(yp) + '" dy="0.32em">' + compact(last.put) + '</text>';
        }
      }
      s += '<g class="xh" visibility="hidden"><line class="xh-line" y1="' + m.top + '" y2="' + (m.top + ih) + '" stroke="#111113" stroke-opacity=".28" stroke-width="1"/>';
      s += '<circle class="xh-put" r="4.5" fill="#8E8E93" stroke="#fff" stroke-width="2"/><circle class="xh-rev" r="4.5" fill="#111113" stroke="#fff" stroke-width="2"/></g>';
      s += '</svg>';

      chartBox.innerHTML = s;
      const tip = el('div', { class: 'db-tip', hidden: true });
      chartBox.append(tip);
      chart = { p, pts, xOf, yOf, m, W, iw, span, tip };
      if (state.hover != null && document.activeElement === chartBox) showPoint(state.hover);
    }

    function tipRow(keyClass, value, name) {
      return el('div', { class: 'db-tip-row' + (keyClass ? '' : ' db-tip-profit') },
        keyClass ? el('i', { class: 'db-key ' + keyClass, 'aria-hidden': 'true' }) : el('span'),
        el('strong', { text: value }), el('span', { text: name }));
    }

    function showPoint(i) {
      if (!chart || !chart.pts.length) return;
      i = Math.max(0, Math.min(chart.pts.length - 1, i));
      state.hover = i;
      const q = chart.pts[i];
      const x = chart.xOf(q.date);
      const g = chartBox.querySelector('.xh');
      g.setAttribute('visibility', 'visible');
      const line = g.querySelector('.xh-line');
      line.setAttribute('x1', x); line.setAttribute('x2', x);
      const cr = g.querySelector('.xh-rev');
      cr.setAttribute('cx', x); cr.setAttribute('cy', chart.yOf(q.rev));
      const cp = g.querySelector('.xh-put');
      cp.setAttribute('cx', x); cp.setAttribute('cy', chart.yOf(q.put));

      const tip = chart.tip;
      tip.replaceChildren(
        el('div', { class: 'db-tip-date', text: chart.p.mode === 'lifetime' ? dayLong(q.date) : dayShort(q.date) }),
        tipRow('db-key-rev', money(q.rev), 'Revenue'),
        tipRow('db-key-put', money(q.put), 'Put in'),
        tipRow(null, money(q.rev - q.put), profitWord(q.rev - q.put)));
      tip.hidden = false;
      const tw = tip.offsetWidth;
      let left = x + 14;
      if (left + tw > chart.W) left = x - 14 - tw;
      tip.style.transform = 'translate(' + Math.max(0, Math.round(left)) + 'px, 4px)';
    }

    function hidePoint() {
      if (!chart) return;
      const g = chartBox.querySelector('.xh');
      if (g) g.setAttribute('visibility', 'hidden');
      chart.tip.hidden = true;
    }

    function pointIndex(e) {
      const r = chartBox.getBoundingClientRect();
      const x = (e.clientX - r.left) * (chart.W / r.width);
      const dayIdx = Math.round(((x - chart.m.left) / chart.iw) * chart.span);
      const date = toIso(toMs(chart.p.axisStart) + dayIdx * DAY);
      return daysBetween(chart.pts[0].date, date);
    }

    chartBox.addEventListener('pointermove', (e) => { if (chart && chart.pts.length) showPoint(pointIndex(e)); });
    chartBox.addEventListener('pointerdown', (e) => { if (chart && chart.pts.length) showPoint(pointIndex(e)); });
    chartBox.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && document.activeElement !== chartBox) hidePoint(); });
    document.addEventListener('pointerdown', (e) => { if (!chartBox.contains(e.target)) hidePoint(); });

    // Phones: touch the chart and slide to move through the days. Once the finger has been held still for
    // a moment, the page stops scrolling until it lifts, so drifting up or down doesn't lose the spot.
    // A quick swipe up or down still scrolls the page. Long-press text selection and the copy menu are
    // switched off here and in the CSS.
    let hold = null;
    const endHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
    chartBox.addEventListener('touchstart', (e) => {
      endHold();
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      hold = { x: t.clientX, y: t.clientY, locked: false };
      hold.timer = setTimeout(() => { if (hold) hold.locked = true; }, 180);
    }, { passive: true });
    chartBox.addEventListener('touchmove', (e) => {
      if (!hold || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (hold.locked) {
        if (e.cancelable) e.preventDefault();
        if (chart && chart.pts.length) showPoint(pointIndex(t));
      } else if (Math.abs(t.clientY - hold.y) > 8 && Math.abs(t.clientY - hold.y) > Math.abs(t.clientX - hold.x)) {
        endHold();
      }
    }, { passive: false });
    chartBox.addEventListener('touchend', endHold);
    chartBox.addEventListener('touchcancel', endHold);
    chartBox.addEventListener('contextmenu', (e) => e.preventDefault());
    chartBox.addEventListener('selectstart', (e) => e.preventDefault());
    chartBox.addEventListener('focus', () => { if (chart && chart.pts.length) showPoint(state.hover != null ? state.hover : chart.pts.length - 1); });
    chartBox.addEventListener('blur', hidePoint);
    chartBox.addEventListener('keydown', (e) => {
      if (!chart || !chart.pts.length) return;
      const i = state.hover != null ? state.hover : chart.pts.length - 1;
      const step = e.shiftKey ? 7 : 1;
      const moves = { ArrowLeft: i - step, ArrowRight: i + step, Home: 0, End: chart.pts.length - 1 };
      if (e.key in moves) { e.preventDefault(); showPoint(moves[e.key]); } else if (e.key === 'Escape') hidePoint();
    });

    // Redraw the chart when its width changes. The redraw waits for the next frame: redrawing inside the
    // observer's callback changes the box's height mid-frame, which makes the browser report
    // "ResizeObserver loop completed with undelivered notifications".
    if ('ResizeObserver' in window) {
      let queued = false;
      new ResizeObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          if (state.view === 'chart' && chartBox.clientWidth && chartBox.clientWidth !== drawnWidth) renderChart();
        });
      }).observe(chartBox);
    }

    function renderChartTable(p) {
      const pts = seriesFor(p);
      // Newest first. Lifetime: the total at the end of each month. A month: every day.
      const rows = (p.mode === 'lifetime'
        ? pts.filter((q, i) => !pts[i + 1] || keyOf(pts[i + 1].date) !== keyOf(q.date))
        : pts.slice()).reverse();
      const th = (text, cls) => el('th', { scope: 'col', class: cls, text });
      const td = (text) => el('td', { class: 'num', text });
      $('db-chart-table').replaceChildren(el('table', null,
        el('caption', { class: 'sr-only', text: 'Running totals' }),
        el('thead', null, el('tr', null, th('Date'), th('Revenue', 'num'), th('Put in', 'num'),
          th(rows.some((q) => Math.round(q.rev - q.put) < 0) ? 'Profit / loss' : 'Profit', 'num'))),
        el('tbody', null, rows.map((q) => el('tr', null,
          el('td', { text: MULTI_YEAR && p.mode === 'lifetime' ? dayLong(q.date) : dayShort(q.date) }),
          td(money(q.rev)), td(money(q.put)), td(money(q.rev - q.put)))))));
    }

    function renderChartArea(p) {
      const asTable = state.view === 'table';
      document.querySelectorAll('.db-chart-card [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
      chartBox.hidden = asTable;
      $('db-chart-help').hidden = asTable;
      $('db-chart-table').hidden = !asTable;
      if (asTable) renderChartTable(p);
      else { state.hover = null; renderChart(); }
    }

    // ---------- all stats ----------
    const has = {
      spend: (t) => t.spend > 0, putIn: (t) => t.putIn > 0, jobs: (t) => t.jobs > 0, leads: (t) => t.leads > 0,
      customers: (t) => t.customers > 0, impressions: (t) => t.impressions > 0, clicks: (t) => t.clicks > 0, reach: (t) => t.reach > 0,
      always: () => true,
    };
    // fullMonthOnly: totals, close rate and frequency keep changing until a month ends, so they're only compared for full months
    const RESULTS = [
      { key: 'roas', label: 'ROAS', sub: 'Return on ad spend', has: has.spend, value: (t) => times(t.roas), note: (t) => cents(t.roas) + ' back for every $1 in ads', better: 'up' },
      { key: 'roi', label: 'ROI', sub: 'Return on investment', has: has.putIn, value: (t) => percent(t.roi, 0), note: (t) => profitWord(t.profit) + ' on everything you put in, retainer included', better: 'up' },
      { key: 'cpa', label: 'CPA', sub: 'Cost per job', has: has.jobs, value: (t) => money(t.cpa), note: () => 'Ad spend ÷ jobs closed', better: 'down' },
      { key: 'jobs', label: 'Jobs closed', has: has.always, value: (t) => count(t.jobs), note: (t) => plural(t.newCustomers, 'new customer', 'new customers'), better: 'up', fullMonthOnly: true },
      { key: 'avgJob', label: 'Average job', has: has.jobs, value: (t) => money(t.avgJob), note: () => 'Revenue ÷ jobs', better: 'up' },
      { key: 'ltv', label: 'Customer lifetime value', has: has.customers, value: (t) => money(t.ltv), note: () => 'Average paid per customer, repeat jobs included', better: 'up' },
      { key: 'closeRate', label: 'Close rate', has: has.leads, value: (t) => percent(t.closeRate, 1), note: () => 'Leads that became customers', better: 'up', fullMonthOnly: true },
      { key: 'appts', label: 'Appointments', has: has.always, value: (t) => count(t.appts), note: (t) => (t.leads ? percent(t.bookRate, 0) + ' of leads booked' : 'Leads that booked'), better: 'up', fullMonthOnly: true },
    ];
    const ADS = [
      { key: 'leads', label: 'Leads', has: has.always, value: (t) => count(t.leads), note: () => 'People who sent you their info', better: 'up', fullMonthOnly: true },
      { key: 'cpl', label: 'Cost per lead', has: has.leads, value: (t) => cents(t.cpl), note: () => 'Ad spend ÷ leads', better: 'down' },
      { key: 'ctr', label: 'CTR', sub: 'Click-through rate', has: has.impressions, value: (t) => percent(t.ctr, 2), note: () => 'Ad views that turned into a click', better: 'up' },
      { key: 'cpc', label: 'CPC', sub: 'Cost per click', has: has.clicks, value: (t) => cents(t.cpc), note: () => 'What each click cost', better: 'down' },
      { key: 'cpm', label: 'CPM', sub: 'Cost per 1,000 views', has: has.impressions, value: (t) => cents(t.cpm), note: () => 'What 1,000 ad views cost', better: 'down' },
      { key: 'impressions', label: 'Impressions', has: has.always, value: (t) => count(t.impressions), note: () => 'Times your ads were shown', better: null, fullMonthOnly: true },
      { key: 'reach', label: 'Reach', has: has.always, value: (t) => count(t.reach), note: () => 'Different people who saw your ads', better: null, fullMonthOnly: true },
      { key: 'frequency', label: 'Frequency', has: has.reach, value: (t) => t.frequency.toFixed(1), note: () => 'Times each person saw your ads, on average', better: null, fullMonthOnly: true },
    ];

    function statCard(def, t, p, prev) {
      const label = el('span', { class: 'db-stat-label' }, def.label);
      if (def.sub) label.append(' ', el('span', { class: 'db-stat-sub', text: '· ' + def.sub }));
      const ok = def.has(t);
      const card = el('div', { class: 'db-stat' }, label,
        el('strong', { class: 'db-stat-value', text: ok ? def.value(t) : '—' }),
        el('span', { class: 'db-stat-note', text: def.note(t) }));
      if (ok && prev && def.has(prev.t) && !(def.fullMonthOnly && p.partial)) {
        const c = change(t[def.key], prev.t[def.key], def.better, false);
        if (c) card.append(changeNode(c, prev.key));
      }
      return card;
    }

    function renderStats(t, p, prev) {
      const steps = [['Saw your ads', t.reach], ['Clicked', t.clicks], ['Leads', t.leads], ['Booked', t.appts], ['Jobs', t.jobs]];
      $('db-funnel').replaceChildren(...steps.map(([name, v]) => el('li', null, el('span', { text: name }), el('strong', { text: count(v) }))));
      $('db-stats-results').replaceChildren(...RESULTS.map((d) => statCard(d, t, p, prev)));
      $('db-stats-ads').replaceChildren(...ADS.map((d) => statCard(d, t, p, prev)));
    }

    // ---------- month by month ----------
    function renderMonths(p) {
      const section = $('db-months-section');
      section.hidden = p.mode !== 'lifetime';
      if (section.hidden) return;
      const keys = [];
      for (let k = LAST_KEY; k >= FIRST_KEY; k = shiftMonth(k, -1)) keys.push(k);
      const all = totals(START, TODAY, DATA.reachLifetime);
      const anyLoss = Math.round(all.profit) < 0 || keys.some((k) => Math.round(monthTotals(k).profit) < 0);
      const th = (text) => el('th', { scope: 'col', role: 'columnheader', class: text === 'Month' ? null : 'num', text });
      // On a phone each month turns into a card (see the CSS), so every cell carries its own label.
      // The roles keep it readable as a table for screen readers in both layouts.
      const td = (label, text) => el('td', { role: 'cell', class: 'num', 'data-label': label, text });
      const cells = (t) => [td('Ad spend', money(t.spend)), td('Retainer', money(t.retainer)), td('Revenue', money(t.revenue)),
        td(profitWord(t.profit), money(t.profit)), td('Jobs', count(t.jobs)), td('ROAS', t.spend ? times(t.roas) : '—')];
      $('db-months').replaceChildren(el('table', { role: 'table' },
        el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' },
          ['Month', 'Ad spend', 'Retainer', 'Revenue', anyLoss ? 'Profit / loss' : 'Profit', 'Jobs', 'ROAS'].map(th))),
        el('tbody', { role: 'rowgroup' }, keys.map((k) => el('tr', { role: 'row', 'data-month': k },
          el('th', { scope: 'row', role: 'rowheader' },
            el('button', { type: 'button', class: 'db-row-btn', 'data-month': k, text: monthLong(k) }),
            lastOf(k) > TODAY ? el('span', { class: 'db-soft', text: ' (so far)' }) : null),
          cells(monthTotals(k))))),
        el('tfoot', { role: 'rowgroup' }, el('tr', { role: 'row' },
          el('th', { scope: 'row', role: 'rowheader', text: 'Total' }), cells(all)))));
    }

    // ---------- wiring ----------
    function renderAll() {
      const p = period();
      const t = periodTotals(p);
      const prev = previousMonth(p);
      renderPeriod(p);
      renderSentence(t, p);
      renderTiles(t, p, prev);
      renderChartArea(p);
      renderStats(t, p, prev);
      renderMonths(p);
    }

    document.querySelectorAll('.db-period [data-mode]').forEach((b) => b.addEventListener('click', () => {
      if (state.mode === b.dataset.mode) return;
      state.mode = b.dataset.mode;
      renderAll();
    }));
    document.querySelectorAll('.db-step').forEach((b) => b.addEventListener('click', () => {
      const next = shiftMonth(state.month, +b.dataset.step);
      if (next < FIRST_KEY || next > LAST_KEY) return;
      state.month = next;
      renderAll();
    }));
    document.querySelectorAll('.db-chart-card [data-view]').forEach((b) => b.addEventListener('click', () => {
      state.view = b.dataset.view;
      renderChartArea(period());
    }));
    $('db-months').addEventListener('click', (e) => {
      const row = e.target.closest('[data-month]');
      if (!row) return;
      state.mode = 'month';
      state.month = row.dataset.month;
      renderAll();
      $('main').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    });

    $('db-client-name').textContent = DATA.client.name;
    $('db-sample-tag').hidden = !DATA.sample;
    renderAll();
  }

  return { start };
})();
