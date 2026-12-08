import { useState } from 'react';
import { Dropzone, ErrorText, Note, Panel, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, useVideoFile } from '../../components/VideoJob';
import { VIDEO_ACCEPT, convert, loadMedia, outName, type AudioFormat } from '../../lib/video';

type Q = 'high' | 'medium';
const FORMATS: { value: AudioFormat; label: string; note: string }[] = [
  { value: 'mp3', label: 'MP3', note: 'Plays everywhere. Encoded on this device.' },
  { value: 'm4a', label: 'M4A', note: 'AAC audio, as phones and Apple apps use. If the video’s sound is already AAC it is copied as is, with no quality loss.' },
  { value: 'wav', label: 'WAV', note: 'Uncompressed: the best quality for editing, and the biggest files.' },
];

export default function ExtractAudio() {
  const v = useVideoFile();
  const [to, setTo] = useState<AudioFormat>('mp3');
  const [q, setQ] = useState<Q>('high');
  const f = FORMATS.find((x) => x.value === to)!;
  const noAudio = v.info && !v.info.audioCodec;
  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load}>{v.file ? <>Drop another video to replace this one</> : <>Drop a video here, or <u>browse</u></>}</Dropzone>
      {v.loading && <Note aria-live="polite">Reading the video…</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && v.info && (
        <>
          <VideoSummary file={v.file} info={v.info} />
          {noAudio ? <ErrorText>This video has no sound to extract.</ErrorText> : (
            <>
              <Panel className="stack">
                <Segmented<AudioFormat> label="Save as" value={to} onChange={setTo} options={FORMATS.map(({ value, label }) => ({ value, label }))} />
                {to !== 'wav' && <Segmented<Q> label="Quality" value={q} onChange={setQ} options={[{ value: 'high', label: 'High (192 kbps)' }, { value: 'medium', label: 'Smaller (128 kbps)' }]} />}
                <Note className="muted small">{f.note}</Note>
              </Panel>
              <JobRunner
                action={`Extract ${f.label}`}
                audio
                original={v.file.size}
                job={async (onProgress, signal) => {
                  await loadMedia();
                  const bitrate = q === 'high' ? 192_000 : 128_000;
                  const audio = to === 'wav' ? { codec: 'pcm-s16' as const } : to === 'mp3' ? { codec: 'mp3' as const, bitrate } : { codec: 'aac' as const, bitrate };
                  try {
                    return { result: await convert(v.file!, to, { video: { discard: true }, audio }, { onProgress, signal }), name: outName(v.file!.name, '', to) };
                  } catch (e) {
                    if (to === 'm4a' && /encode|left out|can’t/i.test((e as Error).message)) throw new Error('This browser can’t make M4A (AAC) audio. Choose MP3 or WAV instead.');
                    throw e;
                  }
                }}
              />
            </>
          )}
        </>
      )}
    </Stack>
  );
}
