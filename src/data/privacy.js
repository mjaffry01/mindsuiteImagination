/**
 * Privacy and Cookies notice, in English. The page (components/Privacy.jsx) translates each
 * string with t(); the build (seo/pages.mjs) writes the same text into /privacy for readers
 * without JavaScript, so the two never differ.
 *
 * Two facts depend on how the site is deployed, so they are passed in:
 *   server — a form server sends enquiries (VITE_ENQUIRY_URL set); otherwise the visitor's
 *            own email app sends them
 *   remoteGuide — the guide sends messages to the server (VITE_ASSISTANT_URL set)
 *   statistics — the site can send anonymous usage statistics to the server, with consent
 *                (VITE_EVENTS_URL or VITE_ASSISTANT_URL set; see src/lib/telemetry.js)
 *
 * Every statement here must stay true for the live site. Change it when the site changes.
 */
export const PRIVACY_VERSION = '1.4';
export const PRIVACY_EFFECTIVE = '2026-12-10';
export const PRIVACY_EMAIL = 'privacy@mindsuite.in';
export const GRIEVANCE_OFFICER = 'Data Protection and Grievance Officer';

/** Browser storage the site uses, for the table in "Cookies and browser storage". */
export const STORAGE_ROWS = [
  { name: 'Your shortlist', use: 'The offerings you add to your enquiry, so they are still there when you come back.', kind: 'Essential' },
  { name: 'Language', use: 'The language you choose for the site.', kind: 'Essential' },
  {
    name: 'Guide visit',
    use: 'For this visit only (cleared when you close the tab): that the guide has said hello, and the name, email and phone you gave it, so it doesn’t ask again.',
    kind: 'Essential',
  },
  { name: 'Your privacy choice', use: 'Whether you allowed display choices to be remembered, so we don’t ask again.', kind: 'Essential', statistics: false },
  {
    name: 'Your privacy choices',
    use: 'Whether you allowed display choices to be remembered and anonymous usage statistics, so we don’t ask again.',
    kind: 'Essential',
    statistics: true,
  },
  {
    name: 'Display choices',
    use: 'Hexagon order, smooth scrolling on or off, a collapsed service map and where you moved the guide.',
    kind: 'Only with your permission',
  },
  {
    name: 'Statistics visit',
    use: 'Only if you allow anonymous statistics, and for this visit only (cleared when you close the tab): a random visit number and a description of your device and of the website you came from.',
    kind: 'Only with your permission',
    statistics: true,
  },
];

/** The storage rows that apply to this deployment (rows marked statistics: true/false depend on it). */
export const storageRows = ({ statistics = false } = {}) =>
  STORAGE_ROWS.filter((row) => row.statistics === undefined || row.statistics === statistics);

/**
 * Sections of the notice. Each has an id, a title and blocks:
 *   'text'  — a paragraph            { p }
 *   'list'  — a bulleted list        { items }
 *   'storage' / 'controls' / 'contact' — drawn by the page from the data above
 */
