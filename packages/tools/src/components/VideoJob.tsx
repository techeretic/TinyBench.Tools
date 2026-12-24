// Shared parts of the video tools (TOOL-130): opening a file, showing what it is, and running a
// job with progress, cancel and a result to preview and download.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, ErrorText, Meter, Note, Panel, Row, downloadBlob, formatBytes } from './ds';
import { probe, type Info, type Result } from '../lib/video';
import { fmtTime } from '../lib/media';
import { fixed } from '../lib/bytes';
import { tu } from './ui';
import { messages } from '../i18n';
import en from '../i18n/en/video';

const t = messages('video', en);
/** The messages the video tools share, for tools: tv('dropAnother'). */
export { t as tv };

export function useVideoFile() {
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const load = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError(''); setLoading(true); setInfo(null);
    try {
      const i = await probe(f);
      setFile(f); setInfo(i); setUrl(URL.createObjectURL(f));
    } catch (e) { setError((e as Error).message); setFile(null); }
    setLoading(false);
  };
  return { file, info, url, error, loading, load };
}

const CODEC: Record<string, string> = { avc: 'H.264', hevc: 'H.265', vp8: 'VP8', vp9: 'VP9', av1: 'AV1', aac: 'AAC', opus: 'Opus', mp3: 'MP3', vorbis: 'Vorbis', flac: 'FLAC' };
export const codecName = (c: string | null) => (c ? CODEC[c] ?? c.toUpperCase() : '');

export function VideoSummary({ file, info }: { file: File; info: Info }) {
  const parts = [
    fmtTime(info.duration),
    info.width ? `${info.width} × ${info.height}` : t('noVideo'),
    info.fps ? `${Math.round(info.fps)} fps` : '',
    [codecName(info.videoCodec), codecName(info.audioCodec)].filter(Boolean).join(' + '),
    formatBytes(file.size),
  ].filter(Boolean);
  return <Note className="mono small" data-testid="video-info"><b>{file.name}</b> · {parts.join(' · ')}</Note>;
}

export interface Done { result: Result; name: string; seconds: number }

/**
 * Runs `job` with a progress bar and a Cancel button, then shows the result (size against the
 * original, preview, download). `children` are the settings; `action` labels the button.
 */
export function JobRunner({ action, disabled, original, job, audio }: {
  action: string;
  disabled?: boolean;
  original: number;
  audio?: boolean;
  job: (onProgress: (p: number) => void, signal: AbortSignal) => Promise<{ result: Result; name: string }>;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); ctrl.current?.abort(); }, [url]);

  const run = async () => {
    setError(''); setDone(null); setProgress(0);
    ctrl.current = new AbortController();
    const t0 = performance.now();
    try {
      const r = await job((p) => setProgress(p), ctrl.current.signal);
      setUrl(URL.createObjectURL(r.result.blob));
      setDone({ ...r, seconds: (performance.now() - t0) / 1000 });
    } catch (e) {
      if ((e as Error).name !== 'AbortError' && !ctrl.current.signal.aborted) setError((e as Error).message || String(e));
    }
    setProgress(null);
  };

  const ratio = done ? original / done.result.blob.size : 0;
  return (
    <>
      <Row>
        <Button variant="primary" onClick={run} disabled={disabled || progress !== null}>{action}</Button>
        {progress !== null && <Button onClick={() => ctrl.current?.abort()}>{tu('cancel')}</Button>}
      </Row>
      {progress !== null && (
        <div className="stack">
          <Meter value={progress} label={t('progress')} />
          <Note aria-live="polite">{t('working', { percent: Math.round(progress * 100) })}</Note>
        </div>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {done && (
        <Panel result className="stack" data-testid="video-result">
          {audio ? <audio controls src={url} className="vt-media" /> : <video controls src={url} className="vt-media" playsInline />}
          <Row align="center">
            <span className="shrink">
              <b>{done.name}</b>
              <div className="muted small" data-testid="video-result-size">
                {formatBytes(done.result.blob.size)}{ratio > 1.05 ? ` · ${t('timesSmaller', { times: fixed(ratio, 1) })}` : ''} · {t('took', { seconds: fixed(done.seconds, 1) })}
              </div>
            </span>
            <Button variant="primary" icon="download" className="push" onClick={() => downloadBlob(done.result.blob, done.name)}>{tu('download')}</Button>
          </Row>
          {done.result.notes.map((n) => <Note key={n}>{n}</Note>)}
        </Panel>
      )}
    </>
  );
}

export function VideoFrame({ children }: { children: ReactNode }) {
  return <div className="vt-frame">{children}</div>;
}
