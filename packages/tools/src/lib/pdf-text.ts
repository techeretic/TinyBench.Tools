// Joining a PDF page's text items into lines (shared by PDF to Text and Ask Your Documents).

export interface TextItem { str: string; hasEOL?: boolean; transform: number[] }

/**
 * Join pdf.js text items into lines, inserting breaks when the baseline moves. The baseline's
 * position is measured across the text's own direction, so text running up or down a turned
 * page (such as a searchable scan on a page with /Rotate 90) still reads as lines.
 */
export function itemsToText(items: TextItem[]) {
  let out = '';
  let lastY: number | null = null;
  for (const it of items) {
    const [a, b, , , e, f] = it.transform;
    const y = (a * f - b * e) / (Math.hypot(a, b) || 1);
    if (lastY !== null && Math.abs(y - lastY) > 2 && !out.endsWith('\n')) out += '\n';
    out += it.str;
    if (it.hasEOL) out += '\n';
    lastY = y;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
