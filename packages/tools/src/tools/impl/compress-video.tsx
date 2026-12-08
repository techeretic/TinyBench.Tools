import { useEffect, useState } from 'react';
import { Checkbox, Dropzone, ErrorText, Field, Fixed, Note, Panel, Row, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, useVideoFile } from '../../components/VideoJob';
import { VIDEO_ACCEPT, bitrateFor, convert, encodableVideoCodecs, fitSize, loadMedia, minTargetMB, outName } from '../../lib/video';

type Mode = 'quality' | 'size';
type Level = 'high' | 'medium' | 'low';
const AUDIO_BPS = 96_000;
const SIZES = [1080, 720, 480, 360];
const CODECS: [string, string][] = [['avc', 'H.264 (plays everywhere)'], ['hevc', 'H.265 (smaller)'], ['av1', 'AV1 (smallest)'], ['vp9', 'VP9']];

export default function CompressVideo() {
  const v = useVideoFile();
  const [mode, setMode] = useState<Mode>('size');
  const [level, setLevel] = useState<Level>('medium');
  const [target, setTarget] = useState('25');
  const [maxShort, setMaxShort] = useState(0);
  const [fps, setFps] = useState(0);
  const [codec, setCodec] = useState('avc');
  const [mute, setMute] = useState(false);
  const [codecs, setCodecs] = useState<string[] | null>(null);

  useEffect(() => { void encodableVideoCodecs().then((c) => { setCodecs(c); if (c.length && !c.includes('avc')) setCodec(c[0]); }); }, []);
  // A sensible default target: about a fifth of the original, at least what's watchable.
  useEffect(() => {
    if (!v.file || !v.info) return;
    const fifth = v.file.size / 5 / 1e6;
    setTarget(String(Math.max(minTargetMB(v.info.duration, AUDIO_BPS), Math.round(fifth * 10) / 10)));
  }, [v.file, v.info]);

  const info = v.info;
  const short = info ? Math.min(info.width, info.height) : 0;
  const targetMB = Number(target);
  const min = info ? minTargetMB(info.duration, mute ? 0 : AUDIO_BPS) : 0;
  const sizeError = mode === 'size' && info && (!Number.isFinite(targetMB) || targetMB < min) ? `For this video, choose at least ${min} MB.` : '';

  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load}>{v.file ? <>Drop another video to replace this one</> : <>Drop a video here, or <u>browse</u></>}</Dropzone>
      {v.loading && <Note aria-live="polite">Reading the video…</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && info && (
        <>
          <VideoSummary file={v.file} info={info} />
          <Panel className="stack">
            <Segmented<Mode> label="Compress by" value={mode} onChange={setMode} options={[{ value: 'size', label: 'Target size' }, { value: 'quality', label: 'Quality' }]} />
            {mode === 'size' ? (
              <Row align="center">
                <Fixed width={180}>
                  <Field label="Make it under (MB)" htmlFor="cv-target"><input id="cv-target" type="number" min={min} step="0.1" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
                </Fixed>
                <span className="shrink u-d-flex-gap-6">
                  {[8, 10, 25, 50].map((mb) => <button key={mb} type="button" className="chip" onClick={() => setTarget(String(mb))}>{mb} MB</button>)}
                </span>
              </Row>
            ) : (
              <Segmented<Level> label="Quality" value={level} onChange={setLevel} options={[{ value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Small file' }]} />
            )}
            {sizeError && <ErrorText>{sizeError}</ErrorText>}
            <div className="vt-grid">
              <Field label="Resolution" htmlFor="cv-res">
                <select id="cv-res" value={maxShort} onChange={(e) => setMaxShort(Number(e.target.value))}>
                  <option value={0}>Original ({info.width} × {info.height})</option>
                  {SIZES.filter((s) => s < short).map((s) => { const d = fitSize(info.width, info.height, s); return <option key={s} value={s}>{s}p ({d.width} × {d.height})</option>; })}
                </select>
              </Field>
              <Field label="Frame rate" htmlFor="cv-fps">
                <select id="cv-fps" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                  <option value={0}>Original{info.fps ? ` (${Math.round(info.fps)} fps)` : ''}</option>
                  {[30, 24, 15].filter((f) => !info.fps || f < info.fps - 0.5).map((f) => <option key={f} value={f}>{f} fps</option>)}
                </select>
              </Field>
              <Field label="Video format" htmlFor="cv-codec">
                <select id="cv-codec" value={codec} onChange={(e) => setCodec(e.target.value)}>
                  {CODECS.filter(([c]) => !codecs || codecs.includes(c)).map(([c, l]) => <option key={c} value={c}>{l}</option>)}
                </select>
              </Field>
            </div>
            {codecs && codecs.length === 0 && <ErrorText>This browser can’t encode video. Try a recent Chrome, Edge or Safari.</ErrorText>}
            <Checkbox label="Remove the sound" checked={mute} onChange={(e) => setMute(e.target.checked)} />
          </Panel>
          <JobRunner
            action="Compress video"
            disabled={!!sizeError || codecs?.length === 0}
            original={v.file.size}
            job={async (onProgress, signal) => {
              const m = await loadMedia();
              const size = maxShort ? fitSize(info.width, info.height, maxShort) : null;
              const audioBps = mute ? 0 : AUDIO_BPS;
              const run = (bitrate: number | InstanceType<typeof m.Quality>, p: (x: number) => void, use = codec) => convert(v.file!, 'mp4', {
                video: {
                  codec: use as 'avc', bitrate, forceTranscode: true,
                  ...(size ? { width: size.width, height: size.height, fit: 'fill' as const } : {}),
                  ...(fps ? { frameRate: fps } : {}),
                },
                audio: mute ? { discard: true } : { bitrate: AUDIO_BPS, forceTranscode: true },
              }, { onProgress: p, signal });
              const name = outName(v.file!.name, '-compressed', 'mp4');
              if (mode === 'quality') return { result: await run(new m.Quality(level), onProgress), name };
              // Target size: constant bitrate, then check. Encoders can overshoot on grainy or
              // fast-moving video; if so, try again at a proportionally lower bitrate.
              const limit = targetMB * 1e6;
              let bps = bitrateFor(limit, info.duration, audioBps)!;
              let result = await run(new m.Quality({ bitrate: bps, bitrateMode: 'constant' }), (x) => onProgress(x / 3));
              for (let attempt = 1; attempt < 3 && result.blob.size > limit; attempt++) {
                const audioBytes = (audioBps * info.duration) / 8;
                const k = Math.max(0.2, ((limit - audioBytes) * 0.92) / Math.max(1, result.blob.size - audioBytes));
                bps = Math.max(60_000, Math.floor(bps * k));
                result = await run(new m.Quality({ bitrate: bps, bitrateMode: 'constant' }), (x) => onProgress((attempt + x) / 3));
              }
              // Some browsers' software H.264 encoders ignore the bitrate; VP9 (also in MP4) follows it.
              if (result.blob.size > limit && codec === 'avc' && codecs?.includes('vp9')) {
                const vp9 = await run(new m.Quality({ bitrate: bitrateFor(limit, info.duration, audioBps)!, bitrateMode: 'constant' }), (x) => onProgress(0.9 + x / 10), 'vp9');
                if (vp9.blob.size < result.blob.size) {
                  result = vp9;
                  result.notes.push('This browser’s H.264 encoder couldn’t reach the size, so the video was saved with VP9 instead. It plays in current browsers and most phones.');
                }
              }
              if (result.blob.size > limit) result.notes.push(`This video is hard to compress: the smallest this browser could make it is ${(result.blob.size / 1e6).toFixed(1)} MB. Try a lower resolution.`);
              onProgress(1);
              return { result, name };
            }}
          />
          <Note className="muted small">Compressing happens on this device, using its video hardware where the browser allows. The result is an MP4 file.</Note>
        </>
      )}
    </Stack>
  );
}
