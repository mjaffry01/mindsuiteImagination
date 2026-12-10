-- MindSuite website telemetry: anonymous sessions and what happened in them.
-- PostgreSQL 14+ (works on Neon, Supabase and Render Postgres).
--
-- Rules this schema is built around:
--   * Only visitors who said yes in the cookie banner are recorded.
--   * No names, emails, phone numbers, IP addresses or guide question text are ever stored.
--   * A session id is random, made in the browser tab, and forgotten when the tab closes,
--     so two visits by the same person cannot be linked.
--   * Sessions and their events are deleted after 90 days (purge_old_sessions below);
--     daily totals in daily_counts contain nothing about any single visit and can be kept.

BEGIN;

-- ---------------------------------------------------------------- sessions
-- One row per visit.
CREATE TABLE IF NOT EXISTS sessions (
  id               uuid        PRIMARY KEY,                 -- random, from the browser tab
  started_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  duration_sec     integer GENERATED ALWAYS AS
                     (GREATEST(0, EXTRACT(EPOCH FROM (last_seen_at - started_at)))::integer) STORED,

  -- Device, from the browser (names only: no versions, no fingerprinting)
  device           text CHECK (device IN ('phone', 'tablet', 'desktop')),
  browser          text,                                     -- Chrome, Safari, Edge, Firefox, Other
  os               text,                                     -- Android, iOS, Windows, macOS, Linux, Other
  screen           text CHECK (screen ~ '^[0-9]{2,5}x[0-9]{2,5}$'),   -- e.g. 390x844
  language         text CHECK (language IN ('en', 'fr', 'ar')),

  -- How the visit started
  landing_page     text,                                     -- e.g. /erp-business
  came_from        text,                                     -- referring site only, e.g. linkedin.com, or 'direct'
  utm_source       text,
  utm_medium       text,
  utm_campaign     text,

  -- Looked up from the IP address when the visit arrives; the IP itself is discarded
  country          char(2),                                  -- ISO code, e.g. SA, IN, AE
  city             text,
  company          text,                                     -- empty for home and mobile networks

  -- Consent and outcome
  consent_at       timestamptz NOT NULL,                     -- when the visitor agreed in the banner
  consent_version  text        NOT NULL,                     -- which banner/privacy wording they agreed to
  reached_enquiry  boolean     NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS sessions_started_at_idx ON sessions (started_at);
CREATE INDEX IF NOT EXISTS sessions_country_idx    ON sessions (country);
CREATE INDEX IF NOT EXISTS sessions_company_idx    ON sessions (company) WHERE company IS NOT NULL;

-- ---------------------------------------------------------------- events
-- One row per thing the visitor did.
CREATE TABLE IF NOT EXISTS events (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id  uuid        NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  at          timestamptz NOT NULL DEFAULT now(),
  kind        text        NOT NULL CHECK (kind IN (
                -- website
                'page_view', 'opened_family', 'opened_offering', 'searched',
                'added_to_list', 'removed_from_list', 'shared', 'downloaded',
                'changed_language', 'took_tour', 'opened_enquiry', 'sent_enquiry',
                'clicked_contact', 'error',
                -- AI guide
                'guide_opened', 'guide_asked', 'guide_suggested', 'guide_clicked',
                'guide_voice', 'guide_details_given', 'guide_emailed_offerings'
              )),
  page        text,                                          -- page the visitor was on
  offering_id text CHECK (offering_id ~ '^offering-[0-9]+$'), -- set when the step is about one offering
  detail      jsonb       NOT NULL DEFAULT '{}'::jsonb,       -- extra facts for this kind (see below)

  -- Never personal data in detail: no emails, phones, names or free text from the guide.
  CONSTRAINT detail_is_object CHECK (jsonb_typeof(detail) = 'object'),
  CONSTRAINT detail_small     CHECK (pg_column_size(detail) <= 2048)
);

-- What goes in detail, by kind:
--   opened_family            {"family": "family-5"}
--   searched                 {"words": "netsuite migration", "results": 6}
--   shared                   {"channel": "whatsapp" | "linkedin" | "telegram" | "copy_link"}
--   downloaded               {"format": "pdf" | "docx"}
--   changed_language         {"from": "en", "to": "ar"}
--   took_tour                {"step": 4, "of": 7}
--   opened_enquiry           {"offerings": 2}
--   sent_enquiry             {"reference": "MS-261210-ABCD", "offerings": 2}
--   clicked_contact          {"via": "phone" | "email" | "whatsapp"}
--   error                    {"where": "guide" | "catalogue" | "enquiry", "code": "HTTP 502"}
--   guide_asked              {"topic": "NetSuite migration", "mode": "ai" | "catalogue", "documents": 2}
--   guide_suggested          {"offerings": ["offering-167", "offering-199"]}
--   guide_clicked            (uses offering_id)
--   guide_voice              {"used": true}
--   guide_details_given      {"given": true}
--   guide_emailed_offerings  {"offerings": ["offering-167"]}

-- Each new step moves its session's last_seen_at on, and a sent enquiry marks the session.
CREATE OR REPLACE FUNCTION touch_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sessions
     SET last_seen_at    = GREATEST(last_seen_at, NEW.at),
         reached_enquiry = reached_enquiry OR NEW.kind = 'sent_enquiry'
   WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS events_touch_session ON events;
CREATE TRIGGER events_touch_session AFTER INSERT ON events
  FOR EACH ROW EXECUTE FUNCTION touch_session();

CREATE INDEX IF NOT EXISTS events_session_idx  ON events (session_id, at);
CREATE INDEX IF NOT EXISTS events_kind_at_idx  ON events (kind, at);
CREATE INDEX IF NOT EXISTS events_offering_idx ON events (offering_id) WHERE offering_id IS NOT NULL;

-- ---------------------------------------------------------------- daily totals
-- Kept after sessions are deleted: counts only, nothing about any single visit.
CREATE TABLE IF NOT EXISTS daily_counts (
  day         date    NOT NULL,
  kind        text    NOT NULL,
  offering_id text    NOT NULL DEFAULT '',                   -- '' when the count isn't about one offering
  country     text    NOT NULL DEFAULT '',
  count       integer NOT NULL,
  PRIMARY KEY (day, kind, offering_id, country)
);

-- Rolls one day's events into daily_counts (safe to run again for the same day).
CREATE OR REPLACE FUNCTION roll_up_day(d date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO daily_counts (day, kind, offering_id, country, count)
  SELECT d, e.kind, COALESCE(e.offering_id, ''), COALESCE(s.country, ''), count(*)
  FROM events e JOIN sessions s ON s.id = e.session_id
  WHERE e.at >= d AND e.at < d + 1
  GROUP BY e.kind, COALESCE(e.offering_id, ''), COALESCE(s.country, '')
  ON CONFLICT (day, kind, offering_id, country) DO UPDATE SET count = EXCLUDED.count;
$$;

-- ---------------------------------------------------------------- retention
-- Deletes sessions (and, through the cascade, their events) older than the given age.
-- Run daily, after roll_up_day for the days about to be deleted.
CREATE OR REPLACE FUNCTION purge_old_sessions(keep interval DEFAULT interval '90 days')
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE removed integer;
BEGIN
  DELETE FROM sessions WHERE last_seen_at < now() - keep;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

-- ---------------------------------------------------------------- views for the stats page
-- One line per session, newest first.
CREATE OR REPLACE VIEW session_summary AS
SELECT s.id, s.started_at, s.duration_sec, s.device, s.language, s.country, s.city, s.company,
       s.came_from, s.landing_page, s.reached_enquiry,
       count(e.id)                                                AS steps,
       count(e.id) FILTER (WHERE e.kind = 'opened_offering')      AS offerings_opened,
       count(e.id) FILTER (WHERE e.kind = 'guide_asked')          AS guide_questions
FROM sessions s LEFT JOIN events e ON e.session_id = s.id
GROUP BY s.id
ORDER BY s.started_at DESC;

-- Most-opened offerings in the last 30 days.
CREATE OR REPLACE VIEW top_offerings_30d AS
SELECT offering_id, count(*) AS opens, count(DISTINCT session_id) AS sessions
FROM events
WHERE kind = 'opened_offering' AND at > now() - interval '30 days'
GROUP BY offering_id
ORDER BY opens DESC;

-- The path to an enquiry, last 30 days: how many sessions got to each step.
CREATE OR REPLACE VIEW enquiry_funnel_30d AS
SELECT
  count(DISTINCT session_id)                                               AS sessions,
  count(DISTINCT session_id) FILTER (WHERE kind = 'opened_offering')       AS opened_an_offering,
  count(DISTINCT session_id) FILTER (WHERE kind = 'added_to_list')         AS added_to_list,
  count(DISTINCT session_id) FILTER (WHERE kind = 'opened_enquiry')        AS opened_enquiry,
  count(DISTINCT session_id) FILTER (WHERE kind = 'sent_enquiry')          AS sent_enquiry
FROM events
WHERE at > now() - interval '30 days';

COMMIT;
