import { openInTool } from '../../lib/handoff';
import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, ErrorText, Note, Panel, Row, Stack, Stat, StatGrid, downloadBlob, formatBytes } from '../../components/ds';
import { captureError, fmtTime, pickMime, stamp } from '../../lib/media';
import { toolsConfig } from '../../config';

interface Result { blob: Blob; url: string; seconds: number; ext: string }

export default function ScreenRecorder() {
  const [recording, setRecording] = useState(false);
  const [withAudio, setWithAudio] = useState(true);
  const [withMic, setWithMic] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const streams = useRef<MediaStream[]>([]);
  const ctx = useRef<AudioContext | null>(null);
  const tick = useRef<ReturnType<typeof setInterval>>(undefined);
  const starting = useRef(false); // waiting for the browser's prompts
  const gone = useRef(false); // left the page
  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== 'undefined';

  useEffect(() => { gone.current = false; return () => { gone.current = true; release(); }; }, []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  function release() {
    clearInterval(tick.current);
    streams.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streams.current = [];
    ctx.current?.close().catch(() => {});
    ctx.current = null;
  }

  const start = async () => {
    // A second click during the prompts would open streams that nothing stops.
    if (starting.current) return;
    starting.current = true;
    setError('');
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: withAudio });
      streams.current.push(screen);
      if (gone.current) { release(); return; }
      let mic: MediaStream | null = null;
      if (withMic) {
        try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); streams.current.push(mic); }
        catch (e) { setError(captureError(e, 'microphone') + ' Recording without it.'); }
        if (gone.current) { release(); return; }
        // Sharing can be stopped while the microphone prompt is open. Without this, only the
        // microphone would be recorded, with nothing to say so.
        if (screen.getVideoTracks()[0]?.readyState !== 'live') {
          release();
          setError('Screen sharing stopped before the recording began. Choose what to record again.');
          return;
        }
      }
      setResult(null);
      // Mix screen audio and the microphone into one track when there are both.
      const audioSources = [screen, mic].filter((s): s is MediaStream => !!s && s.getAudioTracks().length > 0);
      let audioTracks: MediaStreamTrack[] = [];
      if (audioSources.length > 1) {
        const ac = new AudioContext();
        ctx.current = ac;
        const dest = ac.createMediaStreamDestination();
        audioSources.forEach((s) => ac.createMediaStreamSource(s).connect(dest));
        audioTracks = dest.stream.getAudioTracks();
      } else if (audioSources.length === 1) audioTracks = audioSources[0].getAudioTracks();
      const mixed = new MediaStream([...screen.getVideoTracks(), ...audioTracks]);

      const { mime, ext } = pickMime('video');
      const r = new MediaRecorder(mixed, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      const t0 = performance.now();
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        const seconds = (performance.now() - t0) / 1000;
        const blob = new Blob(chunks, { type: r.mimeType || mime || 'video/webm' });
        setResult({ blob, url: URL.createObjectURL(blob), seconds, ext });
        setRecording(false);
        setStatus(`Recording stopped after ${fmtTime(seconds)}.`);
        release();
      };
      // The browser's own "Stop sharing" button ends the video track.
      screen.getVideoTracks()[0]?.addEventListener('ended', () => r.state !== 'inactive' && r.stop());
      r.start(1000);
      rec.current = r;
      setElapsed(0); setRecording(true); setStatus('Recording your screen.');
      tick.current = setInterval(() => setElapsed((performance.now() - t0) / 1000), 250);
    } catch (e) { release(); setError(captureError(e, 'screen')); }
    finally { starting.current = false; }
  };

  const stop = () => { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); };

  if (!supported) return <ErrorText>This browser can’t record the screen. Screen recording needs a desktop browser such as Chrome, Edge, Firefox or Safari; phones don’t allow it.</ErrorText>;

  return (
    <Stack>
      <Panel>
        <Stack>
          {!recording && (
            <div className="sr-opts">
              <Checkbox label="Include tab or system sound (when the browser offers it)" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />
              <Checkbox label="Include my microphone" checked={withMic} onChange={(e) => setWithMic(e.target.checked)} />
            </div>
          )}
          <Row align="center">
            {recording
              ? <><Button variant="primary" icon="stop" onClick={stop}>Stop recording</Button><span className="vr-time live" aria-hidden="true">● {fmtTime(elapsed)}</span></>
              : <Button variant="primary" icon="screenRec" onClick={start}>{result ? 'Record again' : 'Choose what to record'}</Button>}
          </Row>
          <p className="sr-only" role="status" aria-live="polite">{status}</p>
          {!recording && !result && <Note>Your browser asks which screen, window or tab to share. The recording is made on this device and never uploaded.</Note>}
        </Stack>
      </Panel>
      <ErrorText>{error}</ErrorText>
      {result && (
        <Panel result>
          <Stack>
            <video className="vg-player" src={result.url} controls playsInline aria-label="Your recording" />
            <StatGrid>
              <Stat value={fmtTime(result.seconds)} label="length" />
              <Stat value={formatBytes(result.blob.size)} label="size" />
              <Stat value={result.ext.toUpperCase()} label="format" />
            </StatGrid>
            <Row align="center">
              <Button variant="primary" icon="download" onClick={() => downloadBlob(result.blob, `screen-recording-${stamp()}.${result.ext}`)}>Download .{result.ext}</Button>
              <Button icon="ai" onClick={() => openInTool('transcribe-audio', toolsConfig().href({ tool: 'transcribe-audio' }), [new File([result.blob], `screen-recording-${stamp()}.${result.ext}`, { type: result.blob.type })])}>Transcribe</Button>
            </Row>
            <Note>Want a short GIF of it? Download the recording, then open it in <a href={toolsConfig().href({ tool: 'video-to-gif' })}>Video to GIF</a>.</Note>
          </Stack>
        </Panel>
      )}
    </Stack>
  );
}
