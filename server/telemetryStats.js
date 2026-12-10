/**
 * The telemetry stats pages, served by the guide server behind a password:
 *
 *   /stats                 the last 30 days: visits, path to an enquiry, top offerings, searches…
 *   /stats/session/<id>    one visit, step by step
 *
 * The password is STATS_PASSWORD (HTTP Basic sign-in; any user name). Without it the pages are off.
 */
import { timingSafeEqual } from 'node:crypto';

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (v) => Number(v || 0).toLocaleString('en-US');
const pct = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : '–');
const minutes = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)} min ${sec % 60} s` : `${sec || 0} s`);
const when = (d) => new Date(d).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const COUNTRY = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (code) => {
  try {
    return code ? COUNTRY.of(code) : 'Unknown';
  } catch {
    return code;
  }
};

const KIND_LABEL = {
  page_view: 'Opened page',
  opened_family: 'Reading family',
  opened_offering: 'Opened offering details',
  searched: 'Searched',
  added_to_list: 'Added to enquiry list',
  removed_from_list: 'Removed from enquiry list',
  shared: 'Shared',
  downloaded: 'Downloaded',
  changed_language: 'Changed language',
  took_tour: 'Guided tour',
  opened_enquiry: 'Opened the enquiry form',
  sent_enquiry: 'Sent an enquiry',
  clicked_contact: 'Clicked contact',
  error: 'Error',
  guide_opened: 'Opened the AI guide',
  guide_asked: 'Asked the AI guide',
  guide_suggested: 'Guide suggested',
  guide_clicked: 'Clicked a guide suggestion',
  guide_voice: 'Used voice',
  guide_details_given: 'Gave details to the guide',
  guide_emailed_offerings: 'Guide emailed offerings',
};

/** True when the request carries the stats password (HTTP Basic, any user name). */
export function statsAuthorized(req, password) {
  if (!password) return false;
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) return false;
  const given = Buffer.from(header.slice(6), 'base64').toString('utf8').split(':').slice(1).join(':');
  const a = Buffer.from(given);
  const b = Buffer.from(password);
  return a.length === b.length && timingSafeEqual(a, b);
}

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>
:root{--ink:#1f1b3a;--muted:#6b6690;--line:#e4e0f2;--soft:#f6f4fc;--brand:#5650a2;--good:#16794a}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:#fbfaff}
main{max-width:1100px;margin:0 auto;padding:24px 16px 48px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 10px}
.muted{color:var(--muted)}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-top:16px}
.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 14px}.card b{display:block;font-size:22px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{background:var(--soft);font-weight:600;font-size:12px;color:var(--muted)}
td.n{text-align:right;font-variant-numeric:tabular-nums}.bar{height:8px;background:var(--brand);border-radius:4px;min-width:2px}
a{color:var(--brand)}.yes{color:var(--good);font-weight:600}.wrap{overflow-x:auto}code{font-size:12px}
footer{margin-top:32px;font-size:12px;color:var(--muted)}</style></head><body><main>${body}
<footer>Anonymous visits only: no names, emails, phone numbers or IP addresses are stored. Visits are deleted after 90 days.
Country and city: <a href="https://db-ip.com">IP Geolocation by DB-IP</a>.</footer></main></body></html>`;
}