export function privacySections({ server = false, remoteGuide = false, statistics = false } = {}) {
  return [
    {
      id: 'who',
      title: 'Who we are',
      blocks: [
        { p: 'MindSuite Informatics Private Limited (“MindSuite”, “we”) runs this website. We are based in Hyderabad, Telangana, India.' },
        {
          p: 'For the personal data you give us here, we are the data fiduciary under India’s Digital Personal Data Protection Act 2023 and the data controller under Saudi Arabia’s Personal Data Protection Law.',
        },
      ],
    },
    {
      id: 'collect',
      title: 'What we collect',
      blocks: [
        { p: 'We only collect what you choose to send us:' },
        {
          items: [
            'Proposal requests: your name, work email, company, phone number (optional), how you would like us to contact you, your timeline, your message and the offerings you picked.',
            'Messages you send us yourself by email, phone, WhatsApp or Telegram.',
            remoteGuide && 'The MindSuite Guide: what you type or say to it and, if you choose to share them, your name, email and phone number (see “The MindSuite Guide” below).',
          ].filter(Boolean),
        },
        statistics
          ? { p: 'If you agree in the cookie banner, we also count anonymously how the site is used (see “Anonymous usage statistics” below). We do not use advertising or tracking tools, and we do not build profiles of people.' }
          : { p: 'We do not use analytics, advertising or tracking tools, and we do not build profiles of visitors.' },
      ],
    },
    {
      id: 'why',
      title: 'Why we use it, and on what basis',
      blocks: [
        {
          items: [
            'To reply to your request and prepare a proposal. Basis: your consent, which you give with the tick box on the form.',
            remoteGuide && 'To follow up on a conversation with the MindSuite Guide, and to email you the offering details you ask it for. Basis: your consent, which you give by sharing your details with the guide; you can continue without sharing.',
            statistics && 'To see which pages and offerings are useful and improve the site, with anonymous usage statistics. Basis: your consent in the cookie banner, which you can withdraw at any time.',
            server && 'To protect the form from abuse, for example by limiting how often one connection can send it. Basis: keeping the service safe and working.',
            'To meet legal obligations, such as keeping records once you become a client.',
          ].filter(Boolean),
        },
        { p: 'We don’t use your details for marketing unless you ask us to, and we never sell them.' },
      ],
    },
    {
      id: 'how',
      title: 'How your request reaches us',
      blocks: [
        server
          ? {
              p: 'When you send the form, our website server emails your request to our team through our Microsoft 365 business email, and sends you a copy as confirmation. To stop repeated sending, the server holds your connection’s IP address in memory for up to 15 minutes. Its log notes the request reference and your email address.',
            }
          : {
              p: 'When you send the form, it opens your own email app with your request filled in, addressed to MindSuite. Nothing is sent until you press send there.',
            },
        {
          p: 'Requests are kept in our Microsoft 365 business mailbox, which Microsoft may store in data centres outside India and Saudi Arabia. Only the staff who handle enquiries can read them.',
        },
      ],
    },
    {
      id: 'guide',
      title: 'The MindSuite Guide',
      blocks: [
        remoteGuide
          ? {
              p: 'What you type to the guide is sent to our server to suggest matching offerings. When AI suggestions are switched on, the conversation is passed to Anthropic’s Claude service, which processes it on our behalf.',
            }
          : {
              p: 'The guide that helps you choose offerings works entirely in your browser. What you type to it is not sent to us or anyone else, and it is cleared when you leave or reload the page.',
            },
        ...(remoteGuide ? [{ p: 'When the guide opens, it asks for your name, email and phone number so our team can follow up. If you share them, the conversation and your details are emailed to our team when you finish: when you end a voice conversation, close the guide, start a new conversation or leave the page. We treat that email like an enquiry. If you continue without sharing, we don’t keep the conversation.' }] : []),
        ...(remoteGuide ? [{ p: 'If you ask the guide to send you the details of offerings, we email them to the address you gave it. That email contains only catalogue information, and we don’t add you to any mailing list.' }] : []),
        ...(remoteGuide ? [{ p: 'The name, email and phone you give when the guide asks for them are not passed to Anthropic. To stop the guide being used to send unwanted email, our server holds your connection’s IP address and your email address in memory for up to 24 hours to limit how many of these emails are sent, and its log notes which offerings were sent to which address.' }] : []),
        {
          p: 'You can also talk to the guide. Your browser turns your voice into text using its maker’s speech service (Google in Chrome, Microsoft in Edge, Apple in Safari), under that company’s privacy policy. The microphone is used only during a voice conversation, which you start and end with the microphone button (or by saying “stop”); it also switches off by itself after about half a minute of silence, and it is off while the guide is speaking. Replies are read aloud by your own device; that sound is not sent anywhere.',
        },
      ],
    },
    ...(statistics
      ? [
          {
            id: 'statistics',
            title: 'Anonymous usage statistics',
            blocks: [
              {
                p: 'Only if you turn on “Anonymous usage statistics” in the cookie banner, the site sends our server the steps of your visit: the pages and offering details you open, your searches, the offerings you add to your list, share or download, the language you choose, whether you use the guide and which of its suggestions you open (never what you type or say to it), and whether you send an enquiry (its reference only, never your details).',
              },
              {
                p: 'Each visit is described by device type, browser and operating system names, screen size, language, the website you came from and any campaign tags in the link. Our server looks up your country and city from your connection’s IP address in an offline database (IP Geolocation by DB-IP), then discards the IP address: it is never stored.',
              },
              {
                p: 'Each visit gets a random number that is kept only in that browser tab and forgotten when you close it, so separate visits cannot be linked to each other or to you. The steps are stored in a database run by Render, our hosting provider, and deleted after 90 days. Daily totals with no visit details may be kept longer.',
              },
              { p: 'You can turn statistics off at any time with “Cookie settings” at the bottom of every page. Nothing more is sent after that.' },
            ],
          },
        ]
      : []),
    {
      id: 'others',
      title: 'Who else is involved',
      blocks: [
        {
          items: [
            'Our hosting and network providers, such as GitHub and Cloudflare, carry the traffic to this site and keep standard technical logs, such as IP addresses, under their own privacy policies.',
            'Microsoft 365 carries and stores our business email.',
            remoteGuide && 'Anthropic provides the AI behind the guide.',
            statistics && 'Render hosts our website server and the database for anonymous usage statistics.',
            'If you speak to the guide, your browser’s speech service (Google, Microsoft or Apple) turns your voice into text.',
            'Share buttons and links to LinkedIn, WhatsApp, Telegram and Google Maps take you to those services, and their privacy policies then apply. We don’t load their scripts or trackers on this site.',
            'Team photos load from our main website, www.mindsuite.in.',
            'We share personal data with authorities only when the law requires it.',
          ].filter(Boolean),
        },
      ],
    },
    {
      id: 'transfers',
      title: 'Transfers outside India and Saudi Arabia',
      blocks: [
        {
          p: 'Because the providers above run their services internationally, your data may be processed outside the country you are in. We use providers that commit to protecting it, and we follow the transfer rules of India’s DPDP Act and Saudi Arabia’s PDPL.',
        },
      ],
    },
    {
      id: 'cookies',
      title: 'Cookies and browser storage',
      blocks: [
        statistics
          ? { p: 'This site sets no cookies and no advertising trackers. Anonymous usage statistics are collected only if you turn them on (see “Anonymous usage statistics” above).' }
          : { p: 'This site sets no cookies and uses no analytics or advertising trackers.' },
        { p: 'It saves a few small settings in your browser’s own storage. They stay on your device; the browser storage itself is never sent to us.' },
        { storage: true },
        { p: 'You can change your choice at any time with “Cookie settings” at the bottom of every page, or clear everything this site has saved in your browser.' },
        { controls: true },
      ],
    },
    {
      id: 'retention',
      title: 'How long we keep it',
      blocks: [
        {
          items: [
            'Enquiries that don’t lead to work: up to 24 months, then deleted.',
            remoteGuide && 'Guide conversations you shared your details with: the same as enquiries.',
            'Client contracts and records: for the length of the contract and 7 years after, as the law requires.',
            server && 'Website server logs: up to 180 days.',
            statistics && 'Anonymous usage statistics: visits and their steps up to 90 days; daily totals with no visit details, longer.',
            'Settings in your browser: until you clear them.',
          ].filter(Boolean),
        },
      ],
    },
    {
      id: 'rights',
      title: 'Your rights',
      blocks: [
        { p: 'You can ask us to:' },
        {
          items: [
            'tell you what personal data we hold about you and how we use it',
            'correct, complete or update it',
            'delete it when we no longer need it',
            'stop using it, by withdrawing your consent, which is as easy as giving it',
            'let someone you name act for you if you die or can no longer act yourself',
          ],
        },
        {
          p: 'Write to privacy@mindsuite.in. We reply within 30 days. If you are not satisfied with our answer, you can complain to the Data Protection Board of India or, in Saudi Arabia, to the Saudi Data and AI Authority (SDAIA).',
        },
      ],
    },
    {
      id: 'security',
      title: 'Keeping it safe',
      blocks: [
        {
          p: server
            ? 'The site is served only over encrypted HTTPS connections, blocks scripts from other websites and limits how often the form can be sent. Only the staff who handle enquiries can read them. If a breach affects your data, we will tell you and the authorities, as the law requires.'
            : 'The site is served only over encrypted HTTPS connections and blocks scripts from other websites. Only the staff who handle enquiries can read them. If a breach affects your data, we will tell you and the authorities, as the law requires.',
        },
      ],
    },
    {
      id: 'children',
      title: 'Children',
      blocks: [{ p: 'This site is for businesses and is not meant for anyone under 18. We don’t knowingly collect children’s data.' }],
    },
    {
      id: 'contact',
      title: 'Contact and grievance officer',
      blocks: [
        { contact: true },
        {
          p: 'This notice is available on this site in English, Arabic and French. To read it in Hindi, Telugu, Urdu or another language listed in India’s Constitution, write to us.',
        },
      ],
    },
    {
      id: 'changes',
      title: 'Changes to this notice',
      blocks: [
        {
          p: 'If we change this notice, we will publish the new version here with a new date. If a change affects how we use data you have already given us, we will ask for your consent again.',
        },
      ],
    },
  ];
}
