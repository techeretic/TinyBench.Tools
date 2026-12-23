import { openInTool } from '../../lib/handoff';
import { toolsConfig } from '../../config';
import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, ErrorText, Field, IconButton, Meter, Note, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/voice-recorder';
import { captureError, encodeWav, fmtTime, pickMime, stamp } from '../../lib/media';

const t = messages('voice-recorder', en);

interface Take { id: number; name: string; blob: Blob; url: string; seconds: number; ext: string }
type State = 'idle' | 'recording' | 'paused';

export default function VoiceRecorder() {
  const [state, setState] = useState<State>('idle');
  const [takes, setTakes] = useState<Take[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [clean, setClean] = useState(true);
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const timer = useRef({ startedAt: 0, banked: 0, raf: 0 });
  const nextId = useRef(1);
  const starting = useRef(false); // waiting for the microphone prompt
  const gone = useRef(false); // left the page
  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  const listDevices = async () => {
    try { setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId)); } catch { /* ignore */ }
  };
  useEffect(() => {
    gone.current = false;
    if (supported) listDevices();
    return () => { gone.current = true; release(); takesRef.current.forEach((x) => URL.revokeObjectURL(x.url)); };
  }, []);
  const takesRef = useRef(takes);
  takesRef.current = takes;

  function release() {
    cancelAnimationFrame(timer.current.raf);
    stream.current?.getTracks().forEach((x) => x.stop());
    stream.current = null;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    setLevel(0);
  }

  const start = async () => {
    // A second click during the prompt would open a second stream that nothing stops.
    if (starting.current) return;
    starting.current = true;
    setError('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: clean, noiseSuppression: clean, autoGainControl: clean } });
      if (gone.current) { s.getTracks().forEach((t) => t.stop()); return; }
      stream.current = s;
      listDevices();
      const { mime, ext } = pickMime('audio');
      const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        const seconds = elapsedNow();
        const blob = new Blob(chunks, { type: r.mimeType || mime || 'audio/webm' });
        const id = nextId.current++;
        const name = t('take', { number: id });
        setTakes((all) => [{ id, name, blob, url: URL.createObjectURL(blob), seconds, ext }, ...all]);
        setStatus(t('saved', { name, time: fmtTime(seconds) }));
        release();
        setState('idle');
      };
      // Level meter
      const ac = new AudioContext();
      audioCtx.current = ac;
      const an = ac.createAnalyser();
      an.fftSize = 1024;
      ac.createMediaStreamSource(s).connect(an);
      const data = new Float32Array(an.fftSize);
      timer.current = { startedAt: performance.now(), banked: 0, raf: 0 };
      const tick = () => {
        an.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
        setElapsed(elapsedNow());
        timer.current.raf = requestAnimationFrame(tick);
      };
      r.start(250);
      rec.current = r;
      setState('recording'); setStatus(t('recording'));
      tick();
    } catch (e) { release(); setError(captureError(e, 'microphone')); }
    finally { starting.current = false; }
  };

  function elapsedNow() {
    const { banked, startedAt } = timer.current;
    return (banked + (startedAt ? performance.now() - startedAt : 0)) / 1000;
  }

  const pause = () => {
    rec.current?.pause();
    timer.current.banked += performance.now() - timer.current.startedAt;
    timer.current.startedAt = 0;
    setState('paused'); setStatus(t('paused'));
  };
  const resume = () => {
    rec.current?.resume();
    timer.current.startedAt = performance.now();
    setState('recording'); setStatus(t('recording'));
  };
  const stopRec = () => rec.current?.stop();

  const toWav = async (take: Take) => {
    const ac = new AudioContext();
    try { downloadBlob(encodeWav(await ac.decodeAudioData(await take.blob.arrayBuffer())), `${take.name.replace(/\s+/g, '-').toLowerCase()}-${stamp()}.wav`); }
    catch { setError(t('wavFailed')); }
    finally { ac.close(); }
  };

  if (!supported) return <ErrorText>{t('unsupported')}</ErrorText>;

  return (
    <Stack>
      <Panel>
        <Stack>
          <Row align="center">
            {state === 'idle' && <Button variant="primary" icon="mic" onClick={start}>{t('start')}</Button>}
            {state === 'recording' && <Button icon="pause" onClick={pause}>{t('pause')}</Button>}
            {state === 'paused' && <Button icon="play" onClick={resume}>{t('resume')}</Button>}
            {state !== 'idle' && <Button variant="primary" icon="stop" onClick={stopRec}>{t('stop')}</Button>}
            <span className={`vr-time${state === 'recording' ? ' live' : ''}`} aria-hidden="true">{fmtTime(elapsed)}</span>
          </Row>
          <div className="vr-meter" aria-hidden="true"><Meter value={state === 'recording' ? level : 0} label={t('level')} /></div>
          <p className="sr-only" role="status" aria-live="polite">{status}</p>
          {state === 'idle' && (
            <Row>
              {devices.length > 1 && (
                <Field label={t('microphone')} htmlFor="vr-dev">
                  <select id="vr-dev" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                    <option value="">{t('defaultMic')}</option>
                    {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || t('micNumber', { number: i + 1 })}</option>)}
                  </select>
                </Field>
              )}
              <Checkbox atInput label={t('clean')} checked={clean} onChange={(e) => setClean(e.target.checked)} />
            </Row>
          )}
        </Stack>
      </Panel>
      <ErrorText>{error}</ErrorText>
      {takes.length > 0 && (
        <Stack>
          <Note>{t('keep')}</Note>
          <ul className="vr-list">
            {takes.map((take) => (
              <li key={take.id} className="panel vr-take">
                <Row align="center">
                  <input aria-label={t('name')} className="vr-name" value={take.name} onChange={(e) => setTakes((all) => all.map((x) => (x.id === take.id ? { ...x, name: e.target.value } : x)))} />
                  <span className="note">{fmtTime(take.seconds)} · {formatBytes(take.blob.size)}</span>
                </Row>
                <audio controls src={take.url} aria-label={take.name} />
                <Row align="center">
                  <Button compact icon="download" onClick={() => downloadBlob(take.blob, `${take.name.replace(/\s+/g, '-').toLowerCase()}-${stamp()}.${take.ext}`)}>{tu('downloadAs', { format: `.${take.ext}` })}</Button>
                  <Button compact onClick={() => toWav(take)}>{tu('downloadAs', { format: '.wav' })}</Button>
                  <Button compact icon="ai" onClick={() => openInTool('transcribe-audio', toolsConfig().href({ tool: 'transcribe-audio' }), [new File([take.blob], `${take.name.replace(/\s+/g, '-').toLowerCase()}.${take.ext}`, { type: take.blob.type })])}>{t('transcribe')}</Button>
                  <Button compact icon="denoise" onClick={() => openInTool('noise-remover', toolsConfig().href({ tool: 'noise-remover' }), [new File([take.blob], `${take.name.replace(/\s+/g, '-').toLowerCase()}.${take.ext}`, { type: take.blob.type })])}>{t('removeNoise')}</Button>
                  <IconButton icon="trash" label={t('remove', { name: take.name })} onClick={() => { URL.revokeObjectURL(take.url); setTakes((all) => all.filter((x) => x.id !== take.id)); }} />
                </Row>
              </li>
            ))}
          </ul>
        </Stack>
      )}
      {takes.length === 0 && state === 'idle' && <Note>{t('note')}</Note>}
    </Stack>
  );
}
