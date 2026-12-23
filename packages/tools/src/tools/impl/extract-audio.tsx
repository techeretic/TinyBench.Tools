import { useState } from 'react';
import { Dropzone, ErrorText, Note, Panel, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, tv, useVideoFile } from '../../components/VideoJob';
import { MARKS } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/extract-audio';
import { CantConvert, VIDEO_ACCEPT, convert, loadMedia, outName, type AudioFormat } from '../../lib/video';

const t = messages('extract-audio', en);
type Q = 'high' | 'medium';
const FORMATS: { value: AudioFormat; label: string }[] = [
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A' },
  { value: 'wav', label: 'WAV' },
];

export default function ExtractAudio() {
  const v = useVideoFile();
  const [to, setTo] = useState<AudioFormat>('mp3');
  const [q, setQ] = useState<Q>('high');
  const noAudio = v.info && !v.info.audioCodec;
  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load} sample="video">{v.file ? tv('dropAnother') : tv.rich('drop', MARKS)}</Dropzone>
      {v.loading && <Note aria-live="polite">{tv('reading')}</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && v.info && (
        <>
          <VideoSummary file={v.file} info={v.info} />
          {noAudio ? <ErrorText>{t('noSound')}</ErrorText> : (
            <>
              <Panel className="stack">
                <Segmented<AudioFormat> label={t('saveAs')} value={to} onChange={setTo} options={FORMATS} />
                {to !== 'wav' && <Segmented<Q> label={t('quality')} value={q} onChange={setQ} options={[{ value: 'high', label: t('high') }, { value: 'medium', label: t('medium') }]} />}
                <Note className="muted small">{t(to)}</Note>
              </Panel>
              <JobRunner
                action={t('run', { format: FORMATS.find((x) => x.value === to)!.label })}
                audio
                original={v.file.size}
                job={async (onProgress, signal) => {
                  await loadMedia();
                  const bitrate = q === 'high' ? 192_000 : 128_000;
                  const audio = to === 'wav' ? { codec: 'pcm-s16' as const } : to === 'mp3' ? { codec: 'mp3' as const, bitrate } : { codec: 'aac' as const, bitrate };
                  try {
                    return { result: await convert(v.file!, to, { video: { discard: true }, audio }, { onProgress, signal }), name: outName(v.file!.name, '', to) };
                  } catch (e) {
                    if (to === 'm4a' && e instanceof CantConvert) throw new Error(t('noM4a'));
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
