export default {
  value: 'Value',
  // What each kind of barcode can hold, and what it is for
  CODE128: 'Any text. The general-purpose choice for labels and shipping.',
  EAN13: '12 or 13 digits (the 13th is a check digit). Retail products outside North America.',
  EAN8: '7 or 8 digits. Small retail packages.',
  UPC: '11 or 12 digits. Retail products in North America.',
  CODE39: 'Capital letters, digits, and - . $ / + % space.',
  ITF14: '13 or 14 digits. Shipping cartons.',
  codabar: 'Digits and - $ : / . +, starting and ending with A–D. Libraries and blood banks.',
  MSI: 'Digits only. Warehouse shelves.',
  /** {format} is like "EAN-13", {hint} the sentences above for it. */
  invalid: '“{value}” isn’t valid for {format}. {hint}',
  invalidValue: 'Invalid value for {format}.',
  accents: 'Code 128 can’t hold accented letters, other scripts or emoji. Use letters without accents, digits and common symbols.',
  /** For screen readers. */
  picture: '{format} barcode for {value}',
  barWidth: 'Bar width',
  height: 'Height',
  px: '{n}px',
  showText: 'Show text',
  /** The color of the bars. */
  bars: 'Bars',
  background: 'Background',
  note: 'Keep dark bars on a light background with good contrast, or scanners may fail.',
  /** The name of the downloaded file, without its ending. */
  fileName: 'barcode-{format}-{value}',
} as const;
