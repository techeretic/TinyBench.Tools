import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dropzone, ErrorText, Field, Fixed, Note, Panel, Row, Slider, Stack, Stat, StatGrid, downloadBlob, formatBytes } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/audio-trimmer';
import { encodeWav, fmtInput, fmtTime, maxPeak, parseTime, peaks } from '../../lib/media';

const t = messages('audio-trimmer', en);

interface Loaded { name: string; buf: AudioBuffer }

const css = (el: Element, v: string) => getComputedStyle(el).getPropertyValue(v).trim();

export default function AudioTrimmer() {
  const [audio, setAudio] = useState<Loaded | null>(null);
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const [startText, setStartText] = useState('0');
  const [endText, setEndText] = useState('0');
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [normalize, setNormalize] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [head, setHead] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const drag = useRef<number | null>(null);
  const raf = useRef(0);

  const dur = audio?.buf.duration ?? 0;
  const ac = () => (ctx.current ??= new AudioContext());

  useEffect(() => () => { stop(); ctx.current?.close(); }, []);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith('audio/') || x.type.startsWith('video/') || /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm|mp4)$/i.test(x.name));
    if (!f) { setError(t('notAudio')); return; }
    stop(); setError(''); setBusy(true);
    try {
      const buf = await ac().decodeAudioData(await f.arrayBuffer());
      setAudio({ name: f.name, buf });
      setRange(0, buf.duration);
    } catch { setError(t('unreadable')); }
    setBusy(false);
  };

  const setRange = (a: number, b: number) => {
    const s = Math.max(0, Math.min(a, b)), e = Math.min(audio?.buf.duration ?? b, Math.max(a, b));
    setSel([s, e]);
    setStartText(fmtInput(s));
    setEndText(fmtInput(e));
  };

  /* Waveform */
  useEffect(() => {
    const c = canvas.current;
    if (!c || !audio) return;
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight, dpr = devicePixelRatio || 1;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      const p = peaks(audio.buf, Math.max(1, Math.floor(w / 2)));
      const x0 = (sel[0] / dur) * w, x1 = (sel[1] / dur) * w;
      g.fillStyle = css(c, '--cat-soft');
      g.fillRect(x0, 0, Math.max(1, x1 - x0), h);
      const on = css(c, '--cat'), off = css(c, '--color-border-strong');
      for (let i = 0; i < p.length; i++) {
        const x = i * 2, bar = Math.max(1, p[i] * (h - 8));
        g.fillStyle = x >= x0 && x <= x1 ? on : off;
        g.fillRect(x, (h - bar) / 2, 1.5, bar);
      }
      g.fillStyle = css(c, '--color-text');
      for (const x of [x0, x1]) g.fillRect(Math.min(w - 2, Math.max(0, x - 1)), 0, 2, h);
      if (head != null) { g.fillStyle = css(c, '--color-danger') || on; g.fillRect((head / dur) * w, 0, 2, h); }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [audio, sel, head, dur]);

  const timeAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return Math.max(0, Math.min(dur, ((clientX - r.left) / r.width) * dur));
  };

  function stop() {
    cancelAnimationFrame(raf.current);
    try { src.current?.stop(); } catch { /* already stopped */ }
    src.current = null; setPlaying(false); setHead(null);
  }

  const play = () => {
    if (!audio) return;
    stop();
    const a = ac();
    const s = a.createBufferSource();
    s.buffer = audio.buf;
    const gain = a.createGain();
    const len = sel[1] - sel[0];
    const g = normalize ? Math.min(8, 0.98 / (maxPeak(audio.buf, sel[0], sel[1]) || 1)) : 1;
    const t0 = a.currentTime + 0.02;
    gain.gain.setValueAtTime(fadeIn ? 0 : g, t0);
    if (fadeIn) gain.gain.linearRampToValueAtTime(g, t0 + Math.min(fadeIn, len));
    if (fadeOut) { gain.gain.setValueAtTime(g, t0 + Math.max(0, len - fadeOut)); gain.gain.linearRampToValueAtTime(0, t0 + len); }
    s.connect(gain).connect(a.destination);
    s.start(t0, sel[0], len);
    s.onended = () => { if (src.current === s) stop(); };
    src.current = s; setPlaying(true);
    const tick = () => { setHead(sel[0] + Math.max(0, a.currentTime - t0)); raf.current = requestAnimationFrame(tick); };
    tick();
  };

  const exportWav = () => {
    if (!audio) return;
    const g = normalize ? Math.min(8, 0.98 / (maxPeak(audio.buf, sel[0], sel[1]) || 1)) : 1;
    const blob = encodeWav(audio.buf, sel[0], sel[1], fadeIn, fadeOut, g);
    downloadBlob(blob, t('file', { name: audio.name.replace(/\.[^.]+$/, '') }));
  };

  const len = sel[1] - sel[0];
  const wavBytes = audio ? 44 + Math.round(len * audio.buf.sampleRate) * audio.buf.numberOfChannels * 2 : 0;
  const commit = (which: 0 | 1, text: string) => {
    const v = parseTime(text);
    if (Number.isNaN(v)) { setRange(sel[0], sel[1]); return; }
    which === 0 ? setRange(v, sel[1]) : setRange(sel[0], v);
  };

  return (
    <Stack>
      <Dropzone accept="audio/*,video/*,.mp3,.wav,.ogg,.opus,.m4a,.aac,.flac,.webm" multiple={false} onFiles={load} sample="speech">
        {audio ? t.rich('loaded', MARKS, { name: audio.name, time: fmtTime(dur), channels: t(audio.buf.numberOfChannels === 1 ? 'mono' : 'stereo') }) : t.rich('drop', MARKS)}
      </Dropzone>
      {busy && <Note>{t('decoding')}</Note>}
      <ErrorText>{error}</ErrorText>
      {audio && (
        <Panel>
          <Stack>
            <canvas
              ref={canvas}
              className="at-wave"
              aria-label={t('waveform', { start: fmtTime(sel[0]), end: fmtTime(sel[1]) })}
              role="img"
              onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); const at = timeAt(e.clientX); drag.current = at; setRange(at, at); }}
              onPointerMove={(e) => { if (drag.current != null) setRange(drag.current, timeAt(e.clientX)); }}
              onPointerUp={(e) => { if (drag.current != null && Math.abs(timeAt(e.clientX) - drag.current) < dur / 500) setRange(0, dur); drag.current = null; }}
            />
            <Row>
              <Field label={t('start')} htmlFor="at-start"><input id="at-start" inputMode="decimal" value={startText} onChange={(e) => setStartText(e.target.value)} onBlur={(e) => commit(0, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit(0, (e.target as HTMLInputElement).value)} /></Field>
              <Field label={t('end')} htmlFor="at-end"><input id="at-end" inputMode="decimal" value={endText} onChange={(e) => setEndText(e.target.value)} onBlur={(e) => commit(1, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit(1, (e.target as HTMLInputElement).value)} /></Field>
              <Fixed><Button onClick={() => setRange(0, dur)}>{t('selectAll')}</Button></Fixed>
            </Row>
            <Row>
              <Slider id="at-fi" label={t('fadeIn')} unit=" s" min={0} max={5} step={0.1} value={fadeIn} onValue={setFadeIn} />
              <Slider id="at-fo" label={t('fadeOut')} unit=" s" min={0} max={5} step={0.1} value={fadeOut} onValue={setFadeOut} />
              <Checkbox atInput label={t('normalize')} checked={normalize} onChange={(e) => setNormalize(e.target.checked)} />
            </Row>
            <StatGrid>
              <Stat value={fmtTime(len)} label={t('selection')} />
              <Stat value={formatBytes(wavBytes)} label={t('wavSize')} />
            </StatGrid>
            <Row align="center">
              {playing ? <Button icon="stop" onClick={stop}>{t('stop')}</Button> : <Button icon="play" onClick={play} disabled={len <= 0}>{t('play')}</Button>}
              <Button variant="primary" icon="download" onClick={exportWav} disabled={len <= 0}>{tu('downloadAs', { format: 'WAV' })}</Button>
            </Row>
            <Note>{t('note')}</Note>
          </Stack>
        </Panel>
      )}
    </Stack>
  );
}
