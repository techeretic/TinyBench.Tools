import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { confettiFrom, countTo } from '../lib/celebrate';
import Icon from './Icon';
import { useToolSlug } from '../lib/tool-context';
import { takeHandOff } from '../lib/handoff';

export function CopyButton({ text, label = 'Copy', className = 'btn' }: { text: string; label?: string; className?: string }) {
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
            Copied
          </>
        ) : (
          <><Icon name="copy" size={15} />{label}</>
        )}
      </button>
      {done ? <span key={done} className="fly-dot" aria-hidden="true" /> : null}
      <span className="sr-only" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{done ? 'Copied to clipboard' : ''}</span>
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

export function Dropzone({ accept, multiple = true, onFiles, children }: { accept?: string; multiple?: boolean; onFiles: (files: File[]) => void; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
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
  return (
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
        <span className="dz-title">{children ?? <>Drop {multiple ? 'files' : 'a file'} here, or <u>browse</u></>}</span>
        <span className="dz-sub">Nothing is uploaded. It stays on this device.</span>
      </div>
      <div className="dz-over" aria-hidden="true">
        <span className="tile solid"><Icon name="download" size={22} stroke={2.2} /></span>
        Let go to add {multiple ? 'them' : 'it'}
      </div>
    </div>
  );
}

/**
 * "Watch the size drop": counts the new size down from the original, then pops a
 * savings badge. Confetti when the file shrank by more than 80%.
 */
export function SizeResult({ before, after, children }: { before: number; after: number; children?: ReactNode }) {
  const [shown, setShown] = useState(before);
  const [done, setDone] = useState(false);
  const badge = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    setDone(false);
    const cancel = countTo(before, after, setShown, 900);
    const t = setTimeout(() => setDone(true), 900);
    return () => { cancel(); clearTimeout(t); };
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
            {saved > 0.005 ? `−${Math.round(saved * 100)}% smaller` : saved < -0.005 ? `+${Math.round(-saved * 100)}% larger` : 'Same size'}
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

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(2)} MB`;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label>{label}</label>
      {children}
    </div>
  );
}
