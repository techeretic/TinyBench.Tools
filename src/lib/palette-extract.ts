// Dominant colors of an image by median cut: deterministic, fast on a downsampled copy.

export interface Swatch { r: number; g: number; b: number; share: number }

type Box = { px: Uint8Array; n: number };

/**
 * Split the opaque pixels into `count` boxes, always cutting the box with the
 * widest channel range at its median, then average each box. Fully or mostly
 * transparent pixels are ignored. Shares add up to 1.
 */
export function medianCut(data: Uint8ClampedArray, count: number): Swatch[] {
  const opaque: number[] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) opaque.push(data[i], data[i + 1], data[i + 2]);
  const total = opaque.length / 3;
  if (!total) return [];
  let boxes: Box[] = [{ px: Uint8Array.from(opaque), n: total }];

  const spread = (b: Box): [number, number] => {
    let best = 0, ch = 0;
    for (let c = 0; c < 3; c++) {
      let lo = 255, hi = 0;
      for (let i = c; i < b.px.length; i += 3) { const v = b.px[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > best) { best = hi - lo; ch = c; }
    }
    return [best, ch];
  };

  while (boxes.length < count) {
    // Cut the box whose widest channel spans the most, weighted by size so tiny boxes aren't split first.
    let pick = -1, pickScore = 0, pickCh = 0;
    boxes.forEach((b, i) => {
      if (b.n < 2) return;
      const [s, ch] = spread(b);
      const score = s * Math.sqrt(b.n);
      if (s > 0 && score > pickScore) { pickScore = score; pick = i; pickCh = ch; }
    });
    if (pick < 0) break; // every box is a single color
    const b = boxes[pick];
    const idx = Array.from({ length: b.n }, (_, i) => i).sort((x, y) => b.px[x * 3 + pickCh] - b.px[y * 3 + pickCh]);
    // Cut at the boundary between two distinct values nearest the median, so one color never lands in both halves.
    const val = (k: number) => b.px[idx[k] * 3 + pickCh];
    const half = b.n >> 1;
    let up = half; while (up < b.n && val(up) === val(up - 1)) up++;
    let down = half; while (down > 0 && val(down) === val(down - 1)) down--;
    const mid = up >= b.n ? down : down <= 0 ? up : up - half <= half - down ? up : down;
    const take = (from: number, to: number): Box => {
      const px = new Uint8Array((to - from) * 3);
      for (let k = from; k < to; k++) px.set(b.px.subarray(idx[k] * 3, idx[k] * 3 + 3), (k - from) * 3);
      return { px, n: to - from };
    };
    boxes = [...boxes.slice(0, pick), take(0, mid), take(mid, b.n), ...boxes.slice(pick + 1)];
  }

  // Median cut balances pixel counts, so its boxes say little about coverage. Refine with a few
  // nearest-color passes (k-means seeded by the cut): each swatch becomes the mean of the pixels
  // closest to it, and its share is how much of the image those pixels cover.
  let centers = boxes.map((b) => {
    let r = 0, g = 0, bl = 0;
    for (let i = 0; i < b.px.length; i += 3) { r += b.px[i]; g += b.px[i + 1]; bl += b.px[i + 2]; }
    return [r / b.n, g / b.n, bl / b.n];
  });
  const all = Uint8Array.from(opaque);
  let counts = new Array(centers.length).fill(0);
  for (let pass = 0; pass < 4; pass++) {
    const sum = centers.map(() => [0, 0, 0]);
    counts = new Array(centers.length).fill(0);
    for (let i = 0; i < all.length; i += 3) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const dr = all[i] - centers[c][0], dg = all[i + 1] - centers[c][1], db = all[i + 2] - centers[c][2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) { bestD = d; best = c; }
      }
      sum[best][0] += all[i]; sum[best][1] += all[i + 1]; sum[best][2] += all[i + 2]; counts[best]++;
    }
    centers = centers.map((c, k) => (counts[k] ? [sum[k][0] / counts[k], sum[k][1] / counts[k], sum[k][2] / counts[k]] : c));
  }
  return centers
    .map((c, k) => ({ r: Math.round(c[0]), g: Math.round(c[1]), b: Math.round(c[2]), share: counts[k] / total }))
    .filter((s) => s.share > 0)
    .sort((a, b) => b.share - a.share);
}
