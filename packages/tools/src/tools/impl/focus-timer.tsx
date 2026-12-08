import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Chip, Chips, Meter, Note, Panel, Row, Stack } from '../../components/ds';
import { DEFAULTS, PHASE_NAME, PRESETS, advance, catchUp, clampSettings, fmt, initial, lengthOf, pause, roundOf, start, timeLeft, type Phase, type Settings, type TimerState } from '../../lib/focus-timer';

const KEY = 'pa:focus-timer';
const load = (): Settings => { try { return clampSettings(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return DEFAULTS; } };

const NEXT_TEXT: Record<Phase, string> = { work: 'Time to focus.', short: 'Time for a short break.', long: 'Time for a long break.' };

export default function FocusTimer() {
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [t, setT] = useState<TimerState>(() => initial(DEFAULTS));
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [announce, setAnnounce] = useState('');
  const [notifyMsg, setNotifyMsg] = useState('');
  const audio = useRef<AudioContext | null>(null);
  const title = useRef('');
  const loaded = useRef(false);

  // Settings from this browser (after mount, so the page renders the same on the server).
  useEffect(() => { const saved = load(); setS(saved); setT(initial(saved)); loaded.current = true; }, []);
  useEffect(() => { if (loaded.current) localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);

  const chime = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.55);
    });
  }, []);

  const signal = useCallback((next: TimerState) => {
    const text = `${NEXT_TEXT[next.phase]}${next.running ? '' : ' Press Start when you’re ready.'}`;
    setAnnounce(text);
    if (s.sound) chime();
    if (s.notify && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(PHASE_NAME[next.phase], { body: text, tag: 'focus-timer', silent: s.sound }); } catch { /* some browsers only allow notifications from a service worker */ }
    }
  }, [s.sound, s.notify, chime]);

  // Tick from the clock, not by counting: correct even after the tab was asleep.
  useEffect(() => {
    if (!t.running) return;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      setT((cur) => {
        const r = catchUp(cur, s, n);
        if (r.ended.length) queueMicrotask(() => signal(r.t));
        return r.ended.length ? r.t : cur;
      });
    };
    tick();
    const id = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [t.running, s, signal]);

  const left = timeLeft(t, now);
  const total = lengthOf(t.phase, s);
  const active = t.running || left < total;

  // Time left in the tab title while a session is under way.
  useEffect(() => {
    if (!title.current) title.current = document.title;
    if (active) document.title = `${fmt(left)} · ${PHASE_NAME[t.phase]}${t.running ? '' : ' (paused)'}`;
    else document.title = title.current;
  }, [active, left, t.phase, t.running]);
  useEffect(() => () => { if (title.current) document.title = title.current; }, []);

  const onStart = () => {
    try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* no audio */ }
    const n = Date.now(); setNow(n); setT((cur) => start(cur, n));
  };
  const onPause = () => { const n = Date.now(); setNow(n); setT((cur) => pause(cur, n)); };
  const onSkip = () => { const n = Date.now(); setNow(n); setT((cur) => advance(cur, s, n, cur.running)); setAnnounce(''); };
  const onReset = () => { setT(initial(s)); setAnnounce(''); };

  // Space starts and pauses, unless you're typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, button, [contenteditable]')) return;
      e.preventDefault();
      if (t.running) onPause(); else onStart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const apply = (patch: Partial<Settings>) => {
    const next = clampSettings({ ...s, ...patch });
    setS(next);
    // A phase that hasn't started yet takes the new length straight away.
    setT((cur) => (!cur.running && cur.left === lengthOf(cur.phase, s) ? { ...cur, left: lengthOf(cur.phase, next) } : cur));
  };

  const num = (k: 'work' | 'short' | 'long' | 'every', label: string, unit: string) => (
    <div className="ft-field">
      <label htmlFor={`ft-${k}`}>{label}</label>
      <div className="ft-num">
        <input
          id={`ft-${k}`} type="number" inputMode="numeric" min={1} max={k === 'every' ? 12 : 240}
          value={draft[k] ?? String(s[k])}
          onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
          onBlur={() => { if (draft[k] !== undefined) { apply({ [k]: draft[k] }); setDraft(({ [k]: _, ...rest }) => rest); } }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
        <span className="muted">{unit}</span>
      </div>
    </div>
  );

  const toggleNotify = async (on: boolean) => {
    setNotifyMsg('');
    if (!on) { apply({ notify: false }); return; }
    if (!('Notification' in window)) { setNotifyMsg('This browser doesn’t support notifications.'); return; }
    // Ask unless already granted: a blocked site gets 'denied' back at once, without a prompt.
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p === 'granted') apply({ notify: true });
    else setNotifyMsg('Notifications are blocked for this site. Allow them in the browser’s site settings to use this.');
  };

  const preset = PRESETS.find((p) => p.s.work === s.work && p.s.short === s.short && p.s.long === s.long && p.s.every === s.every);

  return (
    <Stack>
      <Panel className={`ft-face ft-${t.phase}`}>
        <div className="ft-phase" data-testid="ft-phase">{PHASE_NAME[t.phase]}</div>
        <div className="ft-time" role="timer" aria-label={`${fmt(left)} left`} data-testid="ft-time">{fmt(left)}</div>
        <Meter value={1 - left / total} color="var(--ft-accent)" label="Time elapsed" />
        <div className="ft-round muted" data-testid="ft-round">Round {roundOf(t, s)} of {s.every} · {t.done} {t.done === 1 ? 'session' : 'sessions'} done</div>
        <Row align="center" className="ft-controls">
          {t.running
            ? <Button variant="primary" onClick={onPause}>Pause</Button>
            : <Button variant="primary" onClick={onStart}>{left < total ? 'Resume' : 'Start'}</Button>}
          <Button onClick={onSkip}>Skip</Button>
          <Button variant="ghost" onClick={onReset} disabled={!active && t.done === 0 && t.phase === 'work'}>Reset</Button>
        </Row>
        <p className="ft-announce" role="status" aria-live="polite" data-testid="ft-announce">{announce}</p>
      </Panel>

      <Panel>
        <Row align="center">
          <span className="muted shrink">Presets</span>
          <Chips>{PRESETS.map((p) => <Chip key={p.label} aria-pressed={preset === p} onClick={() => { setDraft({}); apply(p.s); }}>{p.label}</Chip>)}</Chips>
        </Row>
        <div className="ft-grid u-mt-6">
          {num('work', 'Focus', 'min')}
          {num('short', 'Short break', 'min')}
          {num('long', 'Long break', 'min')}
          {num('every', 'Long break every', 'rounds')}
        </div>
        <div className="ft-opts u-mt-6">
          <Checkbox label="Start the next phase automatically" checked={s.autoStart} onChange={(e) => apply({ autoStart: e.target.checked })} />
          <Checkbox label="Play a sound at each change" checked={s.sound} onChange={(e) => apply({ sound: e.target.checked })} />
          <Checkbox label="Show a desktop notification" checked={s.notify} onChange={(e) => void toggleNotify(e.target.checked)} />
        </div>
        {notifyMsg && <Note>{notifyMsg}</Note>}
      </Panel>

      <Note>Time is kept from the clock, so it stays right in a background tab or after your computer sleeps. Settings are remembered in this browser. Press Space to start or pause.</Note>
    </Stack>
  );
}
