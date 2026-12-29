import { useEffect, useRef, useState } from 'react';
import { Button, Dropzone, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Segmented, Slider, Stack, Stat, StatGrid, downloadBlob, formatBytes } from '../../components/ds';
import { tv } from '../../components/VideoJob';
import { MARKS, tu } from '../../components/ui';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/video-to-gif';
import { Stopped } from '../../lib/stopped';
import { fmtInput, fmtTime, mediaDuration, parseTime, seekTo } from '../../lib/media';

const t = messages('video-to-gif', en);

const MAX_FRAMES = 450;
type Loop = 'forever' | 'once';
type Speed = '0.5' | '1' | '2';

interface Clip { file: File; url: string; duration: number; w: number; h: number }

export default function VideoToGif() {
  const [clip, setClip] = useState<Clip | null>(null);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('3');
  const [fps, setFps] = useState(10);
  const [width, setWidth] = useState(480);
  const [colors, setColors] = useState(256);
  const [loop, setLoop] = useState<Loop>('forever');
  const [speed, setSpeed] = useState<Speed>('1');
  const [progress, setProgress] = useState<{ stage: 'capturing' | 'encoding'; done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; frames: number; w: number; h: number } | null>(null);
  const [error, setError] = useState('');
  const player = useRef<HTMLVideoElement>(null);
  const cancelled = useRef(false);
  const stopNow = useRef<(() => void) | null>(null);

  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(x.name));
    if (!f) { setError(t('notVideo')); return; }
    setError(''); setResult(null);
    const url = URL.createObjectURL(f);
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.src = url;
    try {
      const duration = await mediaDuration(v);
      if (!v.videoWidth) throw new Error(t('noPicture'));
      setClip({ file: f, url, duration, w: v.videoWidth, h: v.videoHeight });
      setStart('0'); setEnd(fmtInput(Math.min(duration || 3, 3)));
      setWidth(Math.min(480, v.videoWidth));
    } catch (e) { URL.revokeObjectURL(url); setError((e as Error).message); }
    v.removeAttribute('src'); v.load();
  };

  const s = parseTime(start);
  const e = parseTime(end);
  const dur = clip?.duration ?? 0;
  const rangeError = !clip ? '' : Number.isNaN(s) || Number.isNaN(e) ? t('times', { short: fmtInput(4.5), long: fmtInput(64.5) }) : s < 0 || e > dur + 0.05 ? t('tooLong', { time: fmtTime(dur) }) : e <= s ? t('endFirst') : '';
  const frames = rangeError ? 0 : Math.max(1, Math.round((e - s) * fps));
  const tooMany = frames > MAX_FRAMES;
  const outW = Math.max(16, Math.round(width));
  const outH = clip ? Math.max(16, Math.round((outW * clip.h) / clip.w)) : 0;

  const here = () => (player.current ? fmtInput(player.current.currentTime) : '0');

  const make = async () => {
    if (!clip || rangeError || tooMany) return;
    cancelled.current = false;
    setError(''); setResult(null);
    const worker = new Worker(new URL('../../lib/gif.worker.ts', import.meta.url), { type: 'module' });
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = clip.url;
    const canvas = document.createElement('canvas');
    canvas.width = outW; canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const delay = Math.round(1000 / fps / Number(speed));
    let capturing = true;
    // Cancel also ends the wait for the encoder, not only the capture loop.
    const stopped = new Promise<never>((_, reject) => { stopNow.current = () => reject(new Stopped()); });
    stopped.catch(() => {});
    const finished = new Promise<ArrayBuffer>((resolve, reject) => {
      worker.onmessage = (m) => {
        if (m.data.type === 'frame-done') { if (!capturing) setProgress({ stage: 'encoding', done: m.data.count, total: frames }); }
        else if (m.data.type === 'done') resolve(m.data.bytes);
        else if (m.data.type === 'error') reject(new Error(m.data.error));
      };
      worker.onerror = (er) => reject(new Error(er.message || t('notStarted')));
    });
    try {
      await mediaDuration(v);
      worker.postMessage({ type: 'start', width: outW, height: outH, colors, repeat: loop === 'forever' ? 0 : -1 });
      for (let i = 0; i < frames; i++) {
        if (cancelled.current) throw new Stopped();
        // Sample the middle of each frame's time slot, never past the end.
        await seekTo(v, Math.min(s + (i + 0.5) / fps, dur - 0.001));
        ctx.drawImage(v, 0, 0, outW, outH);
        const data = ctx.getImageData(0, 0, outW, outH).data;
        worker.postMessage({ type: 'frame', rgba: data.buffer, delay }, [data.buffer]);
        setProgress({ stage: 'capturing', done: i + 1, total: frames });
      }
      capturing = false;
      worker.postMessage({ type: 'finish' });
      const bytes = await Promise.race([finished, stopped]);
      const blob = new Blob([bytes], { type: 'image/gif' });
      setResult({ blob, url: URL.createObjectURL(blob), frames, w: outW, h: outH });
    } catch (er) {
      if (!(er instanceof Stopped)) setError((er as Error).message);
    } finally {
      worker.terminate();
      stopNow.current = null;
      v.removeAttribute('src'); v.load();
      setProgress(null);
    }
  };

  return (
    <Stack>
      <Dropzone accept="video/*,.mp4,.webm,.mov,.m4v,.ogv,.mkv" multiple={false} onFiles={load} sample="video">
        {clip ? t.rich('loaded', MARKS, { name: clip.file.name, size: `${clip.w}×${clip.h}`, time: fmtTime(clip.duration) }) : tv.rich('drop', MARKS)}
      </Dropzone>
      <ErrorText>{error}</ErrorText>
      {clip && (
        <>
          <video ref={player} className="vg-player" src={clip.url} controls muted playsInline aria-label={t('source')} />
          <Panel>
            <Stack>
              <Row>
                <Field label={t('start')} htmlFor="vg-start">
                  <input id="vg-start" inputMode="decimal" value={start} onChange={(ev) => setStart(ev.target.value)} aria-invalid={!!rangeError} />
                </Field>
                <Fixed><Button compact onClick={() => setStart(here())}>{t('useCurrent')}</Button></Fixed>
                <Field label={t('end')} htmlFor="vg-end">
                  <input id="vg-end" inputMode="decimal" value={end} onChange={(ev) => setEnd(ev.target.value)} aria-invalid={!!rangeError} />
                </Field>
                <Fixed><Button compact onClick={() => setEnd(here())}>{t('useCurrent')}</Button></Fixed>
              </Row>
              <ErrorText>{rangeError}</ErrorText>
              <Row>
                <Slider id="vg-fps" label={t('frameRate')} unit=" fps" min={2} max={30} value={fps} onValue={setFps} />
                <Slider id="vg-w" label={t('width')} unit=" px" min={64} max={Math.min(1024, clip.w)} step={8} value={Math.min(width, clip.w)} onValue={setWidth} />
                <Slider id="vg-colors" label={t('colors')} min={16} max={256} step={16} value={colors} onValue={setColors} />
              </Row>
              <Row align="center">
                <Fixed><Segmented value={loop} onChange={setLoop} options={[{ value: 'forever', label: t('forever') }, { value: 'once', label: t('once') }]} /></Fixed>
                <Fixed><Segmented value={speed} onChange={setSpeed} options={[{ value: '0.5', label: `${number(0.5)}×` }, { value: '1', label: '1×' }, { value: '2', label: '2×' }]} /></Fixed>
              </Row>
              <Note>{frames ? t('frames', { n: frames, size: `${outW}×${outH}` }) : ''} {tooMany ? t('tooMany', { n: MAX_FRAMES }) : t('tip')}</Note>
              <Row align="center">
                {progress
                  ? <><Fixed><Button onClick={() => { cancelled.current = true; stopNow.current?.(); }}>{tu('cancel')}</Button></Fixed><div className="vg-progress"><Meter value={progress.done / progress.total} label={t('progress')} /><Note aria-live="polite">{t(progress.stage, { done: progress.done, total: progress.total })}</Note></div></>
                  : <Button variant="primary" icon="play" disabled={!!rangeError || tooMany} onClick={make}>{t('make')}</Button>}
              </Row>
            </Stack>
          </Panel>
        </>
      )}
      {result && (
        <Panel result>
          <Stack>
            <img className="vg-result checker" src={result.url} alt={t('preview', { n: result.frames })} width={result.w} height={result.h} />
            <StatGrid>
              <Stat value={formatBytes(result.blob.size)} label={t('size')} />
              <Stat value={result.frames} label={t('frameCount')} />
              <Stat value={`${result.w}×${result.h}`} label={t('pixels')} />
            </StatGrid>
            <Row align="center">
              <Button variant="primary" icon="download" onClick={() => downloadBlob(result.blob, (clip?.file.name.replace(/\.[^.]+$/, '') || 'clip') + '.gif')}>{tu('downloadAs', { format: 'GIF' })}</Button>
            </Row>
          </Stack>
        </Panel>
      )}
    </Stack>
  );
}
