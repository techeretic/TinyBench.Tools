// Flows: ready-made chains of offline tools, in their own section (not counted as tools).
// Plain JS like the tool registry, so Node build scripts and tests can import it.
// `status: 'live'` flows have a page and a component in ./impl/<slug>.tsx; 'planned' ones are
// listed as coming soon, with the issue that tracks them.

const privacyFaq = {
  q: 'Is my data uploaded anywhere?',
  a: 'No. Every step runs in your browser, on your device. Your files are never uploaded, and the flow works offline once the page has loaded.',
};

/** @type {import('./registry').FlowMeta[]} */
export const flows = [
  {
    slug: 'image-flows',
    name: 'Image Flows',
    status: 'live',
    kind: 'images',
    summary: 'Chain resize, convert, compress, watermark and photo-detail steps, then run them on many photos at once.',
    description: 'Build a reusable image workflow on your device: resize, convert to WebP, JPEG or PNG, compress, add a watermark and remove photo details, in any order. Run it on a batch, download a ZIP, and save or share the recipe.',
    keywords: ['batch image processing', 'image workflow', 'photo workflow', 'bulk resize', 'batch convert to webp', 'batch watermark', 'remove exif batch', 'image pipeline', 'recipe'],
    steps: ['Resize', 'Convert format', 'Compress', 'Add watermark', 'Remove photo details'],
    howTo: ['Pick a starter flow or add steps, and put them in order by dragging or with the arrow buttons.', 'Drop your photos and press Run.', 'Download the results as a ZIP, and save, export or share the flow to use again.'],
    faq: [
      privacyFaq,
      { q: 'Is the recipe in a share link sent anywhere?', a: 'No. The recipe is stored after the # in the link, which browsers never send to a server. Opening the link only loads the steps; nothing runs until you drop photos.' },
      { q: 'What happens to the photo details (EXIF)?', a: 'Without a “Remove photo details” step, camera details are copied to the results, with the orientation fixed and no thumbnail. That step removes all details, or only the location.' },
    ],
  },
  {
    slug: 'pdf-flows',
    name: 'PDF Flows',
    status: 'live',
    kind: 'pdf',
    summary: 'Chain rotate, watermark, page numbers, compress, merge, PDF to images and protect, then run them on many PDFs at once.',
    description: 'Build a reusable PDF workflow on your device: rotate, watermark and number pages, compress, merge files into one PDF, turn pages into images or add a password, in any order that fits. Run it on a batch, download the results, and save or share the recipe.',
    keywords: ['batch PDF processing', 'PDF workflow', 'bulk PDF', 'merge PDFs batch', 'batch watermark PDF', 'batch compress PDF', 'PDF to images batch', 'protect PDF batch', 'PDF pipeline', 'recipe'],
    steps: ['Rotate', 'Add watermark', 'Page numbers', 'Compress', 'Merge', 'PDF to images', 'Protect'],
    howTo: ['Pick a starter flow or add steps, and put them in order by dragging or with the arrow buttons.', 'Drop your PDFs and press Run. For a Protect step, type the password first.', 'Download the results, or save, export or share the flow to use again.'],
    faq: [
      privacyFaq,
      { q: 'Is the recipe in a share link sent anywhere?', a: 'No. The recipe is stored after the # in the link, which browsers never send to a server. Opening the link only loads the steps; nothing runs until you drop PDFs.' },
      { q: 'Where does the Protect password go?', a: 'Nowhere. It is typed when you run the flow and is not saved in the flow, in saved recipes or in a share link. The password only protects the files you download.' },
      { q: 'How big a batch can I run?', a: 'Up to 20 PDFs and 100 MB in total, because the files are kept in memory while they are processed. Compressing and turning pages into images work on one file at a time, and very large pages are rendered at a lower resolution.' },
    ],
  },
  {
    slug: 'make-your-own',
    name: 'Make your own flow',
    status: 'planned',
    kind: 'any',
    summary: 'Combine any offline tools into your own recipe, saved on your device. Works in self-hosted copies too.',
    steps: ['Any offline tool'],
    issue: 53,
  },
];

export const flowBySlug = new Map(flows.map((f) => [f.slug, f]));
export const liveFlows = flows.filter((f) => f.status === 'live');
