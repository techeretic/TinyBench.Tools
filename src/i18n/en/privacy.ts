/** Translate with extra care, and never make a promise stronger than the English (docs/i18n.md). */
export default {
  title: 'Privacy · TinyBench.Tools',
  description: 'How TinyBench.Tools handles your data: it doesn\'t. Every tool runs locally in your browser.',
  heading: 'Privacy',
  /** Shown on translated pages only. */
  englishCounts: 'This is a translation. If it differs from the <english>English version</english>, the English version counts.',
  lead: '<b>Your files and text stay on your device.</b> Every tool runs in your browser with JavaScript and the browser\'s own features. The only exceptions are the few tools listed below, which send what you enter to a server you choose. There is no account.',
  proof: 'You don\'t have to take our word for it: every tool page shows a live count of the bytes it sends, which stays at 0 unless you use one of the {n} tools below that talk to a server you choose. Turn Wi-Fi off and most tools keep working.',

  network: 'Tools that use the network',
  networkLead: 'Almost every tool works fully on your device. These are the exceptions:',
  networkTools: '{tools} send requests to the address you type in, because that\'s what they\'re for. Requests go straight from your browser to that address. Point them at a server on your own machine and they stay on it, unless that server passes them on.',
  providerTools: '{tools} run AI on your device. If you choose your own AI provider instead, they send it the text you work on, or your question and the matching passages from your documents, with the file names and page or line numbers they come from. That goes straight from your browser to the provider.',
  /** A warning: never make it sound safer than the English. */
  providerReads: 'If you use your own AI provider, in these tools or in {chat}, that provider can read everything you send it, and may keep it or use it to train AI. Check its privacy terms first. TinyBench never receives any of it.',
  modelsSite: 'AI tools download a model the first time you choose one. Small models come from this site itself. Large ones come from TinyBench\'s own copies on a public model-hosting site, and from the original publisher\'s copy only if that download fails. It\'s a download to your device, not an upload, and after that the model runs on your device, even offline. <credits>Credits</credits> names every model and where it comes from.',
  modelsServer: 'AI tools download a model the first time you choose one. Small models come from this server itself. Large ones come from TinyBench\'s own copies on a public model-hosting site, and from the original publisher\'s copy only if that download fails. It\'s a download to your device, not an upload, and after that the model runs on your device, even offline. <credits>Credits</credits> names every model and where it comes from.',
  modelsHub: 'AI tools download a model the first time you choose one. This server doesn\'t include the models, so they come from TinyBench\'s own copies on a public model-hosting site, and from the original publisher\'s copy only if that download fails. It\'s a download to your device, not an upload, and after that the model runs on your device, even offline. <credits>Credits</credits> names every model and where it comes from.',
  counter: 'The counter on each tool counts the content of the requests the page sends and, for other sites, the part of the address after the question mark. It doesn\'t count technical details the browser adds. Downloads of the site\'s own files and of models aren\'t counted either, because nothing of yours goes out with them.',
  visits: 'The visit counter described under <analytics>Analytics</analytics> isn\'t in the tool counter either. The self-hosted version has no visit counter at all.',
  visitsSelfHosted: 'This self-hosted copy has no visit counter at all.',

  hosting: 'Hosting',
  hostingText: 'No cookies, no ads. The site is static files on GitHub Pages; GitHub may log standard request data such as IP addresses for security, as its privacy statement describes.',
  hostingSelfHosted: 'No cookies, no ads. This copy of TinyBench is self-hosted: whoever runs it serves the static files from their own server.',
  analytics: 'Analytics',
  analyticsText: 'To see which tools are used, the site uses <cloudflare>Cloudflare Web Analytics</cloudflare>. It counts page visits and records things like the page address, the referring site, browser type and country. It sets no cookies, doesn\'t use local storage, and doesn\'t build a profile of you. It never sees anything you type, paste or open in a tool: that stays on your device. Content blockers that block analytics won\'t affect how the tools work.',
  analyticsSelfHosted: 'None. The self-hosted build has no visit counter and makes no requests to other sites on its own.',

  kept: 'What\'s kept in this browser',
  keptChoices: 'Your light or dark choice, favorites and recently used tools.',
  /** Instead of keptChoices when the site has more than one language. */
  keptChoicesLanguage: 'Your language, your light or dark choice, favorites and recently used tools.',
  keptWork: 'A few tools keep your work so it\'s there next time, for example a Markdown draft, invoice details or API requests.',
  keptFile: 'Copies of files you drop on the home page or send from one tool to another, for 10 minutes, so they open in the tool you pick. After that they\'re deleted: right away if the home page is open, or the next time you open a page on this site.',
  keptModels: 'AI models you choose to download for the AI tools, so they run on your device and work offline.',
  keptSite: 'The site itself, cached so it works offline.',
  manage: 'None of it is synced or sent anywhere. See and manage it in <settings>Settings</settings>, or erase it all here:',
  erase: 'Erase local data',
  erased: 'Erased.',
} as const;
