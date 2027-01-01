/** Every fact here matches the README's Self-host section; change both together. */
export default {
  title: 'Self-host TinyBench · TinyBench.Tools',
  description: 'Run all {n} TinyBench tools on your own server: a small container image for amd64 and arm64, with no visit counter and no requests to other sites on its own.',
  heading: 'Self-host TinyBench',
  lead: 'Run the whole site on your own machine. The container image is about a 57 MB download, works on amd64 and arm64, has no visit counter, and makes no requests to other sites on its own.',

  start: 'Start it',
  startText: 'Then open <code>http://localhost:8080</code>. Or use <compose>the compose file</compose> from the repo:',

  copy: 'Copy',
  copied: 'Copied',
  /** Right under the first command. */
  httpsNote: 'Opening it from another device? The AI tools and some others then need HTTPS: <https>see below</https>.',

  apps: 'On TrueNAS or Unraid',
  appsTruenas: '<b>TrueNAS:</b> TinyBench.Tools is in the community app catalog. Go to <b>Apps</b>, then <b>Discover Apps</b>, search for <b>TinyBench</b> and press <b>Install</b>. If it isn\'t listed yet, press <b>Refresh Catalog</b> first. The app uses the default image, without the AI models. <truenas>See the app</truenas>.',
  appsUnraid: '<b>Unraid:</b> search for <b>TinyBench</b> in the <b>Apps</b> tab (Community Applications) and install it. <unraid>See the template</unraid>.',

  language: 'An image in one language',
  languageText: 'The default image has every language and opens in English. From 1.8.0 on, each other language also has an image of its own. It has that language and English, opens in that language, and leaves out the AI models: about a 45 MB download. This one is in Spanish:',
  languageTags: 'Version tags end the same way: <code>X.Y.Z-es</code> and <code>X.Y-es</code>. You can switch to English at the top of every page. This browser then opens your copy in English too, until you switch back.',

  languageHistory: 'The default image has every tool in English, Spanish, Brazilian Portuguese, French and German, and from 1.9.0 on in Hindi, Marathi, Simplified Chinese and Korean too; versions before 1.8.0 have fewer tools in the languages other than English.',

  home: 'Two home pages',
  homeText: 'The default image opens on the big headline and every category. From 1.9.0 on, <code>{image}:latest-workbench</code> opens on your favorites and recent tools instead, with every tool in a side panel, one menu in the header, and a short check of your copy the first time. Everything else is the same, without the AI models. Version tags end the same way: <code>X.Y.Z-workbench</code> and <code>X.Y-workbench</code>.',

  ai: 'AI models',
  aiText: 'The default image leaves out the AI models. An AI tool downloads its model the first time you choose to, from TinyBench\'s copy on a public model-hosting site, and keeps it in your browser. To have the container serve the smaller models itself, use <code>{image}:latest-ai</code> instead: about a 210 MB download. It covers text recognition (OCR) in 35 languages, basic transcription, background removal, upscaling, document search and more. The largest models, for translation, text to speech, writing text and a few others, still download from that site the first time you choose to use one. After that they work offline too.',

  https: 'From other devices, use HTTPS',
  httpsText: 'Browsers allow offline use, saving AI models on the device, and some other features only on <code>https://</code> or <code>localhost</code>. At a plain <code>http://</code> network address, like <code>http://192.168.1.20:8080</code>, most tools work, but the AI tools won\'t run, and neither will voice and screen recording, video compression, text and file encryption, hashes and a few others. Put the container behind your HTTPS reverse proxy; any domain or port works.',

  updates: 'Versions and updates',
  updatesText: 'Every release is published as <code>X.Y.Z</code>, <code>X.Y</code> and <code>latest</code>, and from 1.1.1 on, with the AI models as <code>X.Y.Z-ai</code>, <code>X.Y-ai</code> and <code>latest-ai</code>. To update, pull the image and restart the container. To stay on one version, use its tag, like <code>{image}:1.0.0</code>, and to go back, run the tag you had before. <releases>Releases</releases> lists every version.',

  offline: 'Offline',
  offlineText: 'Once your browser has loaded it over HTTPS or <code>localhost</code>, most tools keep working with no internet, just like on tinybench.tools. The AI tools and a few others need a one-time download first, and the tools that talk to a server you choose need a connection to it.',

  build: 'Build it yourself',
  buildModels: 'Add <code>--build-arg MODELS=1</code> to include the AI models.',
  buildLanguage: 'Or add <code>--build-arg SITE_LANGUAGE=es</code> for one language and English, from 1.8.0 on.',
  license: 'The <repo>code</repo> is public under the Functional Source License (FSL-1.1-ALv2), and each release becomes Apache-2.0 two years after it ships. <credits>Credits</credits> lists the software and models it includes.',
} as const;