function table(headers, rows, empty = 'Nothing yet.') {
  if (!rows.length) return `<p class="muted">${empty}</p>`;
  return `<div class="wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}
const barRows = (rows, label, total) =>
  rows.map((r) => [
    `<td>${label(r)}</td>`,
    `<td class="n">${num(r.n)}</td>`,
    `<td style="width:35%"><div class="bar" style="width:${total ? Math.round((100 * r.n) / total) : 0}%"></div></td>`,
  ]);

export async function statsOverview(db, offeringName) {
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  const since = `now() - interval '30 days'`;
  const [[totals], [funnel], offerings, countries, searches, sources, devices, recent] = await Promise.all([
    q(`SELECT count(*) AS sessions, coalesce(round(avg(duration_sec)),0) AS avg_sec,
              count(*) FILTER (WHERE reached_enquiry) AS enquiries,
              count(*) FILTER (WHERE started_at > now() - interval '1 day') AS today
       FROM sessions WHERE started_at > ${since}`),
    q(`SELECT * FROM enquiry_funnel_30d`),
    q(`SELECT offering_id, count(*) AS n FROM events WHERE kind = 'opened_offering' AND at > ${since} AND offering_id IS NOT NULL
       GROUP BY 1 ORDER BY 2 DESC LIMIT 15`),
    q(`SELECT country, count(*) AS n FROM sessions WHERE started_at > ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`),
    q(`SELECT lower(detail->>'words') AS words, count(*) AS n, round(avg((detail->>'results')::int)) AS results
       FROM events WHERE kind = 'searched' AND detail ? 'words' AND at > ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 15`),
    q(`SELECT coalesce(came_from, 'direct') AS source, count(*) AS n FROM sessions WHERE started_at > ${since}
       GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
    q(`SELECT coalesce(device, 'unknown') AS device, count(*) AS n FROM sessions WHERE started_at > ${since} GROUP BY 1 ORDER BY 2 DESC`),
    q(`SELECT * FROM session_summary LIMIT 50`),
  ]);
  const sessions = Number(totals.sessions);
  const opened = offerings.reduce((s, r) => s + Number(r.n), 0);

  const body = `<h1>Website visits</h1><p class="muted">Last 30 days · visitors who agreed to anonymous statistics</p>
<div class="cards">
 <div class="card"><b>${num(sessions)}</b>visits</div>
 <div class="card"><b>${num(totals.today)}</b>in the last 24 hours</div>
 <div class="card"><b>${minutes(Number(totals.avg_sec))}</b>average visit</div>
 <div class="card"><b>${num(totals.enquiries)}</b>visits that sent an enquiry</div>
</div>
<h2>Path to an enquiry</h2>${table(
    ['Step', 'Visits', 'Of all visits'],
    [
      ['Visited', funnel.sessions],
      ['Opened an offering', funnel.opened_an_offering],
      ['Added to the enquiry list', funnel.added_to_list],
      ['Opened the enquiry form', funnel.opened_enquiry],
      ['Sent an enquiry', funnel.sent_enquiry],
    ].map(([label, n]) => [`<td>${label}</td>`, `<td class="n">${num(n)}</td>`, `<td class="n">${pct(Number(n), Number(funnel.sessions))}</td>`])
  )}
<div class="grid">
 <section><h2>Most-opened offerings</h2>${table(['Offering', 'Opens', ''], barRows(offerings, (r) => esc(offeringName(r.offering_id)), opened))}</section>
 <section><h2>Countries</h2>${table(['Country', 'Visits', ''], barRows(countries, (r) => esc(country(r.country)), sessions))}</section>
 <section><h2>Searches</h2>${table(
   ['Search', 'Times', 'Results'],
   searches.map((r) => [`<td>${esc(r.words)}</td>`, `<td class="n">${num(r.n)}</td>`, `<td class="n">${num(r.results)}</td>`])
 )}</section>
 <section><h2>Where visitors came from</h2>${table(['Source', 'Visits', ''], barRows(sources, (r) => esc(r.source), sessions))}
 <h2>Devices</h2>${table(['Device', 'Visits', ''], barRows(devices, (r) => esc(r.device), sessions))}</section>
</div>
<h2>Latest visits</h2>${table(
    ['Started', 'Length', 'From', 'Device', 'Language', 'Steps', 'Offerings', 'Guide', 'Enquiry'],
    recent.map((s) => [
      `<td><a href="/stats/session/${esc(s.id)}">${when(s.started_at)}</a></td>`,
      `<td>${minutes(s.duration_sec)}</td>`,
      `<td>${esc([s.city, country(s.country)].filter(Boolean).join(', '))}</td>`,
      `<td>${esc(s.device || '')}</td>`,
      `<td>${esc(s.language || '')}</td>`,
      `<td class="n">${num(s.steps)}</td>`,
      `<td class="n">${num(s.offerings_opened)}</td>`,
      `<td class="n">${num(s.guide_questions)}</td>`,
      `<td>${s.reached_enquiry ? '<span class="yes">Yes</span>' : ''}</td>`,
    ])
  )}`;
  return page('Website visits · MindSuite', body);
}

export async function statsSession(db, id, offeringName) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows: [s] } = await db.query('SELECT * FROM sessions WHERE id = $1', [id]);
  if (!s) return null;
  const { rows: events } = await db.query('SELECT at, kind, page, offering_id, detail FROM events WHERE session_id = $1 ORDER BY at, id', [id]);
  const describe = (e) => {
    const d = e.detail || {};
    const parts = [];
    if (e.offering_id) parts.push(offeringName(e.offering_id));
    if (Array.isArray(d.offerings)) parts.push(d.offerings.map(offeringName).join(', '));
    else if (d.offerings) parts.push(`${d.offerings} offering${d.offerings === 1 ? '' : 's'}`);
    for (const [k, v] of Object.entries(d)) if (k !== 'offerings') parts.push(k === 'family' ? offeringName(v) : `${k}: ${v}`);
    if (e.kind === 'page_view' && e.page) parts.push(e.page);
    return esc(parts.join(' · '));
  };
  const facts = [
    ['Started', when(s.started_at)],
    ['Length', minutes(s.duration_sec)],
    ['From', [s.city, country(s.country)].filter(Boolean).join(', ')],
    ['Device', [s.device, s.browser, s.os, s.screen].filter(Boolean).join(' · ')],
    ['Language', s.language],
    ['Landing page', s.landing_page],
    ['Came from', s.came_from || 'direct'],
    ['Campaign', [s.utm_source, s.utm_medium, s.utm_campaign].filter(Boolean).join(' / ')],
    ['Sent an enquiry', s.reached_enquiry ? 'Yes' : 'No'],
  ].filter(([, v]) => v);
  const body = `<p><a href="/stats">← All visits</a></p><h1>One visit</h1><p class="muted"><code>${esc(s.id)}</code></p>
${table(['', ''], facts.map(([k, v]) => [`<th style="width:180px">${k}</th>`, `<td>${esc(v)}</td>`]))}
<h2>What happened</h2>${table(
    ['Time', 'Step', 'Details'],
    events.map((e) => [
      `<td>${new Date(e.at).toISOString().slice(11, 19)}</td>`,
      `<td>${esc(KIND_LABEL[e.kind] || e.kind)}</td>`,
      `<td>${describe(e)}</td>`,
    ])
  )}`;
  return page('One visit · MindSuite', body);
}
