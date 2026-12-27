export type LegalSlug =
  | 'privacy'
  | 'terms'
  | 'guidelines'
  | 'cookies'
  | 'copyright'
  | 'contact';

export type LegalSection = {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
};

export type LegalDoc = {
  slug: LegalSlug;
  path: string;
  navLabel: string;
  eyebrow: string;
  title: string;
  summary: string;
  updated: string;
  sections: LegalSection[];
};

/**
 * Plain-language starter policies for VibeRooms. They describe how this
 * codebase actually behaves today; they are templates, not legal advice.
 * Update them before launch if you add accounts, analytics, payments, etc.
 */
export const LEGAL_DOCS: Record<LegalSlug, LegalDoc> = {
  privacy: {
    slug: 'privacy',
    path: '/privacy',
    navLabel: 'Privacy & Storage',
    eyebrow: 'Legal · Privacy',
    title: 'Privacy & Storage',
    summary:
      'VibeRooms is guest-first. You do not create an account, and what you keep here mostly stays in your own browser.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'What stays on your device',
        paragraphs: [
          'VibeRooms stores a random guest ID and the nickname you choose in your browser’s local storage so you can join rooms without signing up. Your favorites, recently played songs, and motion preferences are also kept locally.',
          'Clearing your browser’s site data removes these items. If you change devices or browsers, you start fresh as a new guest.',
        ],
      },
      {
        heading: 'What the room service sees',
        paragraphs: [
          'When you join a room, the server receives your guest ID, nickname, room activity, chat messages, reactions, votes, and the queue items you add. This is used to run the shared room in real time and is kept in memory while the service is running.',
          'Room names, public room listings, and messages you send are visible to other people in that room. Do not share sensitive personal information in chat or room names.',
        ],
      },
      {
        heading: 'VibeRooms Sync extension (optional)',
        paragraphs: [
          'VibeRooms Sync is optional and desktop-only.',
          'It stores your pairing token, recent emoji, panel size, and connection details in extension storage.',
          'When paired, it sends your token, chat messages, and playback state (play, pause, seek, position) to the VibeRooms server over a WebSocket.',
        ],
        bullets: [
          'Works automatically on netflix.com. Other sites and embedded iframe player origins run only after you click Enable on this site or Enable in the Embedded player card; disabling the parent site removes linked player access.',
          'Only finds the video player and shows the chat and sync overlay.',
          'Never reads passwords, saves account details, or tracks browsing history.',
          'Loads no remote code and sends data only to your VibeRooms server.',
        ],
      },
      {
        heading: 'Third-party media',
        paragraphs: [
          'Songs and videos play from their original sources such as YouTube, Audius, and Jamendo. Those services receive requests from your browser when media or artwork loads, and their own privacy policies apply.',
        ],
      },
      {
        heading: 'Your choices',
        paragraphs: [
          'You can leave a room at any time, clear your local data through your browser, and choose a nickname that does not identify you. If you need something removed from a running room, use the in-room report tools or contact the operator of this deployment.',
        ],
      },
    ],
  },
  terms: {
    slug: 'terms',
    path: '/terms',
    navLabel: 'Terms of Use',
    eyebrow: 'Legal · Terms',
    title: 'Terms of Use',
    summary:
      'The short version: be decent to other people, use the room for listening and watching together, and understand that this is a small shared service.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Using VibeRooms',
        paragraphs: [
          'VibeRooms lets you open shared rooms, queue music or videos from supported sources, chat, react, and vote on what plays next. You may use it only if you can follow these terms and the Community Guidelines.',
          'You are responsible for the nickname, links, messages, and room names you share. Do not use the service to break the law, infringe someone else’s rights, or interfere with other people’s use of the rooms.',
        ],
      },
      {
        heading: 'Rooms are run by people',
        paragraphs: [
          'Hosts and moderators can pause playback, remove queue items, kick or ban people, delete messages, and change room settings. Public rooms can be joined by anyone who finds them. Private rooms are hidden from the lobby but still require the link to be shared carefully.',
        ],
      },
      {
        heading: 'No guarantees',
        paragraphs: [
          'VibeRooms is provided as-is and may change, pause, or disappear. Playback depends on third-party media sources and your browser, so a song or video may fail to load or be removed at any time. Nothing here is a promise of uptime, data retention, or availability.',
        ],
      },
      {
        heading: 'Content and takedowns',
        paragraphs: [
          'VibeRooms does not host music or video files. Media stays on its original source. If you believe something shared in a room infringes your rights, see the Copyright page for how to contact the operator.',
        ],
      },
    ],
  },
  guidelines: {
    slug: 'guidelines',
    path: '/guidelines',
    navLabel: 'Community Guidelines',
    eyebrow: 'Legal · Community',
    title: 'Community Guidelines',
    summary:
      'Rooms feel better when everyone can relax. These are the basics we expect from every guest, host, and moderator.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Be a good guest',
        paragraphs: [
          'Treat people in the room the way you would treat them on a shared couch. Disagreement is fine; harassment is not.',
        ],
        bullets: [
          'No slurs, hate speech, threats, or targeted abuse.',
          'No sexual content involving minors, and no sharing private information about other people.',
          'No spam, room invasions, or links to malware or scams.',
          'Respect the room’s vibe: don’t flood the queue or chat to ruin it for everyone.',
        ],
      },
      {
        heading: 'For hosts and moderators',
        paragraphs: [
          'Use your tools to keep the room safe, not to silence people unfairly. Pause for everyone when someone needs help, remove content that breaks these guidelines, and report serious issues to the operator of this deployment.',
          'A ban or kick removes someone from a room; it is not a site-wide account ban because VibeRooms has no accounts.',
        ],
      },
      {
        heading: 'Reporting and enforcement',
        paragraphs: [
          'You can report a message from chat. Reports are reviewed by the room’s host or moderators. Enforcement can include deleting a message, removing a queue item, kicking or banning a guest, or closing a room.',
        ],
      },
    ],
  },
  cookies: {
    slug: 'cookies',
    path: '/cookies',
    navLabel: 'Cookies & Storage',
    eyebrow: 'Legal · Cookies',
    title: 'Cookies & Storage',
    summary:
      'VibeRooms does not use advertising cookies. It uses a small set of browser-storage entries to remember your preferences and keep your guest identity.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Keys we use',
        paragraphs: ['These entries are stored locally in your browser for this site:'],
        bullets: [
          'viberooms.guest — your random guest ID and chosen nickname.',
          'viberooms.library (and song keys inside it) — favorites and recently played picks.',
          'vr-theme — whether you chose day or night mode.',
          'vr-motion-frequency — how often you have used a flourish, so it can calm down.',
          'vr-socket / room session keys when needed to reconnect to a room.',
        ],
      },
      {
        heading: 'Third parties',
        paragraphs: [
          'Embedded YouTube players and Audius or Jamendo artwork load directly from those services and may set their own storage or receive standard request data such as your IP address. VibeRooms does not control those technologies.',
        ],
      },
      {
        heading: 'Clearing storage',
        paragraphs: [
          'You can clear these entries at any time in your browser’s site-data settings. Doing so resets your guest identity, favorites, and theme on this device.',
        ],
      },
    ],
  },
  copyright: {
    slug: 'copyright',
    path: '/copyright',
    navLabel: 'Copyright & Removal',
    eyebrow: 'Legal · Copyright',
    title: 'Copyright & Content Removal',
    summary:
      'VibeRooms is a shared player and queue, not a media host. Songs and videos stay on YouTube, Audius, Jamendo, and other original sources.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'How content works',
        paragraphs: [
          'Guests share links or search queries. The media plays from the original source; VibeRooms does not upload, store, or re-encode music or video files. If a source removes a piece of media, it stops working here too.',
        ],
      },
      {
        heading: 'Reporting infringement',
        paragraphs: [
          'If you are a rights holder and believe a room name, message, or shared link infringes your copyright, contact the operator of this deployment with the room link, what is claimed to be infringing, and enough detail to verify the claim. Before launch, add a monitored contact address to this page.',
        ],
      },
      {
        heading: 'What happens next',
        paragraphs: [
          'Valid reports can lead to the link being removed from a room, chat content being deleted, or a room being closed. Because VibeRooms has no user accounts, repeat-infringer handling is limited to room-level moderation unless the operator adds accounts later.',
        ],
      },
    ],
  },
  contact: {
    slug: 'contact',
    path: '/contact',
    navLabel: 'Contact',
    eyebrow: 'Legal · Contact',
    title: 'Contact',
    summary:
      'Questions, bug reports, safety concerns, or takedown notices can go to the person running this VibeRooms deployment.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Where to reach us',
        paragraphs: [
          'This is the starter contact page. Add the email address or support link for your deployment here, and route privacy, copyright, and safety requests to a mailbox you actually monitor.',
        ],
      },
      {
        heading: 'In-room tools first',
        paragraphs: [
          'For chat or behavior problems inside a room, use the report button on the message or ask the host or a moderator for help. Those tools act immediately in the room, while a contact request may take longer.',
        ],
      },
      {
        heading: 'What to include',
        paragraphs: [
          'Include the room link, your nickname in the room, rough timestamps, and a clear description of what happened. For copyright notices, identify the work, the link you believe infringes it, and your relationship to the rights holder.',
        ],
      },
    ],
  },
};

export const LEGAL_ORDER: LegalSlug[] = [
  'privacy',
  'terms',
  'guidelines',
  'cookies',
  'copyright',
  'contact',
];

export const LEGAL_LINKS = LEGAL_ORDER.map((slug) => LEGAL_DOCS[slug]);
