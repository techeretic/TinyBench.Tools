import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dropzone, ErrorText, Note, Panel, Row, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, useVideoFile } from '../../components/VideoJob';
import { VIDEO_ACCEPT, convert, joinSegments, normalize, outName, sameContainer, type Segment } from '../../lib/video';

type Speed = 'exact' | 'fast';
/** m:ss.mmm */
const fmt = (s: number) => { const ms = Math.round(Math.max(0, s) * 1000); return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`; };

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
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load}>{v.file ? <>Drop another video to replace this one</> : <>Drop a video here, or <u>browse</u></>}</Dropzone>
      {v.loading && <Note aria-live="polite">Reading the video…</Note>}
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
              <label htmlFor="vt-pos" className="shrink">Position</label>
              <input id="vt-pos" type="range" min={0} max={dur} step={frame} value={now} onChange={(e) => seek(Number(e.target.value))} className="vt-pos" />
              <span className="mono small shrink" data-testid="vt-now">{fmt(now)}</span>
              <span className="shrink u-d-flex-gap-6">
                <Button compact onClick={() => seek(now - frame)}>◀ Back 1 frame</Button>
                <Button compact onClick={() => seek(now + frame)}>Forward 1 frame ▶</Button>
              </span>
            </Row>
            <ol className="vt-segs" aria-label="Parts to keep">
              {segs.map((s, i) => (
                <li key={i} className="vt-seg">
                  <span className="shrink">Part {i + 1}</span>
                  <label className="shrink">From <input type="number" min={0} max={dur} step={0.001} value={Number(s.start.toFixed(3))} onChange={(e) => upd(i, { start: Number(e.target.value) })} aria-label={`Part ${i + 1} start (seconds)`} /></label>
                  <Button compact onClick={() => upd(i, { start: now })}>Set to {fmt(now)}</Button>
                  <label className="shrink">to <input type="number" min={0} max={dur} step={0.001} value={Number(s.end.toFixed(3))} onChange={(e) => upd(i, { end: Number(e.target.value) })} aria-label={`Part ${i + 1} end (seconds)`} /></label>
                  <Button compact onClick={() => upd(i, { end: now })}>Set to {fmt(now)}</Button>
                  {segs.length > 1 && <Button compact variant="ghost" onClick={() => setSegs(segs.filter((_, j) => j !== i))} aria-label={`Remove part ${i + 1}`}>Remove</Button>}
                </li>
              ))}
            </ol>
            <Row>
              <Button onClick={() => setSegs([...segs, { start: now, end: Math.min(dur, now + 5) }])}>Add a part</Button>
              <span className="muted small shrink" data-testid="vt-kept">Keeping {fmt(kept)} of {fmt(dur)}{parts.length > 1 ? `, in ${parts.length} parts joined together` : ''}</span>
            </Row>
          </Panel>
          <Panel className="stack">
            <Row align="center">
              <Segmented label="Rotate" value={String(rotate)} onChange={(r) => setRotate(Number(r))} options={[{ value: '0', label: 'No turn' }, { value: '90', label: '↻ 90°' }, { value: '180', label: '180°' }, { value: '270', label: '↺ 90°' }]} />
              <Checkbox label="Remove the sound" checked={mute} onChange={(e) => setMute(e.target.checked)} />
            </Row>
            {parts.length === 1 && (
              <>
                <Segmented<Speed> label="Cutting" value={speed} onChange={setSpeed} options={[{ value: 'exact', label: 'Exact (re-encode)' }, { value: 'fast', label: 'Fast, no quality loss' }]} />
                <Note className="muted small">{speed === 'fast' ? 'Copies the video without re-encoding: instant and lossless, but the start moves back to the nearest key frame (up to a few seconds early).' : 'Cuts on the exact frames you chose. The kept video is re-encoded at high quality.'}</Note>
              </>
            )}
          </Panel>
          <JobRunner
            action={parts.length > 1 ? 'Cut and join' : 'Trim video'}
            disabled={!parts.length}
            original={v.file.size}
            job={async (onProgress, signal) => {
              const kind = sameContainer(info, v.file!.name);
              const name = outName(v.file!.name, '-trimmed', kind);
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
