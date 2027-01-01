// "What's new" (TOOL-155): new tools and notable changes, shown on /whats-new/ and in the feed.
// Add an entry at the top for each new tool or notable change. Dates are commit times (UTC).
// Counts come from the registry or git (src/lib/added.ts), never typed in.
import { categories } from '@pshetye/tools/registry';
import { launchTools, LAUNCHED } from '../lib/added';

export interface Entry {
  /** ISO date-time, from the commit that shipped it. */
  date: string;
  title: string;
  /** One line. */
  text: string;
  /** The tool it's about, if any: links to /tools/<slug>/. */
  tool?: string;
  /** A page on this site it's about, if not a tool. */
  href?: string;
  /** Who asked for it, if someone did. */
  credit?: string;
}

const launchCats = categories.filter((c) => launchTools.some((t) => t.category === c.id)).length;

const list: Entry[] = [
  {
    date: '2027-01-01T19:26:00Z',
    title: 'Two home pages for self-hosted copies',
    href: '/self-host/',
    text: 'Version 1.9.0 of the self-hosted copy has every tool in nine languages, and there is a second image, Workbench. It opens on your favorites and recent tools, with every tool in a side panel. The default image keeps the home page you know. Hindi, Marathi, Simplified Chinese and Korean each have a smaller image of their own too. The self-host page has the names.',
  },
  {
    date: '2027-01-01T19:21:00Z',
    title: 'Find tools in your own words',
    text: 'Search now understands everyday words such as “make pdf smaller”, “combine pdf” and “remove bg”, in every language. “Drop a file here” offers every tool that opens your file, so a video also gets Compress, Trim & Cut and Convert. On tinybench.tools, the home page now starts with common jobs, and everything but the essentials is in one menu. Self-hosted copies get the better search with version 1.9.0.',
  },
  {
    date: '2026-12-31T11:41:00Z',
    title: 'TinyBench for Android, in beta',
    href: 'https://tinybench.tools/apps/', // self-hosted copies don't have this page
    text: 'TinyBench is now available on Android: 86 tools that work on your phone, with no internet permission at all. Anyone can join the beta. The iPhone and iPad app is coming soon.',
  },
  {
    date: '2026-12-28T10:52:00Z',
    title: 'TinyBench in Hindi, Marathi, Chinese and Korean',
    text: 'All tools and flows, the home page, Settings, Privacy, About and the self-host page are now in Hindi, Marathi, Simplified Chinese and Korean too. Pick the language at the top of any page. AI translated the pages and no person has checked them yet, so each one links to a form for reporting mistakes. The Word Counter now also counts the words of Chinese text, which has no spaces, and the Slug Generator and Case Converter keep the vowel signs of Hindi and Marathi. Self-hosted copies get the new languages with version 1.9.0.',
  },
  {
    date: '2026-12-25T04:16:00Z',
    title: 'Docker images in one language',
    href: '/self-host/',
    text: 'Version 1.8.0 of the self-hosted copy has every tool in all five languages. There is also a smaller image for each of Spanish, Brazilian Portuguese, French and German: it has that language and English, and opens in that language. The self-host page has the names.',
  },
  {
    date: '2026-12-24T04:34:00Z',
    title: 'Every tool in Spanish, Portuguese, German and French',
    text: 'All tools and flows, the About page and the self-host page are now in Spanish, Brazilian Portuguese, German and French too, not only the first 10 tools. Pick the language at the top of any page. AI translated the pages and no person has checked them yet, so each one links to a form for reporting mistakes. Some AI models still work in English only, or best in English, and their pages say so. Self-hosted copies have the translations from version 1.8.0.',
  },
  {
    date: '2026-12-17T20:30:00Z',
    title: 'Install it on TrueNAS or Unraid',
    href: '/self-host/',
    text: 'TinyBench.Tools is now in the community apps on TrueNAS and Unraid, so you can run it on your home server without typing a Docker command. Search for TinyBench in the Apps screen. The self-host page has the steps.',
  },
  {
    date: '2026-12-17T12:00:00Z',
    title: 'Samples for video, audio and AI tools',
    text: 'Almost every tool that starts empty now has a “Try with a sample” button: video and audio tools, the AI image tools, Unlock PDF, Make PDF Searchable, the EXIF viewer and more. Text tools such as Find Personal Info, Translate and Certificate Decoder fill in an example. The samples are made on your device or come with the site; the speech is a computer voice and the people in the sample photos do not exist. Pressing the button never downloads an AI model: that stays your choice.',
  },
  {
    date: '2026-12-17T00:45:00Z',
    title: 'Sample files, whole names and a JWT warning',
    text: 'PDF and image tools now have a “Try with a sample” button, so you can see what they do without looking for a file. Find Personal Info no longer leaves part of a name behind after a label or greeting, and it warns you clearly that many names are missed until you download its model. JWT Decoder now says that a decoded token is not a verified one, and why.',
  },
  {
    date: '2026-12-16T20:02:00Z',
    title: 'Clearer privacy wording',
    href: '/privacy/',
    text: 'AI Chat, Summarize & Rewrite and Ask Your Documents now warn you that your own AI provider can read what you send it, and may keep it or use it to train AI. The site also says “Your files stay on your device unless you choose to send them” instead of “Nothing is uploaded”, because a few tools can send what you enter to a server you choose.',
  },
  {
    date: '2026-12-16T08:59:00Z',
    title: 'TinyBench in French',
    href: '/fr/',
    text: 'The home page, categories, Settings, Privacy and the first 10 tools are now in French too. Pick the language at the top of any page. AI translated the pages and no person has checked them yet, so each one links to a form for reporting mistakes. Also fixed: “Erase everything” in Settings now deletes AI Chat conversations and keys too, and the Privacy page names the two AI tools that can use your own AI provider.',
  },
  {
    date: '2026-12-16T05:55:00Z',
    title: 'TinyBench in German',
    href: '/de/',
    text: 'The home page, categories, Settings, Privacy and the first 10 tools are now in German too. Pick the language at the top of any page. AI translated the pages and no person has checked them yet, so each one links to a form for reporting mistakes. The Privacy page is also more exact now, in every language, about the few tools that talk to a server you choose.',
  },
  {
    date: '2026-12-16T01:45:00Z',
    title: 'TinyBench in Portuguese',
    href: '/pt-br/',
    text: 'The home page, categories, Settings, Privacy and the first 10 tools are now in Brazilian Portuguese too. Pick the language at the top of any page. AI translated the pages and no person has checked them yet, so each one links to a form for reporting mistakes. German is next.',
  },
  {
    date: '2026-12-15T23:26:00Z',
    title: 'TinyBench in Spanish',
    href: '/es/',
    text: 'The home page, categories, Settings, Privacy and the first 10 tools are now in Spanish. Pick the language at the top of any page; nothing redirects you. AI translated the pages and no person has checked them yet, so each one links to a form for reporting mistakes. Portuguese is next.',
  },
  {
    date: '2026-12-15T00:28:00Z',
    title: 'A smaller self-host image',
    href: '/self-host/',
    text: 'The Docker image is now about a 42 MB download: the AI tools download their models the first time you choose to. To have the container serve every model itself, use the latest-ai image (about 193 MB).',
  },
  {
    date: '2026-12-14T08:40:00Z',
    title: 'Flows: run several steps on many photos at once',
    href: '/flows/',
    text: 'Image Flows chains resize, convert, compress, watermark and photo-detail removal in any order, runs them on a batch on your device, and saves the recipe or shares it as a link. PDF Flows and making your own flow are next.',
  },
  {
    date: '2026-12-12T00:52:00Z',
    title: 'Fit This Upload',
    tool: 'fit-upload',
    text: 'Prepare a photo for a form’s pixel and file size limits in one step, then check the exact size, byte count and whether the location is still in it before you download.',
  },
  {
    date: '2026-12-12T01:18:00Z',
    title: 'Updated steps for testing Sandy',
    tool: 'mcp-tester',
    text: 'The MCP Server Tester’s “Testing Sandy” steps now link to Sandy’s new site, sandy.prathamesh.dev, and show how to write a starter config with a demo server before you connect.',
  },
  {
    date: '2026-12-09T10:00:00Z',
    title: 'More help on the most-used tools',
    href: '/tools/merge-pdf/',
    text: 'Merge PDF, Compress PDF, PDF to Text, the image compressor, resizer and converter, JSON Formatter, Base64, QR codes and passwords now explain what each option does, what the limits are, and whether they work offline and on a phone.',
  },
  {
    date: '2026-12-09T09:00:00Z',
    title: 'See which tools are ready offline',
    href: '/#tools',
    text: 'Every tool page now says how it works offline: right away, after a one-time download (AI models, text recognition, the HEIC and RAW decoders, PDF encryption), or not at all for the three tools that reach an address you enter. The home page marks the exceptions and counts each kind.',
  },
  {
    date: '2026-12-09T07:20:00Z',
    title: 'Release 1.0.2: clearer About and Privacy pages',
    href: '/privacy/#network',
    text: 'The Privacy page now lists every tool that uses the network and where AI models download from, and the About page covers the licence, why it is free (and will stay free) and how to run it yourself. Self-hosted copies get the same pages, plus the new self-host guide, in image 1.0.2.',
  },
  {
    date: '2026-12-09T07:00:00Z',
    title: 'Self-host TinyBench',
    href: '/self-host/',
    text: 'A new page with everything you need to run the whole site on your own server: one command, the HTTPS note for other devices, versions and updates.',
  },
  {
    date: '2026-12-09T05:29:00Z',
    title: 'Release 1.0.0: the source is public, and a self-hosted image to match',
    text: 'The code is now public on GitHub (source available), and version 1.0.0 of the self-hosted container image has every tool released so far: run ghcr.io/techeretic/tinybench:1.0.0 on your own server. Missing a tool? Request it from the footer, where others can vote for it.',
  },
  {
    date: '2026-12-09T04:48:00Z',
    title: 'Photo Noise Remover',
    tool: 'photo-noise-remover',
    text: 'Clean grain and colour speckles out of high-ISO and low-light photos, camera RAW included (cleaned at 16 bits), with an on-device AI model or a fast classic filter, a 100% before/after view, and 16-bit PNG or TIFF output with the EXIF kept.',
  },
  {
    date: '2026-12-09T00:03:27Z',
    title: 'XML Formatter & XPath Tester',
    tool: 'xml-formatter',
    text: 'Format, minify and check XML with exact error lines, test XPath queries with highlighted matches, and convert XML to JSON and back.',
  },
  {
    date: '2026-12-08T23:19:18Z',
    title: 'Fake Data Generator',
    tool: 'fake-data-generator',
    text: 'Realistic test data (names, emails, addresses, dates, numbers, linked tables) as JSON, CSV, NDJSON or SQL, up to 100,000 rows, the same every time for a seed.',
  },
  {
    date: '2026-12-08T22:53:17Z',
    title: 'JSON Schema Validator & Generator',
    tool: 'json-schema-validator',
    text: 'Check JSON against a schema (2020-12, 2019-09 or draft 7) with every problem on its exact line, or generate a schema from sample documents.',
  },
  {
    date: '2026-12-08T22:36:55Z',
    title: 'HEIC & RAW Converter',
    tool: 'heic-raw-converter',
    text: 'Turn phone HEIC photos and camera RAW files into JPEG, PNG, WebP or AVIF in any browser, in batches, keeping the EXIF (with a one-click location remover).',
  },
  {
    date: '2026-12-08T21:25:10Z',
    title: 'Image Splitter',
    tool: 'image-splitter',
    text: 'Cut an image into a grid, carousel slides or sprite-sheet frames with pixel-exact tiles, or join several images into one.',
  },
  {
    date: '2026-12-08T20:42:57Z',
    title: 'Image Compare',
    tool: 'image-compare',
    text: 'Compare two images with a before/after slider, side by side, onion skin or a pixel difference map, with SSIM and PSNR.',
  },
  {
    date: '2026-12-08T20:13:20Z',
    title: 'Add Text & Watermark to Images',
    tool: 'add-text-watermark',
    text: 'Put your name, a copyright line or your logo on one photo or a whole batch, in a corner or tiled, or add top and bottom captions.',
  },
  {
    date: '2026-12-08T19:29:50Z',
    title: 'Passport & ID Photo Maker',
    tool: 'id-photo',
    text: 'Turn a photo of your face into a passport, visa or ID photo for the US, UK, EU, India, Canada or China, with a print sheet of copies.',
  },
  {
    date: '2026-12-08T18:45:41Z',
    title: 'Collage Maker',
    tool: 'collage-maker',
    text: 'Lay out 2 to 12 photos in a grid, mosaic or film strip, frame each one, and download a PNG or JPEG up to 4096 px.',
  },
  {
    date: '2026-12-08T18:02:41Z',
    title: 'Token Counter',
    tool: 'token-counter',
    text: 'Count the tokens in a prompt or chat messages, exactly as several AI model tokenizers do, with context-window bars, cost from your own prices and the tokens shown in color.',
  },
  {
    date: '2026-12-08T17:15:24Z',
    title: 'Find Personal Info',
    tool: 'find-personal-info',
    text: 'Find names, emails, phone numbers, card and ID numbers, keys and addresses in text or a PDF, then redact them or send the PDF to Redact PDF with boxes already placed.',
  },
  {
    date: '2026-12-08T16:33:18Z',
    title: 'Noise Remover',
    text: 'Remove fans, hum, keyboards and traffic from voice recordings and video sound, on your device, with loudness normalization for podcasts.',
    tool: 'noise-remover',
  },
  {
    date: '2026-12-08T16:07:39Z',
    title: 'Portrait Blur',
    text: 'Give any photo a portrait-lens look: AI depth on your device blurs the background more the farther it is, and you tap what stays sharp.',
    tool: 'portrait-blur',
  },
  {
    date: '2026-12-08T15:41:40Z',
    title: 'Object Eraser',
    text: 'Paint over people, wires or blemishes and AI on your device fills in the background, keeping the photo’s full resolution.',
    tool: 'object-eraser',
  },
  {
    date: '2026-12-08T14:59:41Z',
    title: 'Alt Text Generator',
    text: 'AI on your device writes alt text, a longer description and tags for your images, with CSV and JSON export for whole batches.',
    tool: 'alt-text',
  },
  {
    date: '2026-12-08T14:22:33Z',
    title: 'Text to Speech',
    text: 'Natural-sounding voices that run on your device: read text aloud sentence by sentence, then download it as WAV or MP3.',
    tool: 'text-to-speech',
  },
  {
    date: '2026-12-08T13:39:18Z',
    title: 'Translate',
    tool: 'translate',
    text: 'Translate text, Markdown and subtitles on your device, between English and Spanish, French, German, Hindi or Japanese.',
  },
  {
    date: '2026-12-08T12:54:10Z',
    title: 'Summarize & Rewrite',
    tool: 'summarize-rewrite',
    text: 'Summarize, rewrite, fix grammar or turn text into an email or action items, with AI on your device or your own provider.',
  },
  {
    date: '2026-12-08T11:42:45Z',
    title: 'Extract Audio from Video',
    tool: 'extract-audio',
    text: 'Save the sound from a video as MP3, M4A or WAV, without uploading it.',
  },
  {
    date: '2026-12-08T11:42:45Z',
    title: 'Convert Video',
    tool: 'convert-video',
    text: 'Convert videos between MP4, WebM, MOV and MKV, copying the streams with no quality loss when they fit.',
  },
  {
    date: '2026-12-08T11:42:45Z',
    title: 'Trim & Cut Video',
    tool: 'trim-video',
    text: 'Cut a video to the exact frame, or keep several parts and join them; rotate or mute it too.',
  },
  {
    date: '2026-12-08T11:42:45Z',
    title: 'Compress Video',
    tool: 'compress-video',
    text: 'Shrink a video to a target size like 25 MB, or a quality you choose, using your device’s video encoder.',
  },
  {
    date: '2026-12-08T11:19:24Z',
    title: 'Screenshot Beautifier',
    tool: 'screenshot-beautifier',
    text: 'Paste a screenshot to put it on a background with padding, a shadow and a window frame, then copy it back.',
  },
  {
    date: '2026-12-08T11:06:42Z',
    title: 'Photo Editor',
    tool: 'photo-editor',
    text: 'Live adjustments, looks, .cube color grading, crop and batch edits, saved as JPEG, PNG, WebP or AVIF.',
  },
  {
    date: '2026-12-08T10:52:16Z',
    title: 'Ask Your Documents',
    tool: 'ask-documents',
    text: 'Ask questions about your PDFs and notes. Answers come with the page they came from, from a model on your device or your own AI provider.',
  },
  {
    date: '2026-12-08T10:34:47Z',
    title: 'Blur Faces & Plates',
    text: 'Find and blur, pixelate or cover faces and license plates in photos before you share them, on your device; saved photos lose their location data too.',
    tool: 'blur-faces',
  },
  {
    date: '2026-12-08T10:16:13Z',
    title: 'Image Upscaler',
    text: 'Enlarge photos and illustrations 2× or 4× with an AI model that adds real detail, on your device, then compare before and after at actual pixels.',
    tool: 'image-upscaler',
  },
  {
    date: '2026-12-08T10:04:11Z',
    title: 'Make PDF Searchable',
    text: 'Adds an invisible text layer to scanned PDFs with OCR on your device, so you can search, select and copy their text. PDF to Text now offers OCR for scanned pages too.',
    tool: 'searchable-pdf',
  },
  {
    date: '2026-12-08T10:04:11Z',
    title: 'Image to Text (OCR)',
    text: 'Copy the text out of screenshots, photos and scans, on your device, in dozens of languages, with lines and simple tables kept.',
    tool: 'image-to-text',
  },
  {
    date: '2026-12-08T09:27:04Z',
    title: 'Transcribe Audio & Video',
    text: 'Speech to text and subtitles with an AI model that runs on your device: drop a file or record, then save text, Markdown, SRT or VTT.',
    tool: 'transcribe-audio',
  },
  {
    date: '2026-12-08T08:47:49Z',
    title: 'Background Remover',
    text: 'Cut people, products and pets out of photos with an AI model that runs on your device. Save a transparent PNG, or put the subject on a color, a blur of the photo, or your own image.',
    tool: 'background-remover',
  },
  {
    date: '2026-12-08T05:47:11Z',
    title: 'About page',
    text: 'Why TinyBench exists, what makes it different, and how it is built.',
    href: '/about/',
  },
  {
    date: '2026-12-08T03:41:51Z',
    title: 'Games on prathamesh.tools',
    // 12 is how many there were that day.
    text: 'The home page and footer link to 12 quick games by the same maker, including a daily word puzzle and a daily Sudoku.',
  },
  {
    date: '2026-12-08T03:38:04Z',
    title: 'Install button',
    text: 'Install TinyBench like an app from the header: one click where the browser offers it, short steps where it doesn\'t.',
  },
  {
    date: '2026-12-08T03:33:48Z',
    title: 'Live upload meter',
    text: 'Every tool page counts what it sends while you use it, and shows whether you are online. It stays at 0 bytes.',
  },
  {
    date: '2026-12-08T03:30:36Z',
    title: 'Room on wide screens',
    text: 'On big monitors, pages now use more of the screen instead of stopping at a narrow column.',
  },
  {
    date: LAUNCHED,
    title: 'TinyBench.Tools launches',
    text: `${launchTools.length} tools in ${launchCats} categories that run in your browser: nothing is uploaded, no account, and they keep working offline.`,
    href: '/',
  },
];

/** Newest first. */
export const entries: Entry[] = [...list].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

/** Stable anchor for an entry: its date and title. */
export const entryId = (e: Entry) => `${e.date.slice(0, 10)}-${e.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

export const FEED_PATH = '/whats-new/feed.xml';
