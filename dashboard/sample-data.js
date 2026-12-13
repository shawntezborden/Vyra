/* Vyra client dashboard: SAMPLE DATA
 *
 * Stands in for the real data until the backend is connected. It has the same shape the real data
 * will have, so dashboard.js doesn't change when we swap it out:
 *
 *   client            name, trade, start date, monthly retainer        (Supabase: clients)
 *   retainerPayments  [{ date, amount }]                               (Stripe / Vyra invoices)
 *   adDaily           [{ date, spend, impressions, clicks, leads }]    (Meta Marketing API insights by day, pulled every hour)
 *   reachByMonth      { 'YYYY-MM': people }                            (Meta insights for each month: reach can't be added up
 *   reachLifetime     people                                             across days, so it's pulled per month and for all time)
 *   appointments      [{ date }]                                       (GoHighLevel: appointments booked from ad leads)
 *   jobs              [{ id, customer, amount, date }]                 (GoHighLevel: deals marked won, with the job amount.
 *                                                                        customer is the contact's id, so repeat jobs add up)
 *
 * The leads themselves stay in GoHighLevel, where the client follows up on them. The dashboard only
 * needs the counts and amounts above.
 *
 * Everything here is made up. It comes from a fixed seed and is dated relative to today, so the demo
 * always looks current: six months of a roofing client, the last one still in progress.
 */
window.VYRA_SAMPLE = (function () {
  'use strict';

  // Seeded random numbers (mulberry32): the same sample on every load
  let seed = 2699;
  function rand() {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const between = (lo, hi) => lo + (hi - lo) * rand();
  const chance = (p) => rand() < p;
  const roundTo = (n, step) => Math.round(n / step) * step;

  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (t) => {
    const d = new Date(t);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  };
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  const now = new Date();
  const Y = now.getFullYear();
  const M = now.getMonth();
  const today = Date.UTC(Y, M, now.getDate());
  const start = Date.UTC(Y, M - 5, 1); // Date.UTC rolls negative months back into the previous year
  const days = Math.round((today - start) / DAY) + 1;
  const monthIndex = (t) => {
    const d = new Date(t);
    const s = new Date(start);
    return (d.getUTCFullYear() - s.getUTCFullYear()) * 12 + d.getUTCMonth() - s.getUTCMonth();
  };

  const client = { name: 'Demo Roofing Co.', trade: 'Roofing', startDate: iso(start), retainer: 2500 };

  // Retainer: paid to Vyra on the 1st of every month
  const retainerPayments = [];
  for (let m = 0; m < 6; m++) retainerPayments.push({ date: iso(Date.UTC(Y, M - 5 + m, 1)), amount: client.retainer });

  // Daily ad numbers: month 1 is the learning phase (pricier leads), then spend settles around $150 a day
  const BUDGET = [92, 118, 140, 150, 155, 158];
  const adDaily = [];
  let cpm = 23;
  for (let i = 0; i < days; i++) {
    const t = start + i * DAY;
    const mi = monthIndex(t);
    const weekday = new Date(t).getUTCDay();
    const spend = roundTo(BUDGET[mi] * (weekday === 0 || weekday === 6 ? 0.86 : 1) * between(0.86, 1.14), 0.01);
    cpm = Math.min(27, Math.max(18, cpm + between(-0.8, 0.8)));
    const impressions = Math.round((spend / cpm) * 1000);
    const clicks = Math.round(impressions * between(0.0105, 0.0148) * (mi === 0 ? 0.88 : 1));
    const expected = spend / (mi === 0 ? between(66, 84) : between(46, 64));
    const leads = Math.floor(expected) + (chance(expected % 1) ? 1 : 0);
    adDaily.push({ date: iso(t), spend, impressions, clicks, leads });
  }

  // Reach: people per month (about 2 views each), and for all time (the same people come back month to month)
  const reachByMonth = {};
  const impressionsByMonth = {};
  adDaily.forEach((r) => { const k = r.date.slice(0, 7); impressionsByMonth[k] = (impressionsByMonth[k] || 0) + r.impressions; });
  let reachSum = 0;
  Object.keys(impressionsByMonth).forEach((k) => {
    reachByMonth[k] = Math.round(impressionsByMonth[k] / between(1.75, 2.3));
    reachSum += reachByMonth[k];
  });
  const reachLifetime = Math.round(reachSum * 0.64);

  // What the leads turned into: about a third book, about 1 in 8 of those close, some customers come back
  const jobAmount = () => (chance(0.6) ? roundTo(between(9500, 19500), 50) : roundTo(between(650, 3400), 25)); // full roof or a repair
  const repeatAmount = () => (chance(0.5) ? roundTo(between(1200, 3800), 25) : roundTo(between(400, 1500), 25)); // gutters or a repair
  const appointments = [];
  const jobs = [];
  let customerNo = 0;
  let jobNo = 0;
  adDaily.forEach((row) => {
    const created = Date.parse(row.date + 'T00:00:00Z');
    const mi = monthIndex(created);
    for (let k = 0; k < row.leads; k++) {
      // Draw every number up front so the sample doesn't shift as the days go by
      const books = chance(0.35);
      const bookLag = Math.round(between(0, 5));
      const closes = chance(mi === 0 ? 0.06 : 0.13);
      const closeLag = Math.round(between(6, 28));
      const amount = jobAmount();
      const comesBack = chance(0.18);
      const backLag = Math.round(between(18, 70));
      const again = repeatAmount();

      const booked = created + bookLag * DAY;
      if (!books || booked > today) continue;
      appointments.push({ date: iso(booked) });
      const closed = booked + closeLag * DAY;
      if (!closes || closed > today) continue;
      const customer = 'C' + (++customerNo);
      jobs.push({ id: 'J' + (++jobNo), customer, amount, date: iso(closed) });
      const back = closed + backLag * DAY;
      if (comesBack && back <= today) jobs.push({ id: 'J' + (++jobNo), customer, amount: again, date: iso(back) });
    }
  });
  appointments.sort(byDate);
  jobs.sort(byDate);

  return { sample: true, client, today: iso(today), retainerPayments, adDaily, reachByMonth, reachLifetime, appointments, jobs };
})();
