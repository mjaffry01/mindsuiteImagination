import { useEffect, useRef, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import { closeCookieSettings, setConsent, useConsent } from '../lib/consent.js';
import { statisticsAvailable } from '../lib/telemetry.js';
import { useT } from '../i18n/index.jsx';

/**
 * The visitor's two optional choices: whether the browser may remember display preferences,
 * and (where the site has a statistics server) whether anonymous usage statistics may be
 * collected. Both are off until the visitor turns them on. The site sets no cookies.
 * "Cookie settings" in the footer reopens it; visitors who answered before statistics existed
 * are asked once more.
 */
export default function CookieBanner() {
  const t = useT();
  const { choice, settingsOpen } = useConsent();
  const ref = useRef(null);
  const unanswered = statisticsAvailable && choice && typeof choice.statistics !== 'boolean';
  const show = !choice || settingsOpen || unanswered;
  const [preferences, setPreferences] = useState(Boolean(choice?.preferences));
  const [statistics, setStatistics] = useState(Boolean(choice?.statistics));

  // Reopened from the footer: start from the saved answers, and move focus here for keyboard users.
  useEffect(() => {
    if (!settingsOpen) return;
    setPreferences(Boolean(choice?.preferences));
    setStatistics(Boolean(choice?.statistics));
    ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen]);

  if (!show) return null;
  const current = choice && typeof choice.statistics === 'boolean' && statisticsAvailable
    ? [
        choice.preferences ? t('display choices are remembered') : t('display choices are not remembered'),
        choice.statistics ? t('anonymous statistics are on') : t('anonymous statistics are off'),
      ].join('; ')
    : choice
      ? choice.preferences
        ? t('display choices are remembered')
        : t('only essentials are saved')
      : '';

  return (
    <section ref={ref} className="cookie-banner" aria-labelledby="cookie-title" tabIndex={-1}>
      <Cookie className="cookie-icon" aria-hidden="true" />
      <div className="cookie-text">
        <h2 id="cookie-title">{t('Cookies and your privacy')}</h2>
        <p>
          {statisticsAvailable
            ? t('This site sets no cookies and shows no ads. With your permission, your browser can remember display choices for your next visit, and the site can count anonymously how it is used, so we can improve it. Both are off until you turn them on.')
            : t('This site uses no cookies, analytics or trackers. With your permission, your browser can remember display choices, such as the hexagon order and smooth scrolling, for your next visit.')}{' '}
          <a href="#/privacy">{t('Privacy and Cookies')}</a>
        </p>
        {statisticsAvailable && (
          <div className="cookie-options">
            <label>
              <input type="checkbox" checked={preferences} onChange={(e) => setPreferences(e.target.checked)} />
              <span>
                <strong>{t('Remember display choices')}</strong>
                {t('Hexagon order, smooth scrolling and similar settings, kept in this browser.')}
              </span>
            </label>
            <label>
              <input type="checkbox" checked={statistics} onChange={(e) => setStatistics(e.target.checked)} />
              <span>
                <strong>{t('Anonymous usage statistics')}</strong>
                {t('Which pages and offerings are opened, searches and similar steps, with your country and city. No names, emails or IP addresses are kept, and visits are deleted after 90 days.')}
              </span>
            </label>
          </div>
        )}
        {current && (
          <p className="cookie-current">{t('Right now: {state}.', { state: current })}</p>
        )}
      </div>
      <div className="cookie-actions">
        <button type="button" className="cookie-allow" onClick={() => setConsent(true, statisticsAvailable)}>
          {statisticsAvailable ? t('Allow all') : t('Allow')}
        </button>
        <button type="button" className="cookie-essential" onClick={() => setConsent(false, false)}>
          {t('Essential only')}
        </button>
        {statisticsAvailable && (
          <button type="button" className="cookie-essential" onClick={() => setConsent(preferences, statistics)}>
            {t('Save my choices')}
          </button>
        )}
      </div>
      {choice && !unanswered && (
        <button type="button" className="cookie-close" aria-label={t('Close')} onClick={closeCookieSettings}>
          <X aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
