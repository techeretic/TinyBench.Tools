const COLORS = ['#22d3ee', '#4f46e5', '#dc2626', '#f59e0b', '#15803d', '#db2777'];

export const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A short confetti burst from the center of an element. Skipped for reduced motion. */
export function confettiFrom(el: Element | null, count = 22) {
  if (!el || prefersReducedMotion()) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const seed = Math.random() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'confetti';
    const a = seed + (i / count) * Math.PI * 2;
    const dist = 80 + Math.random() * 90;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.background = COLORS[i % COLORS.length];
    if (i % 3 === 0) { p.style.width = '6px'; p.style.height = '6px'; }
    p.style.setProperty('--dx', `${Math.round(Math.cos(a) * dist)}px`);
    p.style.setProperty('--dy', `${Math.round(Math.sin(a) * dist - 50)}px`);
    p.style.setProperty('--r', `${Math.round(Math.random() * 540)}deg`);
    p.style.animationDelay = `${(i % 4) * 25}ms`;
    document.body.appendChild(p);
    p.addEventListener('animationend', () => p.remove());
  }
}

/** Animate a number from `from` to `to`, calling `onFrame` with each value. Returns a cancel function. */
export function countTo(from: number, to: number, onFrame: (v: number) => void, ms = 900) {
  if (prefersReducedMotion()) { onFrame(to); return () => {}; }
  const start = performance.now();
  let raf = 0;
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const k = 1 - Math.pow(1 - t, 3);
    onFrame(from + (to - from) * k);
    if (t < 1) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
