import { useState } from 'react';
import { Dropzone, ErrorText, Note, Panel, Segmented, Stack } from '../../components/ds';
import { JobRunner, VideoSummary, tv, useVideoFile } from '../../components/VideoJob';
import { MARKS } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/convert-video';
import { VIDEO_ACCEPT, convert, outName, type Container } from '../../lib/video';

const t = messages('convert-video', en);
const FORMATS: { value: Container; label: string }[] = [
  { value: 'mp4', label: 'MP4' },
  { value: 'webm', label: 'WebM' },
  { value: 'mov', label: 'MOV' },
  { value: 'mkv', label: 'MKV' },
];

export default function ConvertVideo() {
  const v = useVideoFile();
  const [to, setTo] = useState<Container>('mp4');
  const format = FORMATS.find((x) => x.value === to)!.label;
  return (
    <Stack>
      <Dropzone accept={VIDEO_ACCEPT} multiple={false} onFiles={v.load} sample="video">{v.file ? tv('dropAnother') : t.rich('drop', MARKS)}</Dropzone>
      {v.loading && <Note aria-live="polite">{tv('reading')}</Note>}
      {v.error && <ErrorText>{v.error}</ErrorText>}
      {v.file && v.info && (
        <>
          <VideoSummary file={v.file} info={v.info} />
          <Panel className="stack">
            <Segmented<Container> label={t('convertTo')} value={to} onChange={setTo} options={FORMATS} />
            <Note className="muted small">{t(to)} {t('copied', { format })}</Note>
          </Panel>
          <JobRunner
            action={t('run', { format })}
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
