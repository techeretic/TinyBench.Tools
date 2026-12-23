import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dropzone, ErrorText, Note, NumberInput, Panel, Row, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, tv, useVideoFile } from '../../components/VideoJob';
import { MARKS, tu } from '../../components/ui';
import { messages, decimalSign } from '../../i18n';
import en from '../../i18n/en/trim-video';
import { VIDEO_ACCEPT, convert, joinSegments, normalize, outName, sameContainer, type Segment } from '../../lib/video';

const t = messages('trim-video', en);
type Speed = 'exact' | 'fast';
/** m:ss.mmm, with the page's decimal sign. */
const fmt = (s: number) => { const ms = Math.round(Math.max(0, s) * 1000); return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}${decimalSign()}${String(ms % 1000).padStart(3, '0')}`; };

export default function TrimVideo() {
  const v = useVideoFile();
  const video = useRef<HTMLVideoElement>(null);
  const [segs, setSegs] = useState<Segment[]>([]);
  const [now, setNow] = useState(0);
  const [mute, setMute] = useState(false);
  const [rotate, setRotate] = useState(0);
  const [speed, setSpeed] = useState<Speed>('exact');
  const info = v.info;
  const dur = info?.duration ?? 0;
  const frame = 1 / (info?.fps || 30);

  useEffect(() => { if (info) { setSegs([{ start: 0, end: info.duration }]); setNow(0); setRotate(0); setMute(false); } }, [info]);

  const seek = (t: number) => {
    const c = Math.max(0, Math.min(dur, t));
    setNow(c);
    if (video.current) video.current.currentTime = c;
  };
  const upd = (i: number, p: Partial<Segment>) => setSegs((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const parts = normalize(segs, dur);
  const kept = parts.reduce((t, s) => t + s.end - s.start, 0);
  const lossless = speed === 'fast' && parts.length === 1;

  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load} sample="video">{v.file ? tv('dropAnother') : tv.rich('drop', MARKS)}</Dropzone>
      {v.loading && <Note aria-live="polite">{tv('reading')}</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && info && (
        <>
          <VideoSummary file={v.file} info={info} />
          <video ref={video} src={v.url} controls playsInline className="vt-media" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onSeeked={(e) => setNow(e.currentTarget.currentTime)} />
          <Panel className="stack">
            <div className="vt-timeline" aria-hidden="true">
              {parts.map((p, i) => <span key={i} className="vt-keep" style={{ left: `${(p.start / dur) * 100}%`, width: `${((p.end - p.start) / dur) * 100}%` }} />)}
              <span className="vt-head" style={{ left: `${(now / dur) * 100}%` }} />
            </div>
            <Row align="center">
              <label htmlFor="vt-pos" className="shrink">{t('position')}</label>
              <input id="vt-pos" type="range" min={0} max={dur} step={frame} value={now} onChange={(e) => seek(Number(e.target.value))} className="vt-pos" />
              <span className="mono small shrink" data-testid="vt-now">{fmt(now)}</span>
              <span className="shrink u-d-flex-gap-6">
                <Button compact onClick={() => seek(now - frame)}>{t('back')}</Button>
                <Button compact onClick={() => seek(now + frame)}>{t('forward')}</Button>
              </span>
            </Row>
            <ol className="vt-segs" aria-label={t('parts')}>
              {segs.map((s, i) => (
                <li key={i} className="vt-seg">
                  <span className="shrink">{t('part', { number: i + 1 })}</span>
                  <label className="shrink">{t('from')} <NumberInput min={0} value={Number(s.start.toFixed(3))} onValue={(start) => upd(i, { start })} aria-label={t('partStart', { number: i + 1 })} /></label>
                  <Button compact onClick={() => upd(i, { start: now })}>{t('setTo', { time: fmt(now) })}</Button>
                  <label className="shrink">{t('to')} <NumberInput min={0} value={Number(s.end.toFixed(3))} onValue={(end) => upd(i, { end })} aria-label={t('partEnd', { number: i + 1 })} /></label>
                  <Button compact onClick={() => upd(i, { end: now })}>{t('setTo', { time: fmt(now) })}</Button>
                  {segs.length > 1 && <Button compact variant="ghost" onClick={() => setSegs(segs.filter((_, j) => j !== i))} aria-label={t('removePart', { number: i + 1 })}>{tu('remove')}</Button>}
                </li>
              ))}
            </ol>
            <Row>
              <Button onClick={() => setSegs([...segs, { start: now, end: Math.min(dur, now + 5) }])}>{t('add')}</Button>
              <span className="muted small shrink" data-testid="vt-kept">{parts.length > 1 ? t('keptParts', { kept: fmt(kept), total: fmt(dur), n: parts.length }) : t('kept', { kept: fmt(kept), total: fmt(dur) })}</span>
            </Row>
          </Panel>
          <Panel className="stack">
            <Row align="center">
              <Segmented label={t('rotate')} value={String(rotate)} onChange={(r) => setRotate(Number(r))} options={[{ value: '0', label: t('noTurn') }, { value: '90', label: '↻ 90°' }, { value: '180', label: '180°' }, { value: '270', label: '↺ 90°' }]} />
              <Checkbox label={tv('removeSound')} checked={mute} onChange={(e) => setMute(e.target.checked)} />
            </Row>
            {parts.length === 1 && (
              <>
                <Segmented<Speed> label={t('cutting')} value={speed} onChange={setSpeed} options={[{ value: 'exact', label: t('exact') }, { value: 'fast', label: t('fast') }]} />
                <Note className="muted small">{t(speed === 'fast' ? 'fastNote' : 'exactNote')}</Note>
              </>
            )}
          </Panel>
          <JobRunner
            action={t(parts.length > 1 ? 'join' : 'trim')}
            disabled={!parts.length}
            original={v.file.size}
            job={async (onProgress, signal) => {
              const kind = sameContainer(info, v.file!.name);
              const name = outName(v.file!.name, t('suffix'), kind);
              if (parts.length === 1) {
                const result = await convert(v.file!, kind, {
                  trim: { start: parts[0].start, end: parts[0].end },
                  video: { rotate: rotate as 0, ...(lossless ? {} : { forceTranscode: true }) },
                  audio: mute ? { discard: true } : lossless ? {} : { forceTranscode: true },
                  ...(lossless ? { copy: { mode: 'forced' as const, boundaryPolicy: 'expand' as const, shiftTolerance: Infinity } } : {}),
                }, { onProgress, signal });
                return { result, name };
              }
              return { result: await joinSegments(v.file!, kind, parts, { mute, rotate }, { onProgress, signal }), name };
            }}
          />
        </>
      )}
    </Stack>
  );
}
