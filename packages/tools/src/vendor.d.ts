// Untyped third-party modules.
declare module 'regenerator-runtime' {
  const runtime: unknown;
  export default runtime;
}

declare module 'gifenc' {
  export type Palette = number[][];
  export interface Encoder {
    writeFrame(index: Uint8Array, width: number, height: number, opts?: { palette?: Palette; delay?: number; repeat?: number; transparent?: boolean; transparentIndex?: number; first?: boolean }): void;
    finish(): void;
    bytes(): Uint8Array;
    reset(): void;
  }
  export function GIFEncoder(opts?: { auto?: boolean; initialCapacity?: number }): Encoder;
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, maxColors: number, opts?: { format?: 'rgb565' | 'rgb444' | 'rgba4444'; oneBitAlpha?: boolean | number; clearAlpha?: boolean }): Palette;
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: Palette, format?: 'rgb565' | 'rgb444' | 'rgba4444'): Uint8Array;
}

// The OCR engine (TOOL-109) ships types, but its package "exports" map doesn't point to them.
declare module 'tesseract-wasm' {
  export interface IntRect { left: number; top: number; right: number; bottom: number }
  export interface TextItem { rect: IntRect; flags: number; confidence: number; text: string }
  export class OCRClient {
    constructor(init?: { workerURL?: string; wasmBinary?: Uint8Array | ArrayBuffer; createWorker?: (url: string) => Worker });
    destroy(): Promise<void>;
    loadModel(model: string | ArrayBuffer): Promise<void>;
    loadImage(image: ImageBitmap | ImageData): Promise<void>;
    clearImage(): Promise<void>;
    getTextBoxes(unit: 'line' | 'word', onProgress?: (progress: number) => void): Promise<TextItem[]>;
    getText(onProgress?: (progress: number) => void): Promise<string>;
  }
}
