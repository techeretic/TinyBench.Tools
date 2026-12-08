// Noise Remover (TOOL-119): removes background noise (fans, hum, keyboards, traffic) from voice
// recordings and from a video's sound. Standard uses RNNoise, bundled, with no download; Studio
// uses a stronger deep filtering model (8.6 MB, downloaded once). Strength mixes a little of the
// original back in; loudness can be normalized to −16 LUFS for podcasts. Video keeps its picture
// untouched and gets the cleaned sound.
import { useEffect, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Meter, Note, Panel, Row, Segmented, Slider, Stack, downloadBlob } from '../../components/ds';
import { assetUrl, toolsConfig } from '../../config';
import { ORT_DIR, useModel } from '../../lib/ai-runtime';
import { RATE } from '../../lib/denoise';
import { openInTool } from '../../lib/handoff';
import { VIDEO_ACCEPT, convert, loadMedia, outName, probe, sameContainer, type AudioFormat } from '../../lib/video';

const STUDIO = 'denoise-studio-v1';
type Engine = 'standard' | 'studio';
type Fmt = AudioFormat | 'video';

interface Source { file: File; audio: Float32Array; video: boolean; url: string }
interface Result { audio: Float32Array; url: string; before: number; after: number; limited: boolean; seconds: number; engine: Engine }

/** Any audio or video file → 48 kHz mono samples (the browser decodes and resamples). */
async function decode(file: File): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  let buf: AudioBuffer;
  try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error(`This browser couldn’t read the sound in ${file.name}. Try MP3, M4A, WAV, WebM or MP4.`); }
  if (buf.numberOfChannels === 1) return buf.getChannelData(0).slice();
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels; }
  return out;
}

/** 48 kHz mono samples → a 16-bit WAV file. */
function wav(x: Float32Array): Blob {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2));
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVE'); s(12, 'fmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true);
  b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true);
  return new Blob([b.buffer], { type: 'audio/wav' });
}

/** Draws a waveform (peaks per pixel column) of `x` into the canvas, and `ghost` faintly behind it. */
function drawWave(c: HTMLCanvasElement, x: Float32Array, ghost?: Float32Array) {
  const w = (c.width = c.clientWidth * devicePixelRatio || 600), h = (c.height = 80 * devicePixelRatio);
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  const css = getComputedStyle(c);
  const bars = (a: Float32Array, color: string) => {
    g.fillStyle = color;
    const per = Math.max(1, Math.floor(a.length / w));
    for (let px = 0; px < w; px++) {
      let p = 0;
      for (let i = px * per, e = Math.min(a.length, i + per); i < e; i += 4) p = Math.max(p, Math.abs(a[i]));
      const bh = Math.max(1, p * h);
      g.fillRect(px, (h - bh) / 2, 1, bh);
    }
  };
  if (ghost) bars(ghost, css.getPropertyValue('--line') || '#ccc');
  bars(x, css.getPropertyValue('--accent') || '#c2185b');
}

