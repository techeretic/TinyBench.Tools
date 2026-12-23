import { useEffect, useState } from 'react';
import Icon from '../../components/Icon';
import { downloadBlob, Dropzone, formatBytes, MARKS, Segmented, tu } from '../../components/ui';
import { encodeCanvas, EXT, sameType, type OutType } from '../../lib/image';
import { Button, Row, Stack } from '../../components/ds';
import CropStage, { drawTurned, fitRect, NO_TURN, TurnControls, turnedSize, type Rect, type Turn } from '../../components/CropStage';
import { messages } from '../../i18n';
import en from '../../i18n/en/image-cropper';
import imageEn from '../../i18n/en/image';

const t = messages('image-cropper', en);
const ti = messages('image', imageEn);

type Fmt = 'same' | OutType;

export default function ImageCropper() {
  const [file, setFile] = useState<File | null>(null);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [turn, setTurn] = useState<Turn>(NO_TURN);
  const [ratio, setRatio] = useState(0);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const [fmt, setFmt] = useState<Fmt>('same');
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [error, setError] = useState('');

  const { W, H } = bmp ? turnedSize(bmp.width, bmp.height, turn) : { W: 0, H: 0 };

  useEffect(() => { if (bmp) setRect(fitRect(W, H, ratio)); }, [bmp, turn.rot, ratio, W, H]);
  useEffect(() => { setResult((r) => { if (r) URL.revokeObjectURL(r.url); return null; }); }, [rect, fmt, turn]);
  useEffect(() => () => bmp?.close(), [bmp]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith('image/') || /\.(avif|heic|bmp)$/i.test(x.name));
    if (!f) return;
    setError('');
    try {
      const b = await createImageBitmap(f, { imageOrientation: 'from-image' });
      setFile(f); setTurn(NO_TURN); setBmp(b);
    } catch { setError(ti('unreadable')); }
  };

  const crop = async () => {
    if (!file || !bmp) return;
    const out = drawTurned(bmp, turn, rect);
    const type = fmt === 'same' ? sameType(file) : fmt;
    try {
      const blob = await encodeCanvas(out, type, 0.92);
      setResult({ blob, url: URL.createObjectURL(blob), name: t('croppedFile', { name: file.name.replace(/\.[^.]+$/, ''), ext: EXT[type] }) });
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <Stack>
      <Dropzone sample="photo" accept="image/*" multiple={false} onFiles={load}>{file ? tu.rich('dropReplace', MARKS, { name: file.name, size: formatBytes(file.size) }) : ti.rich('drop', MARKS)}</Dropzone>
      {error && <p className="error">{error}</p>}
      {bmp && (
        <>
          <Row align="center">
            <TurnControls ratio={ratio} onRatio={setRatio} turn={turn} onTurn={setTurn} />
          </Row>
          <CropStage src={bmp} turn={turn} W={W} H={H} ratio={ratio} rect={rect} onRect={setRect} />
          <Row align="center">
            <span className="mono small shrink">{t.rich('size', { muted: (c) => <span className="muted">{c}</span> }, { w: String(rect.w), h: String(rect.h), W: String(W), H: String(H) })}</span>
            <Button variant="ghost" onClick={() => setRect(fitRect(W, H, ratio))}>{tu('reset')}</Button>
            <span className="shrink push">
              <Segmented<Fmt> value={fmt} onChange={setFmt} options={[{ value: 'same', label: t('sameFormat') }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }, { value: 'image/webp', label: 'WebP' }]} />
            </span>
            <Button variant="primary" onClick={crop}><Icon name="crop" size={15} />{t('crop')}</Button>
          </Row>
          {result && (
            <div className="panel result-card row center">
              <img className="u-maxw-120-maxh-90-r-6-flex-0-0-auto" src={result.url} alt={t('result')} />
              <span className="break">{result.name}<div className="muted small">{rect.w} × {rect.h}px · {formatBytes(result.blob.size)}</div></span>
              <Button variant="primary" onClick={() => downloadBlob(result.blob, result.name)}><Icon name="download" size={15} />{tu('download')}</Button>
            </div>
          )}
        </>
      )}
    </Stack>
  );
}
