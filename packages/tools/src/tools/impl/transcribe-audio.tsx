import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, CopyButton, Dropzone, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { assetUrl } from '../../config';
import { ORT_DIR, useModel, type ModelState } from '../../lib/ai-runtime';
import { LANGUAGES, RATE, shortTime, toMarkdown, toSrt, toText, toVtt, type Segment } from '../../lib/speech';
import { captureError, pickMime, stamp } from '../../lib/media';
import { errorText } from '../../i18n/error-text';
import { languageName as nameOf } from '../../i18n';

/** "jw" is the models' code for Javanese. */
const languageName = (code: string) => nameOf(code === 'jw' ? 'jv' : code);

type Size = 'fast' | 'balanced' | 'accurate';
type Task = 'transcribe' | 'translate';
const MODELS: Record<Size, string> = { fast: 'speech-fast-v1', balanced: 'speech-balanced-v1', accurate: 'speech-accurate-v1' };

interface Source { file: File; url: string; video: boolean }

/** Any audio or video file → 16 kHz mono samples. The browser decodes and resamples it. */
async function decode(file: File): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  let buf: AudioBuffer;
  try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error(`This browser couldn’t read the audio in ${file.name}. Try another format (MP3, M4A, WAV, WebM or MP4 usually work).`); }
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'transcript';

