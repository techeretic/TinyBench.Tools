export default {
  fromText: 'Letter or emoji',
  fromImage: 'From an image',
  drop: 'Drop a square-ish image (PNG or SVG works best), or <u>browse</u>',
  dropAnother: 'Image loaded ({w}×{h}) — drop another to replace',
  /** The letter or emoji on the icon, and its color. */
  text: 'Text',
  font: 'Font',
  // Kinds of fonts
  sans: 'Sans',
  serif: 'Serif',
  mono: 'Mono',
  emoji: 'Emoji',
  weight: 'Weight',
  regular: 'Regular',
  // The shape behind the letter or image
  shape: 'Background shape',
  rounded: 'Rounded',
  circle: 'Circle',
  square: 'Square',
  noShape: 'None',
  background: 'Background',
  padding: 'Padding: {percent}%',
  siteName: 'Site name (for the manifest)',
  /** The name the box starts with. */
  mySite: 'My Site',
  preview: 'Preview',
  previewSize: '{size} pixel preview',
  download: 'Download favicon set (ZIP)',
  building: 'Building…',
  contents: 'favicon.ico (16, 32, 48), 16/32 PNGs, apple-touch-icon (180), 192 and 512 app icons, and site.webmanifest.',
  /** {tag} is <head>. */
  addToHead: 'Add to your {tag}',
  /** In the README.txt of the ZIP; the HTML follows. */
  readme: 'Put these files at the root of your site and add to {tag}:',
  zipName: 'favicons.zip',
} as const;
