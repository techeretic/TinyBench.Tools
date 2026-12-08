import { useState } from 'react';
import { Dropzone, downloadBlob, formatBytes, Segmented } from '../../components/ui';
import { EXT, reencode, renameExt, type OutType } from '../../lib/image';
import { Button, Fixed, Note, Panel, Row, Stack } from '../../components/ds';
import { kindOf } from '../../lib/photo-kind';
import { handOffFiles } from '../../lib/handoff';
import { toolsConfig } from '../../config';

interface Done { name: string; blob: Blob; url: string; error?: string }

export default function ImageConverter() {
  const [format, setFormat] = useState<OutType>('image/webp');
  const [quality, setQuality] = useState(0.9);
  const [bg, setBg] = useState('#ffffff');
  const [results, setResults] = useState<Done[]>([]);
  const [busy, setBusy] = useState(false);
  // HEIC and camera RAW files this browser can't read: offered to HEIC & RAW Converter (TOOL-129).
  const [elsewhere, setElsewhere] = useState<File[]>([]);

  const convert = async (files: File[]) => {
    setBusy(true);
    const out: Done[] = [];
    const other: File[] = [];
    for (const f of files.filter((x) => x.type.startsWith('image/') || /\.(heic|heif|avif|bmp|gif|ico|svg)$/i.test(x.name) || kindOf(x) === 'raw')) {
      try {
        if (kindOf(f) === 'raw') throw new Error('raw');
        const { blob } = await reencode(f, format, quality, 0, bg);
        out.push({ name: renameExt(f.name, EXT[format]), blob, url: URL.createObjectURL(blob) });
      } catch {
        if (kindOf(f) !== 'other') other.push(f);
        else out.push({ name: f.name, blob: new Blob(), url: '', error: 'This browser cannot read that image format.' });
      }
    }
    setElsewhere(other);
    setResults((cur) => [...out, ...cur]);
    setBusy(false);
  };

  return (
    <Stack>
      <Row>
        <Fixed><label>Convert to</label>
          <Segmented value={format} onChange={setFormat} options={[{ value: 'image/png', label: 'PNG' }, { value: 'image/jpeg', label: 'JPEG' }, { value: 'image/webp', label: 'WebP' }]} />
        </Fixed>
        {format !== 'image/png' && <div><label>Quality: {Math.round(quality * 100)}%</label><input type="range" min={0.3} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /></div>}
        {format === 'image/jpeg' && <Fixed><label>Background (for transparency)</label><input className="u-w-64-h-40" type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></Fixed>}
      </Row>
      <p className="muted small">Settings apply to the next files you add.</p>
      <Dropzone accept="image/*" onFiles={convert}>{busy ? 'Converting…' : <>Drop images to convert to {EXT[format].toUpperCase()}, or <u>browse</u></>}</Dropzone>
      {elsewhere.length > 0 && (
        <Panel className="stack" data-testid="ic-elsewhere">
          <Note>{elsewhere.length === 1 ? `${elsewhere[0].name} is a` : `${elsewhere.length} files are`} phone HEIC or camera RAW {elsewhere.length === 1 ? 'photo' : 'photos'}, which this browser can’t open itself. HEIC & RAW Converter can.</Note>
          <Row><Button variant="primary" onClick={async () => { await handOffFiles('heic-raw-converter', elsewhere); location.href = toolsConfig().href({ tool: 'heic-raw-converter' }); }}>Open in HEIC & RAW Converter</Button></Row>
        </Panel>
      )}
      {results.length > 0 && (
        <Panel>
          <table className="list"><tbody>
            {results.map((r, i) => (
              <tr key={i}>
                <td className="u-w-56">{r.url && <img className="u-w-48-h-48-fit-cover-r-6" src={r.url} alt="" />}</td>
                <td className="break">{r.name}</td>
                <td>{r.error ? <span className="error">{r.error}</span> : formatBytes(r.blob.size)}</td>
                <td className="u-w-120">{!r.error && <Button onClick={() => downloadBlob(r.blob, r.name)}>Download</Button>}</td>
              </tr>
            ))}
          </tbody></table>
          <Row spaced>
            <Button variant="primary" onClick={() => results.forEach((r) => !r.error && downloadBlob(r.blob, r.name))}>Download all</Button>
            <Button onClick={() => setResults([])}>Clear</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
