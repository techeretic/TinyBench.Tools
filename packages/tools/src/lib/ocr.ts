// Text recognition (TOOL-109), shared by Image to Text, Make PDF Searchable and PDF to Text.
// The engine (a WebAssembly build of the classic open-source OCR engine) runs in its own worker,
// loaded from the site's `vendor/tesseract/`. Each language's recognition data is a small
// catalog model (ai-catalog.js, ocr-<code>-v1), downloaded once after the notice and kept in
// this browser like the AI models.
import type { OCRClient, TextItem } from 'tesseract-wasm';
import { assetUrl, toolsConfig } from '../config';
import { modelFile, modelSpec, registerModels } from './ai-models';
import { OCR_NAMES, ocrLanguageName } from './model-name';
export { ocrLanguageName };
import { messages, locale } from '../i18n';
import en from '../i18n/en/ocr';
import { ocrPacks } from './ai-catalog.js';

const t = messages('ocr', en);

export interface OcrLanguage { code: string; name: string; model: string }

export const OCR_LANGUAGES: OcrLanguage[] = ocrPacks
  .map(([code]) => ({ code, name: OCR_NAMES[code] ?? code, model: `ocr-${code}-v1` }))
  .sort((a, b) => (a.code === 'eng' ? -1 : b.code === 'eng' ? 1 : a.name.localeCompare(b.name)));

/** For a menu: in the order of the page's language, with the page's own language first. */
export function ocrLanguages(): OcrLanguage[] {
  if (toolsConfig().language === 'en') return OCR_LANGUAGES;
  const own = packFor(toolsConfig().language);
  return OCR_LANGUAGES.map((l) => ({ ...l, name: ocrLanguageName(l.code) })).sort((a, b) => Number(b.code === own) - Number(a.code === own) || a.name.localeCompare(b.name, locale()));
}

// The notice names the language: "the French text recognition data (1.1 MB)".
registerModels(...OCR_LANGUAGES.map((l) => ({ ...modelSpec(l.model)!, name: `${l.name} text recognition data` })));

/** A guess at the most useful pack: the page's language, or on an English page the browser's. */
export function defaultOcrLanguage(): string {
  const page = toolsConfig().language;
  return packFor(page !== 'en' ? page : typeof navigator !== 'undefined' ? navigator.language : 'en');
}

function packFor(language: string): string {
  const tag = language.toLowerCase();
  // Marathi has no pack of its own here; Hindi's reads the same letters.
  const two: Record<string, string> = { ar: 'ara', bg: 'bul', cs: 'ces', da: 'dan', de: 'deu', el: 'ell', fa: 'fas', fi: 'fin', fr: 'fra', he: 'heb', hi: 'hin', hr: 'hrv', hu: 'hun', hy: 'hye', id: 'ind', it: 'ita', ja: 'jpn', ko: 'kor', mr: 'hin', nl: 'nld', nb: 'nor', no: 'nor', pl: 'pol', pt: 'por', ro: 'ron', ru: 'rus', sk: 'slk', es: 'spa', sr: 'srp', sv: 'swe', th: 'tha', tr: 'tur', uk: 'ukr', vi: 'vie' };
  if (tag.startsWith('zh')) return /tw|hk|hant/.test(tag) ? 'chi_tra' : 'chi_sim';
  return two[tag.slice(0, 2)] ?? 'eng';
}

import type { Word } from './ocr-layout';
export * from './ocr-layout';

export class OcrEngine {
  private constructor(private client: OCRClient, readonly language: string) {}

  static async open(language: string): Promise<OcrEngine> {
    const spec = modelSpec(`ocr-${language}-v1`);
    if (!spec) throw new Error(t('noData', { language }));
    const { OCRClient } = await import('tesseract-wasm');
    const client = new OCRClient({ workerURL: new URL(assetUrl('vendor/tesseract/tesseract-worker.js'), location.href).href });
    try {
      await client.loadModel(await (await modelFile(spec)).arrayBuffer());
    } catch (e) {
      client.destroy();
      throw e;
    }
    return new OcrEngine(client, language);
  }

  /** Reads the words in an image, with their boxes in the image's pixels. */
  async read(image: ImageBitmap | ImageData, onProgress?: (p: number) => void): Promise<Word[]> {
    await this.client.loadImage(image);
    const items: TextItem[] = await this.client.getTextBoxes('word', onProgress ? (p) => onProgress(p / 100) : undefined);
    await this.client.clearImage();
    // Flags: 1 = first word of a line, 2 = last word (the engine's layoutFlags).
    return items
      .filter((w) => w.text.trim())
      .map((w) => ({ text: w.text, confidence: w.confidence, ...w.rect, lineStart: !!(w.flags & 1), lineEnd: !!(w.flags & 2) }));
  }

  destroy() { this.client.destroy(); }
}

/** Largest image handed to the engine: big enough for small print, within phone canvas limits. */
export const OCR_MAX_PIXELS = 16_000_000;
