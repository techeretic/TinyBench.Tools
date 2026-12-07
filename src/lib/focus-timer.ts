// Work/break interval timer. Pure functions of the wall clock: time left is always
// endsAt - now, so a throttled or sleeping tab never drifts.

export type Phase = 'work' | 'short' | 'long';
export interface Settings { work: number; short: number; long: number; every: number; autoStart: boolean; sound: boolean; notify: boolean }
export interface TimerState { phase: Phase; done: number; running: boolean; endsAt: number; left: number }

export const DEFAULTS: Settings = { work: 25, short: 5, long: 15, every: 4, autoStart: false, sound: true, notify: false };
export const PRESETS: { label: string; s: Pick<Settings, 'work' | 'short' | 'long' | 'every'> }[] = [
  { label: '25 / 5', s: { work: 25, short: 5, long: 15, every: 4 } },
  { label: '50 / 10', s: { work: 50, short: 10, long: 30, every: 3 } },
];
export const PHASE_NAME: Record<Phase, string> = { work: 'Focus', short: 'Short break', long: 'Long break' };

export const lengthOf = (p: Phase, s: Settings) => (p === 'work' ? s.work : p === 'short' ? s.short : s.long) * 60_000;

export const initial = (s: Settings): TimerState => ({ phase: 'work', done: 0, running: false, endsAt: 0, left: lengthOf('work', s) });

export const timeLeft = (t: TimerState, now: number) => (t.running ? Math.max(0, t.endsAt - now) : t.left);

export const start = (t: TimerState, now: number): TimerState => (t.running ? t : { ...t, running: true, endsAt: now + t.left });
export const pause = (t: TimerState, now: number): TimerState => (t.running ? { ...t, running: false, left: Math.max(0, t.endsAt - now) } : t);

/** The phase after this one, starting at `at` if it should run. */
export function advance(t: TimerState, s: Settings, at: number, run: boolean): TimerState {
  const done = t.phase === 'work' ? t.done + 1 : t.done;
  const phase: Phase = t.phase !== 'work' ? 'work' : done % s.every === 0 ? 'long' : 'short';
  const len = lengthOf(phase, s);
  return { phase, done, running: run, endsAt: run ? at + len : 0, left: len };
}

/**
 * Bring the timer up to `now`: every phase that has ended moves on. With auto-start the
 * next phase begins exactly when the last one ended (so hours in a background tab are
 * replayed correctly); without it the timer stops at the start of the next phase.
 * Returns the new state and the phases that ended, oldest first.
 */
export function catchUp(t: TimerState, s: Settings, now: number): { t: TimerState; ended: Phase[] } {
  const ended: Phase[] = [];
  let cur = t;
  for (let i = 0; cur.running && now >= cur.endsAt && i < 1000; i++) {
    ended.push(cur.phase);
    cur = advance(cur, s, cur.endsAt, s.autoStart);
  }
  return { t: cur, ended };
}

/** Which round of the cycle this is, 1-based (round N of `every`). */
export const roundOf = (t: TimerState, s: Settings) => (t.phase === 'work' ? (t.done % s.every) + 1 : ((t.done - 1) % s.every) + 1);

export function fmt(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm.padStart(2, '0')}:${ss}`;
}

export function clampSettings(s: Partial<Settings>): Settings {
  const n = (v: unknown, lo: number, hi: number, d: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  return {
    work: n(s.work, 1, 240, DEFAULTS.work),
    short: n(s.short, 1, 120, DEFAULTS.short),
    long: n(s.long, 1, 240, DEFAULTS.long),
    every: n(s.every, 1, 12, DEFAULTS.every),
    autoStart: typeof s.autoStart === 'boolean' ? s.autoStart : DEFAULTS.autoStart,
    sound: typeof s.sound === 'boolean' ? s.sound : DEFAULTS.sound,
    notify: typeof s.notify === 'boolean' ? s.notify : DEFAULTS.notify,
  };
}
