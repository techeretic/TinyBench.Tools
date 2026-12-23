import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, CopyButton, Dropzone, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { assetUrl } from '../../config';
import { ORT_DIR, useModel, type ModelState } from '../../lib/ai-runtime';
import { LANGUAGES, RATE, shortTime, toMarkdown, toSrt, toText, toVtt, type Segment } from '../../lib/speech';
import { captureError, pickMime, stamp } from '../../lib/media';
import { fixed } from '../../lib/bytes';
import { MARKS, tu } from '../../components/ui';
import { errorText } from '../../i18n/error-text';
import { languageName as nameOf, messages } from '../../i18n';
import en from '../../i18n/en/transcribe-audio';
import aiModel from '../../i18n/en/ai-model';

const t = messages('transcribe-audio', en);
const tm = messages('ai-model', aiModel);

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
  catch { throw new Error(t('unreadable', { name: file.name })); }
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || t('untitled');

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
    if (!file) { setError(t('wrongType')); return; }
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
        choose([new File(chunks, `${t('recordingName', { time: stamp() })}.${ext}`, { type })]);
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
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || tm('notStarted'))); };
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

  const name = src ? baseName(src.file.name) : t('untitled');
  const busy = state === 'decoding' || state === 'starting' || state === 'running';
  const speed = elapsed > 0 && done > 0 ? done / elapsed : 0;

  return (
    <Stack>
      <Panel className="stack">
        <Segmented<Size>
          value={size}
          onChange={(s) => { picked.current = true; setSize(s); }}
          options={[{ value: 'fast', label: t('fast') }, { value: 'balanced', label: t('balanced') }, { value: 'accurate', label: t('accurate') }]}
        />
        <Note>{t(`${size}Note`)}</Note>
        <ModelPanel model={model} />
      </Panel>

      <Dropzone accept="audio/*,video/*" multiple={false} onFiles={choose} sample="speech">
        {src ? t.rich('dropAnother', MARKS, { name: src.file.name, size: formatBytes(src.file.size) }) : t.rich('drop', MARKS)}
      </Dropzone>
      {canRecord && (
        <Row align="center">
          {recording
            ? <Button variant="primary" icon="stop" onClick={stopRec}>{t('stopRecording')}</Button>
            : <Button icon="mic" disabled={busy} onClick={startRec}>{t('record')}</Button>}
          {recording && <Note aria-live="polite">{t('recording')}</Note>}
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
              <Field label={t('language')} htmlFor="tr-lang">
                <select id="tr-lang" value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="auto">{t('detect')}</option>
                  {LANGUAGES.map((c) => <option key={c} value={c}>{languageName(c)}</option>)}
                </select>
              </Field>
            </Fixed>
            <Fixed>
              <label>{t('output')}</label>
              <Segmented<Task> value={task} onChange={setTask} options={[{ value: 'transcribe', label: t('sameLanguage') }, { value: 'translate', label: t('toEnglish') }]} />
            </Fixed>
          </Row>
          <Row spaced>
            <Button variant="primary" icon="ai" disabled={busy || model.status !== 'ready'} onClick={run}>{t(state === 'done' ? 'again' : 'transcribe')}</Button>
            {state === 'running' && <Button onClick={cancel}>{tu('stop')}</Button>}
          </Row>
          {model.status !== 'ready' && <Note>{tm('needed')}</Note>}
          {busy && (
            <div className="stack" data-testid="tr-progress">
              <Meter value={duration ? done / duration : 0} label={t('progress')} />
              <Note aria-live="polite">
                {state === 'decoding' ? t('reading') : state === 'starting' ? tm('starting')
                  : speed ? t('transcribedSpeed', { done: shortTime(done), total: shortTime(duration), speed: fixed(speed, 1) }) : t('transcribed', { done: shortTime(done), total: shortTime(duration) })}
              </Note>
            </div>
          )}
        </Panel>
      )}

      {state === 'done' && segments.length === 0 && <Note data-testid="tr-empty">{t('none')}</Note>}
      {segments.length > 0 && (
        <Panel result className="stack" data-testid="tr-result">
          <Row spaced align="center">
            <Note>
              {detected && `${t(language === 'auto' ? 'heardDetected' : 'heard', { language: languageName(detected) })} `}
              {state === 'done' && `${t('finished', { seconds: fixed(elapsed, 0), speed: fixed(speed, 1) })} `}{t('clickLine')}
            </Note>
          </Row>
          <ol className="tr-lines" aria-label={t('transcript')}>
            {segments.map((s, i) => (
              <li key={i}>
                <button type="button" className={'tr-line' + (i === active ? ' active' : '')} onClick={() => seek(s)} aria-label={t('playFrom', { time: shortTime(s.start), text: s.text })}>
                  <span className="tr-time">{shortTime(s.start)}</span>
                  <span>{s.text}</span>
                </button>
              </li>
            ))}
          </ol>
          <Row>
            <CopyButton text={toText(segments)} label={t('copyText')} />
            <Button icon="download" onClick={() => downloadBlob(new Blob([toText(segments)], { type: 'text/plain' }), `${name}.txt`)}>{t('text')}</Button>
            <Button icon="download" onClick={() => downloadBlob(new Blob([toMarkdown(segments, name)], { type: 'text/markdown' }), `${name}.md`)}>Markdown</Button> {/* text-ok: a format’s name */}
            <Button icon="download" onClick={() => downloadBlob(new Blob([toSrt(segments)], { type: 'application/x-subrip' }), `${name}.srt`)}>{t('srt')}</Button>
            <Button icon="download" onClick={() => downloadBlob(new Blob([toVtt(segments)], { type: 'text/vtt' }), `${name}.vtt`)}>{t('vtt')}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
