/** The tool and src/lib/upscale.ts. Other messages on this page are in image.ts and ai-model.ts. */
export default {
  kind: 'Kind of image',
  photo: 'Photo',
  art: 'Illustration or anime',
  photoNote: 'For photos and screenshots: sharpens detail and cleans up blur, noise and compression blocks.',
  artNote: 'For drawings, anime, cartoons and pixel-clean art: keeps lines crisp and flat colors clean.',
  drop: 'Drop an image, or <u>browse</u>',
  /** {size} is like "1.2 MB". */
  dropAnother: '{name} ({w} × {h}, {size}): drop another, or <u>browse</u>',
  notAnImage: 'Choose an image file.',
  unreadable: 'Couldn’t read that image.',
  enlargeBy: 'Enlarge by',
  /** Megapixels, like "12.0 MP". */
  size: '{w} × {h} → <b>{newW} × {newH}</b> ({megapixels} MP).',
  /** {scale} is 2 or 4. */
  capped: 'That’s as large as browsers can reliably hold (about 16 MP), so the result is a bit smaller than {scale}×.',
  run: 'Upscale {scale}×',
  stop: 'Stop',
  progress: 'Upscaling progress',
  enlarging: 'Enlarging: part {part} of {total}…',
  noMemory: 'This device ran out of memory while enlarging the image. Try 2× instead of 4×, crop the image first, or use a computer.',
  // The result
  madeGpu: '{w} × {h} in {seconds} s on the graphics chip (WebGPU)',
  madeCpu: '{w} × {h} in {seconds} s on the processor (WebAssembly)',
  previewSize: 'Preview size',
  fit: 'Fit',
  actual: 'Actual pixels',
  scroll: 'Preview at actual pixels: scroll to move around',
  enlarged: '{name}, enlarged',
  compare: 'Original / enlarged',
  /** The value of the slider above: how much of the picture shows the original. */
  originalShare: '{percent}% original',
  fileFormat: 'File format',
  /** Sends the result to Image Compressor. */
  compress: 'Compress it',
} as const;