const fmtLufs = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} LUFS` : 'silent');

export default function NoiseRemover() {
  const model = useModel(STUDIO);
  const [engine, setEngine] = useState<Engine>('standard');
  const [src, setSrc] = useState<Source | null>(null);
  const [strength, setStrength] = useState(90);
  const [normalize, setNormalize] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [fmt, setFmt] = useState<Fmt>('wav');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);
  const player = useRef<HTMLAudioElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src.url); }, [src]);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);
  useEffect(() => { if (wave.current && src) drawWave(wave.current, result && !showOriginal ? result.audio : src.audio, result && !showOriginal ? src.audio : undefined); }, [src, result, showOriginal]);

  const open = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setResult(null); setShowOriginal(false);
    setBusy('Reading the sound…');
    try {
      const video = f.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv)$/i.test(f.name) && !f.type.startsWith('audio/');
      const audio = await decode(f);
      setSrc({ file: f, audio, video, url: URL.createObjectURL(f) });
      setFmt(video ? 'video' : 'wav');
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const run = () => {
    if (!src) return;
    setError(''); setProgress(0);
    setBusy(engine === 'studio' ? 'Removing noise (studio)…' : 'Removing noise…');
    const t0 = performance.now();
    worker.current ??= new Worker(new URL('../../lib/denoise.worker.ts', import.meta.url), { type: 'module' });
    const w = worker.current;
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') setProgress(m.done);
      else if (m.type === 'done') {
        const audio = m.audio as Float32Array;
        setResult({ audio, url: URL.createObjectURL(wav(audio)), before: m.before, after: m.after, limited: m.limited, seconds: (performance.now() - t0) / 1000, engine });
        setShowOriginal(false); setBusy('');
      } else if (m.type === 'error') {
        setError(`Couldn’t remove the noise: ${m.error}`); setBusy('');
        w.terminate(); worker.current = null;
      }
    };
    const audio = src.audio.slice();
    w.postMessage({ type: 'run', engine, audio, strength, normalize, id: model.spec.id, file: model.spec.files[0].path, ortBase: new URL(assetUrl(ORT_DIR), location.href).href }, [audio.buffer]);
  };

  // Before/after keeps the playback position.
  const toggle = () => {
    const p = player.current, t = p?.currentTime ?? 0, playing = p && !p.paused;
    setShowOriginal((s) => !s);
    requestAnimationFrame(() => { if (p) { p.currentTime = t; if (playing) void p.play(); } });
  };

  const base = src?.file.name.replace(/\.[^.]+$/, '') || 'audio';
  const save = async () => {
    if (!src || !result) return;
    if (fmt === 'wav') return downloadBlob(wav(result.audio), `${base}-clean.wav`);
    setBusy('Saving…'); setProgress(0);
    try {
      if (fmt === 'video') {
        const info = await probe(src.file);
        const kind = sameContainer(info, src.file.name);
        const clean = result.audio;
        const { AudioSample } = await loadMedia();
        const { blob } = await convert(src.file, kind, {
          audio: {
            numberOfChannels: 1, sampleRate: RATE, forceTranscode: true,
            process: (s) => {
              const a = Math.round(s.timestamp * RATE), n = s.numberOfFrames;
              const data = new Float32Array(n);
              data.set(clean.subarray(Math.max(0, a), Math.max(0, Math.min(clean.length, a + n))), Math.max(0, -a));
              const out = new AudioSample({ data, format: 'f32', numberOfChannels: 1, sampleRate: RATE, timestamp: s.timestamp });
              s.close();
              return out;
            },
          },
        }, { onProgress: setProgress });
        downloadBlob(blob, outName(src.file.name, '-clean', kind));
      } else {
        const { blob } = await convert(wav(result.audio), fmt, { audio: { bitrate: fmt === 'mp3' ? 128_000 : 160_000 } }, { onProgress: setProgress });
        downloadBlob(blob, `${base}-clean.${fmt}`);
      }
    } catch (e) { setError(`Couldn’t save: ${(e as Error).message}`); }
    setBusy('');
  };

  const ready = engine === 'standard' || model.status === 'ready';
  return (
    <Stack>
      <Panel className="stack">
        <div>
          <label>Quality</label>
          <Segmented<Engine> label="Quality" value={engine} onChange={(v) => { setEngine(v); setResult(null); }} options={[{ value: 'standard', label: 'Standard' }, { value: 'studio', label: 'Studio' }]} />
        </div>
        {engine === 'standard'
          ? <Note className="muted small">Standard is quick and needs no download. Studio removes more noise with fewer artifacts, with a small model downloaded once.</Note>
          : <ModelPanel model={model} />}
      </Panel>
      <Dropzone accept={`audio/*,${VIDEO_ACCEPT}`} multiple={false} onFiles={open}>
        {src ? <>{src.file.name}: drop another, or <u>browse</u></> : <>Drop a recording or a video, or <u>browse</u></>}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {src && (
        <>
          <Row align="end">
            <Slider id="nr-strength" label="Strength" unit="%" min={0} max={100} value={strength} onValue={setStrength} />
            <Checkbox label="Normalize loudness to −16 LUFS (podcasts)" checked={normalize} onChange={(e) => setNormalize(e.currentTarget.checked)} />
            <Button variant="primary" icon="ai" onClick={run} disabled={!!busy || !ready}>Remove noise</Button>
          </Row>
          {!ready && <Note>Download the studio model above, or choose Standard.</Note>}
          {busy && <><Note className="muted small" aria-live="polite" data-testid="nr-info">{busy}</Note><Meter value={progress} label={busy} /></>}
          <canvas ref={wave} className="nr-wave" role="img" aria-label={result && !showOriginal ? 'Waveform of the cleaned sound, over the original' : 'Waveform of the original sound'} />
          <audio ref={player} controls src={result && !showOriginal ? result.url : src.url} aria-label={result && !showOriginal ? 'Cleaned sound' : 'Original sound'} />
          {result && (
            <>
              <Note className="muted small" data-testid="nr-done">
                Cleaned {(src.audio.length / RATE).toFixed(1)} s of sound in {result.seconds.toFixed(1)} s, on this device. Loudness {fmtLufs(result.before)} → {fmtLufs(result.after)}.
                {result.limited && ' Loudness was held lower so the peaks don’t clip.'}
              </Note>
              <Row align="end">
                <Button aria-pressed={showOriginal} onClick={toggle}>{showOriginal ? 'Hear cleaned' : 'Hear original'}</Button>
                <Segmented<Fmt> label="Format" value={fmt} onChange={setFmt} options={[...(src.video ? [{ value: 'video' as Fmt, label: 'Video' }] : []), { value: 'wav', label: 'WAV' }, { value: 'mp3', label: 'MP3' }, { value: 'm4a', label: 'M4A' }]} />
                <Button variant="primary" icon="download" onClick={save} disabled={!!busy}>Download</Button>
                <Button icon="ai" onClick={() => openInTool('transcribe-audio', toolsConfig().href({ tool: 'transcribe-audio' }), [new File([wav(result.audio)], `${base}-clean.wav`, { type: 'audio/wav' })])}>Transcribe</Button>
              </Row>
            </>
          )}
        </>
      )}
      <Note className="muted small">Standard: an open recurrent noise suppressor (BSD-3-Clause). Studio: an open deep filtering model (MIT). Both run on this device; your audio never leaves it.</Note>
    </Stack>
  );
}
