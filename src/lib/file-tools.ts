// Which tools take which kind of file, most useful first: the home page's "Drop a file here".
// Every tool with a drop area is in here or in NOT_OFFERED (tests/file-tools.spec.ts checks it).
import { kindOf } from '@pshetye/tools/lib/photo-kind';

export type Kind = 'Pdf' | 'Svg' | 'Xml' | 'Photo' | 'Image' | 'Video' | 'Audio' | 'Csv' | 'Json' | 'Yaml' | 'Sql' | 'Markdown' | 'Text' | 'File';
interface Route { test: (f: { name: string; type: string }) => boolean; kind: Kind; slugs: string[] }

export const ROUTES: Route[] = [
  { test: (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name), kind: 'Pdf', slugs: ['compress-pdf', 'merge-pdf', 'split-pdf', 'sign-pdf', 'organize-pdf', 'pdf-to-images', 'pdf-to-text', 'redact-pdf', 'rotate-pdf', 'searchable-pdf', 'pdf-page-numbers', 'watermark-pdf', 'protect-pdf', 'unlock-pdf', 'summarize-rewrite', 'ask-documents', 'find-personal-info', 'pdf-metadata'] },
  { test: (f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name), kind: 'Svg', slugs: ['svg-optimizer', 'image-converter', 'favicon-generator', 'xml-formatter', 'base64'] },
  { test: (f) => /\.(xml|xsd|xsl|xslt|rss|atom|gpx|kml|plist|xhtml)$/i.test(f.name) || /^(application|text)\/([\w.+-]+\+)?xml$/.test(f.type), kind: 'Xml', slugs: ['xml-formatter', 'diff-checker', 'hash-generator'] },
  { test: (f) => kindOf(f) === 'heic', kind: 'Photo', slugs: ['heic-raw-converter', 'photo-editor', 'photo-noise-remover', 'collage-maker', 'id-photo'] },
  { test: (f) => kindOf(f) === 'raw', kind: 'Photo', slugs: ['heic-raw-converter', 'photo-noise-remover'] },
  { test: (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name), kind: 'Image', slugs: ['image-compressor', 'image-converter', 'image-resizer', 'background-remover', 'photo-editor', 'image-cropper', 'images-to-pdf', 'image-to-text', 'remove-image-metadata', 'object-eraser', 'image-upscaler', 'blur-faces', 'portrait-blur', 'photo-noise-remover', 'add-text-watermark', 'collage-maker', 'id-photo', 'fit-upload', 'image-compare', 'image-splitter', 'screenshot-beautifier', 'image-color-picker', 'alt-text', 'favicon-generator'] },
  { test: (f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(f.name), kind: 'Video', slugs: ['compress-video', 'trim-video', 'convert-video', 'extract-audio', 'video-to-gif', 'transcribe-audio', 'noise-remover', 'audio-trimmer'] },
  { test: (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac)$/i.test(f.name), kind: 'Audio', slugs: ['audio-trimmer', 'noise-remover', 'transcribe-audio', 'hash-generator'] },
  { test: (f) => /\.(csv|tsv)$/i.test(f.name) || /^text\/(csv|tab-separated-values)$/.test(f.type), kind: 'Csv', slugs: ['csv-viewer', 'text-cleaner', 'diff-checker', 'find-personal-info'] },
  { test: (f) => /json$/i.test(f.type) || /\.json$/i.test(f.name), kind: 'Json', slugs: ['json-formatter', 'json-query', 'json-schema-validator', 'json-to-typescript', 'yaml-json', 'csv-viewer'] },
  { test: (f) => /\.ya?ml$/i.test(f.name), kind: 'Yaml', slugs: ['yaml-json'] },
  { test: (f) => /\.sql$/i.test(f.name), kind: 'Sql', slugs: ['sql-formatter'] },
  { test: (f) => /\.(md|markdown)$/i.test(f.name), kind: 'Markdown', slugs: ['markdown-editor', 'word-counter', 'summarize-rewrite', 'translate', 'token-counter', 'ask-documents'] },
  { test: (f) => f.type.startsWith('text/') || /\.(txt|log|srt|vtt)$/i.test(f.name), kind: 'Text', slugs: ['word-counter', 'text-cleaner', 'case-converter', 'diff-checker', 'summarize-rewrite', 'translate', 'find-personal-info', 'token-counter', 'ask-documents', 'hash-generator'] },
  { test: () => true, kind: 'File', slugs: ['hash-generator', 'encrypt-decrypt'] },
];
/** Tools with a drop area that the home page doesn't offer, and why. */
export const NOT_OFFERED: Record<string, string> = {
  'certificate-decoder': 'certificates have no kind of their own here',
};
/** How many to show before "more". */
export const FIRST = 8;
export const routeFor = (f: { name: string; type: string }) => ROUTES.find((r) => r.test(f))!;
