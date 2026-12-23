import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { confettiFrom, countTo } from '../lib/celebrate';
import Icon from './Icon';
import { useToolSlug } from '../lib/tool-context';
import { takeHandOff } from '../lib/handoff';
import type { Sample } from '../lib/samples';
import { messages } from '../i18n';
import en from '../i18n/en/ui';
import { formatBytes } from '../lib/bytes';

const t = messages('ui', en);
/** The shared words and parts, for tools: tu('download'). */
export { t as tu, formatBytes };
/** For t.rich(): <u> and <b> in a message as they are. */
export const MARKS = { u: (c: string) => <u>{c}</u>, b: (c: string) => <b>{c}</b> };

export function CopyButton({ text, label = t('copy'), className = 'btn' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(0); // non-zero = copied; changes each copy to replay the animation
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(Date.now());
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(0), 1500);
    } catch {
      /* clipboard blocked */
    }
  }, [text]);
  return (
    <span className="copy-wrap">
      <button type="button" className={className + (done ? ' copied' : '')} onClick={copy} disabled={!text}>
        {done ? (
          <>
            <svg key={done} className="copy-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            {t('copied')}
          </>
        ) : (
          <><Icon name="copy" size={15} />{label}</>
        )}
      </button>
      {done ? <span key={done} className="fly-dot" aria-hidden="true" /> : null}
      <span className="sr-only" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{done ? t('copiedAnnounce') : ''}</span>
    </span>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Dropzone({ accept, multiple = true, onFiles: give, note, sample, onSample, children }: { accept?: string; multiple?: boolean; onFiles: (files: File[]) => void; /** Offer "Try with a sample" until a file is opened: a kind of sample, or a function that makes one. */ sample?: Sample | (() => Promise<File[]>); /** Called after the sample is handed over, e.g. to suggest a question. */ onSample?: () => void; /** Instead of "Nothing is uploaded", for a tool where that isn't the whole story. */ note?: string; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(false);
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState(false);
  const onFiles = (files: File[]) => { if (files.length) setOpened(true); give(files); };
  const trySample = async () => {
    setMaking(true); setFailed(false);
    try { onFiles(typeof sample === 'function' ? await sample() : await (await import('../lib/samples')).sampleFiles(sample!)); onSample?.(); } catch { setFailed(true); } finally { setMaking(false); }
  };
  // Files handed over from another page (e.g. a site's "drop a file" router) open here, once.
  const slug = useToolSlug();
  const got = useRef(onFiles);
  got.current = onFiles;
  useEffect(() => {
    if (!slug) return;
    let live = true;
    takeHandOff(slug).then((files) => { if (live && files) got.current(multiple ? files : files.slice(0, 1)); });
    return () => { live = false; };
  }, [slug, multiple]);
  const depth = useRef(0); // dragenter/leave fire for children too; count to avoid flicker
  const [over, setOver] = useState(false);
  const isPdf = accept?.includes('pdf');
  const isImage = accept?.includes('image');
  const area = (
    <div
      className={'dropzone' + (over ? ' over' : '')}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); onFiles([...e.dataTransfer.files]); }}
    >
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <div className="dz-art" aria-hidden="true">
        <div className="dz-back" />
        <div className="dz-front">{isPdf ? <b style={{ fontSize: 10 }}>PDF</b> : <Icon name={isImage ? 'images' : 'pdf'} size={18} />}</div>
      </div>
      <div>
        <span className="dz-title">{children ?? t.rich(multiple ? 'dropFiles' : 'dropFile', MARKS)}</span>
        <span className="dz-sub">{note ?? t('dropPrivate')}</span>
      </div>
      <div className="dz-over" aria-hidden="true">
        <span className="tile solid"><Icon name="download" size={22} stroke={2.2} /></span>
        {t(multiple ? 'dropMany' : 'dropOne')}
      </div>
    </div>
  );
  // Not inside the drop area, which is a button itself.
  return <>{area}{sample && !opened && <button type="button" className="btn dz-sample" disabled={making} onClick={trySample}>{t(making ? 'preparingSample' : 'trySample')}</button>}{failed && !opened && <p className="error small" role="alert">{t('sampleFailed')}</p>}</>;
}

/**
 * "Watch the size drop": counts the new size down from the original, then pops a
 * savings badge. Confetti when the file shrank by more than 80%.
 */
/** "Try with a sample" for a tool whose input is text: fills it in with an example. */
export function SampleButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="btn compact" onClick={onClick}>{t('trySample')}</button>;
}

export function SizeResult({ before, after, children }: { before: number; after: number; children?: ReactNode }) {
  const [shown, setShown] = useState(before);
  const [done, setDone] = useState(false);
  const badge = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    setDone(false);
    const cancel = countTo(before, after, setShown, 900);
    const timer = setTimeout(() => setDone(true), 900);
    return () => { cancel(); clearTimeout(timer); };
  }, [before, after]);
  const saved = before ? 1 - after / before : 0;
  useEffect(() => {
    if (done && saved > 0.8) confettiFrom(badge.current);
  }, [done, saved]);
  return (
    <div className="panel result-card">
      <div className="size-drop">
        <span className="before">{formatBytes(before)}</span>
        <span className="after">{formatBytes(Math.round(shown))}</span>
        {done && (
          <span ref={badge} className={'savings' + (saved > 0.005 ? '' : ' worse')}>
            {saved > 0.005 ? t('smaller', { percent: Math.round(saved * 100) }) : saved < -0.005 ? t('larger', { percent: String(Math.round(-saved * 100)) }) : t('sameSize')}
          </span>
        )}
      </div>
      {children && <div className="row mt">{children}</div>}
    </div>
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A Dropzone's text: the open file, or "Drop a PDF here" (or a file). `about` is what follows its name, if not just the size. */
export const DropText = ({ file, pdf, about }: { file?: File | null; pdf?: boolean; about?: string }) =>
  <>{file ? t.rich('dropReplace', MARKS, { name: file.name, size: about ?? formatBytes(file.size) }) : t.rich(pdf ? 'dropPdf' : 'dropFile', MARKS)}</>;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label>{label}</label>
      {children}
    </div>
  );
}
