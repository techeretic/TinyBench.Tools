/** Parts every page shares: header, side panel, search, footer, dialogs and the upload counter. */
export default {
  skip: 'Skip to content',
  home: 'Home',
  homeLabel: 'TinyBench.Tools home',
  main: 'Main',
  site: 'Site',
  tools: 'Tools',
  categories: 'Categories',
  breadcrumb: 'Breadcrumb',
  allTools: 'All tools',
  flows: 'Flows',
  settings: 'Settings',
  privacy: 'Privacy',
  about: 'About',
  credits: 'Credits',
  selfHost: 'Self-host',
  sourceCode: 'Source code',
  requestTool: 'Request a tool',
  requestNote: 'Opens GitHub, where you need a free account. Nothing is sent from this site.',
  whatsNew: 'What\'s new',
  feed: 'Feed',
  games: 'Games on prathamesh.tools',
  madeBy: 'Made by Prathamesh Shetye',
  footer: '{n} tools that run in your browser. Your files stay on your device unless you choose to send them. Nothing to install, and most tools work offline.',

  language: 'Language',
  /** Read out before the name of the current language. */
  languageIs: 'Language:',
  /** Shown to someone whose browser prefers this language. {language} is its own name. */
  offer: 'This page is also available in {language}.',
  offerOpen: 'Read it in {language}',
  offerClose: 'Not now',

  // Shown on translated pages that no person has reviewed yet.
  byAi: 'This page was translated by AI, and no person has checked it yet.',
  reportMistake: 'Report a mistake',
  fixMistake: 'Fix it yourself',

  favorites: 'Favorites',
  favorite: 'Favorite',
  favorited: 'Favorited',
  favoriteNote: '(favorite)',
  recent: 'Recent',
  isNew: 'New',
  hideTools: 'Hide tools',
  browseTools: 'Browse tools',
  browseToolsIn: 'Browse tools · {category}',
  sideFoot: 'On your device · No accounts · Works offline',

  findTool: 'Find a tool',
  searchTools: 'Search tools',
  find: 'Find',
  searchHint: 'What do you need to do?',
  /** Never shown. Words people type that say nothing about the tool ("make my file ..."), with spaces between them. */
  searchSkip: 'a an the my me i to from of in into on with for and or how do can want need make get turn change convert file files two some several online free tool app please',
  /** Never shown. Groups of everyday words that mean the same when someone looks for a tool: spaces between the words, a comma between the groups. */
  searchSame: 'small smaller shrink reduce compress size lighter, combine join merge stitch together, photo picture image pic pics img, jpg jpeg, movie clip video, sound song music audio, bg background, delete erase remove, resize scale dimensions bigger larger enlarge, cut trim crop, location gps, edit adjust, sign signature, split separate divide, text words, hide censor redact, speech voice, read extract copy, document documents pdf',
  noMatch: 'No tool matches “{q}”.',
  /** After the name of a tool that isn't translated yet. */
  inEnglish: '(in English)',
  keyMove: '↑↓ move',
  keyOpen: '↵ open',
  keyClose: 'esc close',
  keySearch: '/ or ⌘K opens this',

  star: 'Star',
  starTitle: 'Star TinyBench on GitHub',
  starCount: 'stars:',
  starRest: 'TinyBench on GitHub, opens in a new tab',

  dark: 'Dark',
  light: 'Light',
  toDark: 'Switch to dark mode',
  toLight: 'Switch to light mode',

  androidApp: 'Android app',
  /** After "Android app": the iPhone and iPad app isn't out yet. Keep it very short. */
  iosSoon: 'iOS soon',
  appsTitle: 'TinyBench for Android is in beta, and the iPhone and iPad app is coming soon. How to join',

  install: 'Install',
  installTitle: 'Install TinyBench',
  installText: 'Keep it on your home screen or dock. It opens like an app, and {ready} of {total} tools work with no connection. AI tools work offline after a one-time download.',
  close: 'Close',

  uploadedFromPage: 'Uploaded from this page',
  zeroBytes: '0 bytes',
  online: 'Online',
  meterText: 'Your files and text stay in your browser. This counts what the page sends while you use it. <b>Try it with Wi-Fi off:</b> the tool keeps working.',
  /** Instead of meterText on a tool that talks to a server you choose. */
  meterOnline: 'This tool sends what you enter to the server you choose, and nothing to TinyBench. This counts what the page sends while you use it.',
  /** Instead of meterText on a tool that can use your own AI provider. */
  meterProvider: 'With AI on this device, your files and text stay in your browser. If you choose your own AI provider, the text it needs goes straight to that provider. This counts what the page sends while you use it.',
  meterNot: 'Not counted: the anonymous visit count described on the <privacy>Privacy</privacy> page.',
  loadingTool: 'Loading tool…',

  markDownload: 'Needs a one-time download to work offline',
  markOnline: 'Needs a connection',

  toolCount: { one: '{n} tool', other: '{n} tools' },
  categoryCount: '{category} · {n} tools',
  blockMore: '{names} and {n} more',
  flowsBlock: 'Chain tools and run them on many files at once, on your device.',
  soon: 'soon',

  backupWrong: 'This file is not a TinyBench.Tools backup.',
  backupFull: 'This browser is out of storage space.',
} as const;
