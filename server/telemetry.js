/**
 * Website telemetry: anonymous visits (sessions) and what happened in them, kept in PostgreSQL.
 *
 *   POST /api/events   { session: {...}, events: [{ kind, at, page, offering, detail }] }
 *
 * The website sends steps only for visitors who said yes to "anonymous usage statistics" in
 * the cookie banner. Each visit has a random id made in the browser tab, so visits cannot be
 * linked to each other or to a person. The server looks up the visitor's country and city in
 * an offline database (DB-IP Lite, CC BY 4.0) when a visit first arrives, then forgets the IP
 * address: it is never stored. Names, emails, phone numbers and guide question text are never
 * accepted (see clean() below).
 *
 * Needs DATABASE_URL (Render: the Postgres database's internal connection string). Without it
 * the endpoint accepts and discards steps, so the website works the same either way.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA = join(here, 'telemetry-schema.sql');
const KEEP_DAYS = 90;

// Each kind of step, and the facts it may carry: key -> 'text' | 'number' | 'boolean' | 'offerings'.
const KINDS = {
  page_view: {},
  opened_family: { family: 'text' },
  opened_offering: {},
  searched: { words: 'text', results: 'number' },
  added_to_list: {},
  removed_from_list: {},
  shared: { channel: 'text' },
  downloaded: { format: 'text', offerings: 'number' },
  changed_language: { from: 'text', to: 'text' },
  took_tour: { step: 'number', of: 'number' },
  opened_enquiry: { offerings: 'number' },
  sent_enquiry: { reference: 'text', offerings: 'number' },
  clicked_contact: { via: 'text' },
  error: { where: 'text', code: 'text' },
  guide_opened: {},
  guide_asked: { topic: 'text', mode: 'text', documents: 'number' },
  guide_suggested: { offerings: 'offerings' },
  guide_clicked: {},
  guide_voice: { used: 'boolean' },
  guide_details_given: { given: 'boolean' },
  guide_emailed_offerings: { offerings: 'offerings' },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFFERING = /^offering-\d{1,4}$/;
// Anything that looks like contact details is refused outright, wherever it appears.
const CONTACT = /@|\+?\d[\d\s().-]{7,}\d/;

const text = (v, max) => (typeof v === 'string' && v.trim() && !CONTACT.test(v) ? v.trim().slice(0, max) : null);
const pick = (v, allowed) => (allowed.includes(v) ? v : null);

/** One step from the website, reduced to the facts allowed for its kind (or null). */
function cleanEvent(e, now) {
  if (!e || typeof e !== 'object' || !(e.kind in KINDS)) return null;
  const at = Date.parse(e.at);
  const detail = {};
  for (const [key, type] of Object.entries(KINDS[e.kind])) {
    const v = e.detail?.[key];
    if (type === 'text' && text(v, 80)) detail[key] = text(v, 80);
    if (type === 'number' && Number.isFinite(v)) detail[key] = Math.max(0, Math.min(10_000, Math.round(v)));
    if (type === 'boolean' && typeof v === 'boolean') detail[key] = v;
    if (type === 'offerings' && Array.isArray(v)) {
      const ids = v.filter((id) => typeof id === 'string' && OFFERING.test(id)).slice(0, 5);
      if (ids.length) detail[key] = ids;
    }
  }
  return {
    kind: e.kind,
    // The browser's clock, unless it is far off: then the time the step arrived.
    at: Number.isFinite(at) && Math.abs(now - at) < 6 * 3600_000 ? new Date(at) : new Date(now),
    page: typeof e.page === 'string' && e.page.startsWith('/') ? e.page.slice(0, 200) : null,
    offering: typeof e.offering === 'string' && OFFERING.test(e.offering) ? e.offering : null,
    detail,
  };
}

/** The visit's description from the website (only used when the visit is first seen). */
function cleanSession(s) {
  if (!s || typeof s !== 'object' || !UUID.test(s.id || '')) return null;
  const consentAt = Date.parse(s.consentAt);
  if (!Number.isFinite(consentAt) || !text(s.consentVersion, 40)) return null;
  return {
    id: s.id.toLowerCase(),
    device: pick(s.device, ['phone', 'tablet', 'desktop']),
    browser: pick(s.browser, ['Chrome', 'Safari', 'Edge', 'Firefox', 'Samsung', 'Opera', 'Other']),
    os: pick(s.os, ['Android', 'iOS', 'Windows', 'macOS', 'Linux', 'ChromeOS', 'Other']),
    screen: /^\d{2,5}x\d{2,5}$/.test(s.screen || '') ? s.screen : null,
    language: pick(s.language, ['en', 'fr', 'ar']),
    landingPage: typeof s.landingPage === 'string' && s.landingPage.startsWith('/') ? s.landingPage.slice(0, 200) : null,
    cameFrom: text(s.cameFrom, 100),
    utmSource: text(s.utmSource, 60),
    utmMedium: text(s.utmMedium, 60),
    utmCampaign: text(s.utmCampaign, 60),
    consentAt: new Date(consentAt),
    consentVersion: text(s.consentVersion, 40),
  };
}

