import { getConsentState, subscribeConsent } from './consent.js';

/**
 * Anonymous usage statistics: what visitors do on the site, sent to the guide server
 * (POST /api/events, stored in PostgreSQL), only after the visitor says yes in the cookie banner.
 *
 *   track('opened_offering', { offering: 'offering-12' })
 *   track('searched', { words: 'netsuite migration', results: 6 })
 *
 * A visit gets a random id that lives in this browser tab only (sessionStorage), so two visits
 * cannot be linked. Nothing personal is ever passed here: no names, emails, phone numbers or
 * guide question text (the server refuses anything that looks like contact details too).
 * Steps are sent in small batches every few seconds, and when the visitor leaves the page.
 */
const ASSISTANT_URL = import.meta.env.VITE_ASSISTANT_URL || '';
const ENDPOINT =
  import.meta.env.VITE_EVENTS_URL || (ASSISTANT_URL ? ASSISTANT_URL.replace(/\/api\/assistant\/?$/, '/api/events') : '');

/** Whether this site has somewhere to send statistics (the banner only asks when it has). */
export const statisticsAvailable = Boolean(ENDPOINT);
/** Changes when what is collected changes, so visitors are asked again. */
export const STATISTICS_VERSION = 'statistics-2026-12';

const VISIT_KEY = 'mindsuite-visit-v1';
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
const FLUSH_MS = 4000;

let queue = [];
let timer = null;

const allowed = () => statisticsAvailable && getConsentState().choice?.statistics === true;

/** The page address without the site's base path: "/erp-business", "/careers". */
const currentPage = () => {
  const path = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname;
  return (path.startsWith('/') ? path : `/${path}`).slice(0, 200) || '/';
};

function browserName(ua) {
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/SamsungBrowser/.test(ua)) return 'Samsung';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\/|CriOS/.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Other';
}
function osName(ua) {
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Other';
}

/** This visit's id and description, made once per browser tab. */
function visit() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VISIT_KEY));
    if (saved?.id) return saved;
  } catch {}
  const params = new URLSearchParams(location.search);
  const utm = (key) => params.get(key)?.slice(0, 60) || undefined;
  let cameFrom = 'direct';
  try {
    const ref = document.referrer && new URL(document.referrer);
    if (ref && ref.host !== location.host) cameFrom = ref.hostname.replace(/^www\./, '');
  } catch {}
  const ua = navigator.userAgent;
  const width = Math.min(screen.width || innerWidth, innerWidth || screen.width);
  const v = {
    id: crypto.randomUUID ? crypto.randomUUID() : fallbackUuid(),
    device: width < 600 ? 'phone' : width < 1024 ? 'tablet' : 'desktop',
    browser: browserName(ua),
    os: osName(ua),
    screen: `${screen.width}x${screen.height}`,
    language: document.documentElement.lang?.slice(0, 2) || 'en',
    landingPage: currentPage(),
    cameFrom,
    utmSource: utm('utm_source'),
    utmMedium: utm('utm_medium'),
    utmCampaign: utm('utm_campaign'),
    consentAt: getConsentState().choice?.date,
    consentVersion: STATISTICS_VERSION,
  };
  try {
    sessionStorage.setItem(VISIT_KEY, JSON.stringify(v));
  } catch {}
  return v;
}
function fallbackUuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Records one step of this visit (ignored unless the visitor agreed to statistics). */
let lastView = { page: null, at: 0 };
export function track(kind, { offering, page, ...detail } = {}) {
  if (!allowed()) return;
  page = page || currentPage();
  if (kind === 'page_view') {
    // One page counts once, even when the page renders twice in quick succession.
    if (lastView.page === page && Date.now() - lastView.at < 1000) return;
    lastView = { page, at: Date.now() };
  }
  queue.push({ kind, at: new Date().toISOString(), page, offering, detail });
  if (queue.length >= 40) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
}

/** Sends what is waiting. On leaving the page the browser's beacon carries it. */
function flush(leaving = false) {
  clearTimeout(timer);
  timer = null;
  if (!queue.length || !allowed()) return void (queue = []);
  const body = JSON.stringify({ session: visit(), events: queue.splice(0, 60) });
  // text/plain keeps this a simple request: no extra preflight call to the server.
  const blob = new Blob([body], { type: 'text/plain' });
  if (leaving && navigator.sendBeacon?.(ENDPOINT, blob)) return;
  fetch(ENDPOINT, { method: 'POST', body: blob, keepalive: true, credentials: 'omit' }).catch(() => {});
  if (queue.length) timer = setTimeout(() => flush(), FLUSH_MS);
}

if (typeof window !== 'undefined' && statisticsAvailable) {
  addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
  });

  // Contact links anywhere on the site (share menus record their own clicks).
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target.closest?.('a[href]');
      if (!link || link.closest('.share-menu')) return;
      const href = link.getAttribute('href');
      const via = href.startsWith('tel:') ? 'phone' : href.startsWith('mailto:') ? 'email' : /wa\.me\//.test(href) ? 'whatsapp' : null;
      if (via) track('clicked_contact', { via });
    },
    true
  );

  // Saying yes starts the visit here; saying no (or changing one's mind) drops what is waiting.
  let wasAllowed = allowed();
  subscribeConsent(() => {
    const now = allowed();
    if (now && !wasAllowed) track('page_view');
    if (!now) {
      queue = [];
      try {
        sessionStorage.removeItem(VISIT_KEY);
      } catch {}
    }
    wasAllowed = now;
  });
}
