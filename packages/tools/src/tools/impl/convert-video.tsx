import { useState } from 'react';
import { Dropzone, ErrorText, Note, Panel, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, useVideoFile } from '../../components/VideoJob';
import { VIDEO_ACCEPT, convert, outName, type Container } from '../../lib/video';

const FORMATS: { value: Container; label: string; note: string }[] = [
  { value: 'mp4', label: 'MP4', note: 'Plays almost everywhere: phones, browsers, editors and TVs.' },
  { value: 'webm', label: 'WebM', note: 'An open format for the web. Plays in browsers; not every phone or editor opens it.' },
  { value: 'mov', label: 'MOV', note: 'The QuickTime format used by Apple apps.' },
  { value: 'mkv', label: 'MKV', note: 'A flexible format popular with desktop players.' },
];

export default function ConvertVideo() {
  const v = useVideoFile();
  const [to, setTo] = useState<Container>('mp4');
  const f = FORMATS.find((x) => x.value === to)!;
  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load}>{v.file ? <>Drop another video to replace this one</> : <>Drop a video (MP4, MOV, WebM, MKV) here, or <u>browse</u></>}</Dropzone>
      {v.loading && <Note aria-live="polite">Reading the video…</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && v.info && (
        <>
          <VideoSummary file={v.file} info={v.info} />
          <Panel className="stack">
            <Segmented<Container> label="Convert to" value={to} onChange={setTo} options={FORMATS.map(({ value, label }) => ({ value, label }))} />
            <Note className="muted small">{f.note} When the video and sound can go into {f.label} as they are, they are copied without re-encoding, which is fast and loses nothing.</Note>
          </Panel>
          <JobRunner
            action={`Convert to ${f.label}`}
            original={v.file.size}
            job={async (onProgress, signal) => ({
              result: await convert(v.file!, to, {}, { onProgress, signal }),
              name: outName(v.file!.name, '', to),
            })}
          />
        </>
      )}
    </Stack>
  );
}
