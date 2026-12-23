import { useEffect, useState } from 'react';
import { Checkbox, Dropzone, ErrorText, Field, Fixed, Note, NumberInput, Panel, Row, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, tv, useVideoFile } from '../../components/VideoJob';
import { MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/compress-video';
import { fixed } from '../../lib/bytes';
import { VIDEO_ACCEPT, bitrateFor, convert, encodableVideoCodecs, fitSize, loadMedia, minTargetMB, outName } from '../../lib/video';

const t = messages('compress-video', en);
type Mode = 'quality' | 'size';
type Level = 'high' | 'medium' | 'low';
const AUDIO_BPS = 96_000;
const SIZES = [1080, 720, 480, 360];
const CODECS = ['avc', 'hevc', 'av1', 'vp9'] as const;
const size = (w: number, h: number) => `${w} × ${h}`;

export default function CompressVideo() {
  const v = useVideoFile();
  const [mode, setMode] = useState<Mode>('size');
  const [level, setLevel] = useState<Level>('medium');
  const [targetMB, setTarget] = useState(25);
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
    setTarget(Math.max(minTargetMB(v.info.duration, AUDIO_BPS), Math.round(fifth * 10) / 10));
  }, [v.file, v.info]);

  const info = v.info;
  const short = info ? Math.min(info.width, info.height) : 0;
  const min = info ? minTargetMB(info.duration, mute ? 0 : AUDIO_BPS) : 0;
  const sizeError = mode === 'size' && info && targetMB < min ? t('tooSmall', { min }) : '';

  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load} sample="video">{v.file ? tv('dropAnother') : tv.rich('drop', MARKS)}</Dropzone>
      {v.loading && <Note aria-live="polite">{tv('reading')}</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && info && (
        <>
          <VideoSummary file={v.file} info={info} />
          <Panel className="stack">
            <Segmented<Mode> label={t('by')} value={mode} onChange={setMode} options={[{ value: 'size', label: t('size') }, { value: 'quality', label: t('quality') }]} />
            {mode === 'size' ? (
              <Row align="center">
                <Fixed width={180}>
                  <Field label={t('target')} htmlFor="cv-target"><NumberInput id="cv-target" min={0} value={targetMB} onValue={setTarget} /></Field>
                </Fixed>
                <span className="shrink u-d-flex-gap-6">
                  {[8, 10, 25, 50].map((mb) => <button key={mb} type="button" className="chip" onClick={() => setTarget(mb)}>{tu('megabytes', { size: mb })}</button>)}
                </span>
              </Row>
            ) : (
              <Segmented<Level> label={t('quality')} value={level} onChange={setLevel} options={[{ value: 'high', label: t('high') }, { value: 'medium', label: t('medium') }, { value: 'low', label: t('low') }]} />
            )}
            {sizeError && <ErrorText>{sizeError}</ErrorText>}
            <div className="vt-grid">
              <Field label={tu('resolution')} htmlFor="cv-res">
                <select id="cv-res" value={maxShort} onChange={(e) => setMaxShort(Number(e.target.value))}>
                  <option value={0}>{t('originalSize', { size: size(info.width, info.height) })}</option>
                  {SIZES.filter((s) => s < short).map((s) => { const d = fitSize(info.width, info.height, s); return <option key={s} value={s}>{s}p ({size(d.width, d.height)})</option>; })}
                </select>
              </Field>
              <Field label={t('frameRate')} htmlFor="cv-fps">
                <select id="cv-fps" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                  <option value={0}>{info.fps ? t('originalRate', { fps: Math.round(info.fps) }) : t('original')}</option>
                  {[30, 24, 15].filter((f) => !info.fps || f < info.fps - 0.5).map((f) => <option key={f} value={f}>{f} fps</option>)}
                </select>
              </Field>
              <Field label={t('codec')} htmlFor="cv-codec">
                <select id="cv-codec" value={codec} onChange={(e) => setCodec(e.target.value)}>
                  {CODECS.filter((c) => !codecs || codecs.includes(c)).map((c) => <option key={c} value={c}>{c === 'vp9' ? 'VP9' : t(c)}</option>)}
                </select>
              </Field>
            </div>
            {codecs && codecs.length === 0 && <ErrorText>{t('cantEncode')}</ErrorText>}
            <Checkbox label={tv('removeSound')} checked={mute} onChange={(e) => setMute(e.target.checked)} />
          </Panel>
          <JobRunner
            action={t('run')}
            disabled={!!sizeError || codecs?.length === 0}
            original={v.file.size}
            job={async (onProgress, signal) => {
              const m = await loadMedia();
              const to = maxShort ? fitSize(info.width, info.height, maxShort) : null;
              const audioBps = mute ? 0 : AUDIO_BPS;
              const run = (bitrate: number | InstanceType<typeof m.Quality>, p: (x: number) => void, use = codec) => convert(v.file!, 'mp4', {
                video: {
                  codec: use as 'avc', bitrate, forceTranscode: true,
                  ...(to ? { width: to.width, height: to.height, fit: 'fill' as const } : {}),
                  ...(fps ? { frameRate: fps } : {}),
                },
                audio: mute ? { discard: true } : { bitrate: AUDIO_BPS, forceTranscode: true },
              }, { onProgress: p, signal });
              const name = outName(v.file!.name, t('suffix'), 'mp4');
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
                  result.notes.push(t('usedVp9'));
                }
              }
              if (result.blob.size > limit) result.notes.push(t('tooBig', { size: fixed(result.blob.size / 1e6, 1) }));
              onProgress(1);
              return { result, name };
            }}
          />
          <Note className="muted small">{t('note')}</Note>
        </>
      )}
    </Stack>
  );
}
