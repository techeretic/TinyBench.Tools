export default {
  title: 'About · TinyBench.Tools',
  description: 'Why TinyBench exists: small tools that run on your device, so your files stay there unless you choose to send them. Built by one engineer with AI coding agents.',
  heading: 'About TinyBench',
  lead: 'TinyBench is a set of small tools that run in your browser. One person built it, with help from AI coding agents.',

  why: 'Why',
  whyText: 'Most "free online" tools ask you to upload your file to someone\'s server. For a bank statement, a contract or a photo of your passport, that\'s a lot of trust for a quick job. TinyBench does the work on your own device instead. Your files stay with you unless you choose to send them, there\'s no account, and once a page has loaded, most tools keep working with no connection.',

  different: 'What\'s different',
  differentDevice: '<b>Your files stay on your device.</b> Each tool page shows a running count of what it sends. Unless you choose to send something, it stays at 0 bytes. Turn off Wi-Fi to check.',
  differentPlace: '<b>One place.</b> PDFs, images, audio and video, text, developer and security tools.',
  differentInstall: '<b>Install it.</b> Keep it on your phone or laptop like an app. Most tools work on a plane.',

  network: 'A few tools use the network',
  networkText: '{tools} send requests to the address you type in, because that\'s their job. AI tools download a model the first time you choose one, and then run it on your device. {providers} can use your own AI provider instead: if you choose one, the text they need goes straight to that provider. The <privacy>Privacy page</privacy> lists every way the site uses the network.',

  built: 'How it\'s built',
  built1: 'TinyBench began as a test. Prathamesh Shetye had written a guide, <guide>From Idea to App Store With an AI Agent</guide>, on building software with an AI coding agent: hard rules, small tickets, an agent loop, a strict gate of tests and checks, then publishing. He wanted to see how practical it was on a real project, not a demo.',
  built2: 'The idea came from the many "free online tools" sites, many of which ask you to upload your file to their server. So he picked a first tool and started running the guide\'s loop with Claude Code, an AI coding agent. He decides what to build and in what order, and checks the result; the agent writes the code and the tests, runs them, and ships once every check passes. Then the next ticket, and the next.',
  built3: 'Loop by loop, a handful of tools on his personal site grew to {tools} tools, then moved into their own library and onto this site, with its own design and offline support. There are {games} games too, on <games>prathamesh.tools</games>. TinyBench is the guide\'s worked example. He writes about the build on <blog>prathamesh.dev</blog>.',

  run: 'Run it yourself',
  runText: 'One command runs the whole site on your own server, from a small container image with no visit counter. The <selfhost>self-host page</selfhost> has the steps.',

  code: 'The code',
  codeText: 'The <repo>code is on GitHub</repo> under the Functional Source License (FSL-1.1-ALv2). Anyone can read it, run it and change it for anything except building a competing product, and each release becomes Apache-2.0 two years after it ships. <credits>Credits</credits> lists the open-source work it\'s built on.',
  codeTextPrivate: 'The code is under the Functional Source License (FSL-1.1-ALv2). Anyone can read it, run it and change it for anything except building a competing product, and each release becomes Apache-2.0 two years after it ships. <credits>Credits</credits> lists the open-source work it\'s built on.',

  free: 'Why it\'s free',
  freeText: 'It\'s a hobby. He doesn\'t earn anything from it, there are no ads or accounts, and it will stay free: TinyBench is free forever.',

  next: 'What\'s next',
  nextText: 'The <roadmap>roadmap</roadmap> lists what\'s being built next, what\'s being considered, and what TinyBench won\'t do.',

  missing: 'Missing a tool?',
  missingText: 'Ask for it: <request>request a tool</request>, or vote for one someone else asked for. The most wanted ones get built first, and the person who asked is credited on the What\'s new page.',

  contact: 'Questions and support',
  contactText: 'A question, a problem or an idea, about the website or the phone apps? Write to <email>me@prathamesh.dev</email>.',
} as const;