export default function TranscribeAudio() {
  const fast = useModel(MODELS.fast);
  const balanced = useModel(MODELS.balanced);
  const accurate = useModel(MODELS.accurate);
  const byId: Record<Size, ModelState> = { fast, balanced, accurate };
  const [size, setSize] = useState<Size>('fast');
  const picked = useRef(false);
  // Default to the most accurate model already downloaded; never start a big download by default.
  useEffect(() => {
    if (picked.current) return;
    if (accurate.status === 'ready') setSize('accurate');
    else if (balanced.status === 'ready') setSize('balanced');
  }, [accurate.status, balanced.status]);
  const model = byId[size];

  const [language, setLanguage] = useState('auto');
  const [task, setTask] = useState<Task>('transcribe');
  const [src, setSrc] = useState<Source | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [detected, setDetected] = useState('');
  const [state, setState] = useState<'idle' | 'decoding' | 'starting' | 'running' | 'done'>('idle');
  const [done, setDone] = useState(0);
  const [duration, setDuration] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [now, setNow] = useState(-1);

  const worker = useRef<{ w: Worker; id: string } | null>(null);
  const media = useRef<HTMLMediaElement | null>(null);
  useEffect(() => () => worker.current?.w.terminate(), []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src.url); }, [src]);

  const choose = (files: File[]) => {
    const file = files.find((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|mp4|mov|mkv)$/i.test(f.name));
    if (!file) { setError('Choose an audio or video file.'); return; }
    setError(''); setSegments([]); setDetected(''); setState('idle'); setDone(0);
    setSrc({ file, url: URL.createObjectURL(file), video: file.type.startsWith('video/') || /\.(mp4|mov|mkv)$/i.test(file.name) });
  };

  // ---- Recording from the microphone ----
  const rec = useRef<{ r: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null>(null);
  const [recording, setRecording] = useState(false);
  const canRecord = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  const starting = useRef(false); // waiting for the microphone prompt
  const gone = useRef(false); // left the page
  const startRec = async () => {
    // A second click during the prompt would open a second stream that nothing stops.
    if (starting.current) return;
    starting.current = true;
    setError('');
    let stream: MediaStream | undefined;
    const off = () => stream?.getTracks().forEach((t) => t.stop());
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (gone.current) { off(); return; }
      const { mime, ext } = pickMime('audio');
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        off();
        const type = r.mimeType || mime || 'audio/webm';
        choose([new File(chunks, `recording-${stamp()}.${ext}`, { type })]);
      };
      r.start();
      rec.current = { r, stream, chunks };
      setRecording(true);
    } catch (e) { off(); setError(captureError(e, 'microphone')); }
    finally { starting.current = false; }
  };
  const stopRec = () => { rec.current?.r.stop(); rec.current = null; setRecording(false); };
  useEffect(() => { gone.current = false; return () => { gone.current = true; rec.current?.stream.getTracks().forEach((t) => t.stop()); }; }, []);

  const open = (id: string) => new Promise<Worker>((resolve, reject) => {
    if (worker.current?.id === id) return resolve(worker.current.w);
    worker.current?.w.terminate();
    const w = new Worker(new URL('../../lib/speech.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      if (e.data.type === 'opened') { worker.current = { w, id }; resolve(w); }
      else if (e.data.type === 'error') { w.terminate(); reject(new Error(errorText(e.data.error))); }
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'The model could not start.')); };
    w.postMessage({ type: 'open', id, backend: model.backend ?? 'wasm', ortBase: new URL(assetUrl(ORT_DIR), location.href).href });
  });

  const run = async () => {
    if (!src) return;
    setError(''); setSegments([]); setDetected(''); setDone(0);
    try {
      setState('decoding');
      const audio = await decode(src.file);
      setDuration(audio.length / RATE);
      setState('starting');
      const w = await open(model.spec.id);
      setState('running');
      const t0 = performance.now();
      await new Promise<void>((resolve, reject) => {
        w.onmessage = (e) => {
          const d = e.data;
          setElapsed((performance.now() - t0) / 1000);
          if (d.type === 'language') setDetected(d.code);
          else if (d.type === 'segments') { setSegments((cur) => [...cur, ...d.segments]); setDone(d.done); }
          else if (d.type === 'finished' || d.type === 'cancelled') resolve();
          else if (d.type === 'error') reject(new Error(errorText(d.error)));
        };
        w.postMessage({ type: 'run', audio, language: language === 'auto' ? null : language, task }, [audio.buffer]);
      });
      setState('done');
    } catch (e) {
      setError((e as Error).message);
      setState('idle');
    }
  };
  const cancel = () => worker.current?.w.postMessage({ type: 'cancel' });

  const seek = (s: Segment) => {
    const m = media.current;
    if (!m) return;
    m.currentTime = s.start;
    m.play().catch(() => {});
  };
  const active = useMemo(() => segments.findIndex((s) => now >= s.start && now < s.end), [segments, now]);

  const name = src ? baseName(src.file.name) : 'transcript';
  const busy = state === 'decoding' || state === 'starting' || state === 'running';
  const speed = elapsed > 0 && done > 0 ? done / elapsed : 0;

  return (
    <Stack>
      <Panel className="stack">
        <Segmented<Size>
          value={size}
          onChange={(s) => { picked.current = true; setSize(s); }}
          options={[{ value: 'fast', label: 'Fast' }, { value: 'balanced', label: 'Balanced' }, { value: 'accurate', label: 'Accurate' }]}
        />
        <Note>{{
          fast: 'Quickest and smallest. Good for clear speech in common languages.',
          balanced: 'Noticeably more accurate, still faster than the audio plays on most computers.',
          accurate: 'Best for names, accents, noisy rooms and less common languages. Slower; a desktop computer is best.',
        }[size]}</Note>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="audio/*,video/*" multiple={false} onFiles={choose} sample="speech">
        {src ? <>{src.file.name} ({formatBytes(src.file.size)}): drop another, or <u>browse</u></> : <>Drop an audio or video file, or <u>browse</u></>}
      </Dropzone>
      {canRecord && (
        <Row align="center">
          {recording
            ? <Button variant="primary" icon="stop" onClick={stopRec}>Stop recording</Button>
            : <Button icon="mic" disabled={busy} onClick={startRec}>Record from the microphone</Button>}
          {recording && <Note aria-live="polite">Recording… press Stop when you’re done.</Note>}
        </Row>
      )}
      {error && <ErrorText>{error}</ErrorText>}

      {src && (
        <Panel className="stack">
          {src.video
            ? <video ref={(el) => { media.current = el; }} className="tr-media tr-video" src={src.url} controls preload="metadata" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} />
            : <audio ref={(el) => { media.current = el; }} className="tr-media" src={src.url} controls preload="metadata" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} />}
          <Row>
            <Fixed width={240}>
              <Field label="Language" htmlFor="tr-lang">
                <select id="tr-lang" value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="auto">Detect automatically</option>
                  {LANGUAGES.map((c) => <option key={c} value={c}>{languageName(c)}</option>)}
                </select>
              </Field>
            </Fixed>
            <Fixed>
              <label>Output</label>
              <Segmented<Task> value={task} onChange={setTask} options={[{ value: 'transcribe', label: 'Same language' }, { value: 'translate', label: 'Translate to English' }]} />
            </Fixed>
          </Row>
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={busy || model.status !== 'ready'} onClick={run}>{state === 'done' ? 'Transcribe again' : 'Transcribe'}</Button>
            {state === 'running' && <Button onClick={cancel}>Stop</Button>}
          </Row>
          {model.status !== 'ready' && <Note>Download the model above first.</Note>}
          {busy && (
            <div className="stack" data-testid="tr-progress">
              <Meter value={duration ? done / duration : 0} label="Transcription progress" />
              <Note aria-live="polite">
                {state === 'decoding' ? 'Reading the audio…' : state === 'starting' ? 'Starting the model…'
                  : `Transcribed ${shortTime(done)} of ${shortTime(duration)}${speed ? ` · ${speed.toFixed(1)}× real time` : ''}`}
              </Note>
            </div>
          )}
        </Panel>
      )}

      {state === 'done' && segments.length === 0 && <Note data-testid="tr-empty">No speech found in this recording.</Note>}
      {segments.length > 0 && (
        <Panel result className="stack" data-testid="tr-result">
          <Row spaced align="center">
            <Note>
              {detected && <>Language: {languageName(detected)}{language === 'auto' ? ' (detected)' : ''}. </>}
              {state === 'done' && `Done in ${elapsed.toFixed(0)} s (${speed.toFixed(1)}× real time).`} Click a line to play from there.
            </Note>
          </Row>
          <ol className="tr-lines" aria-label="Transcript">
            {segments.map((s, i) => (
              <li key={i}>
                <button type="button" className={'tr-line' + (i === active ? ' active' : '')} onClick={() => seek(s)} aria-label={`Play from ${shortTime(s.start)}: ${s.text}`}>
                  <span className="tr-time">{shortTime(s.start)}</span>
                  <span>{s.text}</span>
                </button>
              </li>
            ))}
          </ol>
          <Row>
            <CopyButton text={toText(segments)} label="Copy text" />
            <Button icon="download" onClick={() => downloadBlob(new Blob([toText(segments)], { type: 'text/plain' }), `${name}.txt`)}>Text</Button>
            <Button icon="download" onClick={() => downloadBlob(new Blob([toMarkdown(segments, name)], { type: 'text/markdown' }), `${name}.md`)}>Markdown</Button>
            <Button icon="download" onClick={() => downloadBlob(new Blob([toSrt(segments)], { type: 'application/x-subrip' }), `${name}.srt`)}>SRT subtitles</Button>
            <Button icon="download" onClick={() => downloadBlob(new Blob([toVtt(segments)], { type: 'text/vtt' }), `${name}.vtt`)}>VTT subtitles</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