/** Country and city for an IP address, from the offline DB-IP Lite database (or nothing). */
async function openLocator() {
  try {
    const { default: maxmind } = await import('maxmind');
    const require = createRequire(import.meta.url);
    const dir = dirname(require.resolve('@ip-location-db/dbip-city-mmdb/package.json'));
    const [v4, v6] = await Promise.all([
      maxmind.open(join(dir, 'dbip-city-ipv4.mmdb')),
      maxmind.open(join(dir, 'dbip-city-ipv6.mmdb')),
    ]);
    return (ip) => {
      const address = String(ip || '').replace(/^::ffff:/, '');
      if (!maxmind.validate(address)) return {};
      const found = (address.includes(':') ? v6 : v4).get(address);
      return { country: found?.country_code?.slice(0, 2) || null, city: found?.city?.slice(0, 80) || null };
    };
  } catch (err) {
    console.warn('[telemetry] country lookup unavailable:', err.message);
    return () => ({});
  }
}

export async function createTelemetry({ databaseUrl, ssl } = {}) {
  if (!databaseUrl) return { enabled: false, record: async () => 0, db: null };

  const { default: pg } = await import('pg');
  // Render's internal address has no dots and needs no TLS; its external one does.
  const needsTls = ssl ?? /\.render\.com|sslmode=require/.test(databaseUrl);
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 4,
    idleTimeoutMillis: 30_000,
    ...(needsTls ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  pool.on('error', (err) => console.error('[telemetry] database connection error:', err.message));

  let ready = false;
  try {
    await pool.query(readFileSync(SCHEMA, 'utf8'));
    ready = true;
  } catch (err) {
    console.error('[telemetry] could not prepare the database; steps will be discarded:', err.message);
  }
  const locate = await openLocator();

  /** Saves one batch from the website. Returns how many steps were stored. */
  async function record(ip, body) {
    if (!ready) return 0;
    const session = cleanSession(body?.session);
    if (!session) return 0;
    const now = Date.now();
    const events = (Array.isArray(body?.events) ? body.events : [])
      .slice(0, 60)
      .map((e) => cleanEvent(e, now))
      .filter(Boolean);
    if (!events.length) return 0;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // A new visit: look up where it comes from now, while the IP address is at hand.
      const exists = await client.query('SELECT 1 FROM sessions WHERE id = $1', [session.id]);
      if (!exists.rowCount) {
        const place = locate(ip);
        const first = new Date(Math.min(...events.map((e) => e.at.getTime())));
        await client.query(
          `INSERT INTO sessions (id, started_at, last_seen_at, device, browser, os, screen, language, landing_page,
             came_from, utm_source, utm_medium, utm_campaign, country, city, consent_at, consent_version)
           VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
           ON CONFLICT (id) DO NOTHING`,
          [session.id, first, session.device, session.browser, session.os, session.screen, session.language,
           session.landingPage, session.cameFrom, session.utmSource, session.utmMedium, session.utmCampaign,
           place.country || null, place.city || null, session.consentAt, session.consentVersion]
        );
      }
      const values = [];
      const rows = events.map((e, i) => {
        values.push(session.id, e.at, e.kind, e.page, e.offering, JSON.stringify(e.detail));
        const p = i * 6;
        return `($${p + 1},$${p + 2},$${p + 3},$${p + 4},$${p + 5},$${p + 6}::jsonb)`;
      });
      await client.query(`INSERT INTO events (session_id, at, kind, page, offering_id, detail) VALUES ${rows.join(',')}`, values);
      await client.query('COMMIT');
      return events.length;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  // Daily totals for yesterday and today, then delete visits older than 90 days.
  async function housekeeping() {
    if (!ready) return;
    try {
      await pool.query(`SELECT roll_up_day(current_date - 1), roll_up_day(current_date)`);
      const { rows } = await pool.query('SELECT purge_old_sessions($1::interval) AS n', [`${KEEP_DAYS} days`]);
      if (rows[0].n) console.log(`[telemetry] deleted ${rows[0].n} visit(s) older than ${KEEP_DAYS} days`);
    } catch (err) {
      console.error('[telemetry] housekeeping failed:', err.message);
    }
  }
  housekeeping();
  setInterval(housekeeping, 6 * 3600_000).unref();

  return { enabled: ready, record, db: pool, keepDays: KEEP_DAYS };
}
