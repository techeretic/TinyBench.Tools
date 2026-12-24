/**
 * @pshetye/tools design system: React building blocks for tools.
 *
 * Every component renders the shared CSS classes in src/styles/global.css, which
 * read only tokens from src/styles/tokens.css. So a component never sets a color
 * itself, and a theme restyles all of them by redefining tokens.
 *
 * Use these in new tools (and when touching old ones) instead of inline styles.
 * Live reference: /design/
 */
import { useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import Icon from '../Icon';
import { number, parseNumber, plainNumber } from '../../i18n';
import type { IconName } from '../../lib/icons';
import { tu } from '../ui';

export { CopyButton, Segmented, Dropzone, SampleButton, SizeResult, downloadBlob, formatBytes } from '../ui';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ---------- Actions ---------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost';
  /** Icon name from src/lib/icons.ts, shown before the label. */
  icon?: IconName;
  compact?: boolean;
  active?: boolean;
};
export function Button({ variant = 'default', icon, compact, active, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={cx('btn', variant !== 'default' && variant, compact && 'compact', active && 'active', className)} {...rest}>
      {icon && <Icon name={icon} size={15} />}
      {children}
    </button>
  );
}

/** Icon-only button. `label` is required: it becomes the accessible name and tooltip. */
export function IconButton({ icon, label, className, ...rest }: Omit<ButtonProps, 'children' | 'icon'> & { icon: IconName; label: string }) {
  return <Button variant="ghost" compact className={className} aria-label={label} title={label} {...rest}><Icon name={icon} size={16} /></Button>;
}

/* ---------- Layout ---------- */

/** Vertical flow with the standard gap. */
export function Stack({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('stack', className)} {...rest} />;
}

/**
 * Wrapping horizontal row. Children grow to fill; `Fixed` children (and buttons) keep
 * their size. Aligns to the bottom by default so labels above inputs line up.
 */
export function Row({ align = 'end', spaced, bar, className, ...rest }: HTMLAttributes<HTMLDivElement> & { align?: 'end' | 'center' | 'start'; spaced?: boolean; bar?: boolean }) {
  return <div className={cx('row', align === 'center' && 'center', align === 'start' && 'start', spaced && 'mt', bar && 'bar', className)} {...rest} />;
}

/** A child of Row that keeps its natural (or given) width instead of growing. */
export function Fixed({ width, push, className, style, ...rest }: HTMLAttributes<HTMLDivElement> & { width?: number; push?: boolean }) {
  return <div className={cx('shrink', push && 'push', className)} style={width ? { width, ...style } : style} {...rest} />;
}

export function Grid2({ top, className, ...rest }: HTMLAttributes<HTMLDivElement> & { top?: boolean }) {
  return <div className={cx('grid-2', top && 'top', className)} {...rest} />;
}

/* ---------- Surfaces ---------- */

/** A bordered card. `result` animates in (use for outputs); `bleed` removes padding. */
export function Panel({ result, bleed, className, ...rest }: HTMLAttributes<HTMLDivElement> & { result?: boolean; bleed?: boolean }) {
  return <div className={cx('panel', result && 'result-card', bleed && 'bleed', className)} {...rest} />;
}

/* ---------- Text ---------- */

/** Small muted helper text. */
export function Note({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cx('note', className)} {...rest} />;
}

/** Something to know before relying on a result. Stands out more than `Note`, and isn't an error. */
export function Warning({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div role="note" className={cx('warn-note', className)} {...rest}><Icon name="info" size={18} /><div>{children}</div></div>;
}

export function ErrorText({ children }: { children?: ReactNode }) {
  return children ? <p className="error" role="alert">{children}</p> : null;
}

export function OkText({ children }: { children?: ReactNode }) {
  return children ? <p className="ok">{children}</p> : null;
}

/** Preformatted output block (wraps, breaks long tokens). */
export function Output({ className, ...rest }: HTMLAttributes<HTMLPreElement>) {
  return <pre className={cx('output', className)} {...rest} />;
}

/* ---------- Form fields ---------- */

/** Label + control. Pass the control's id as `htmlFor`. */
export function Field({ label, htmlFor, hint, children, className }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="note" style={{ marginTop: 4 }}>{hint}</p>}
    </div>
  );
}

/** Checkbox with its label to the right. `atInput` lines it up with inputs in a Row. */
export function Checkbox({ label, atInput, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode; atInput?: boolean }) {
  return (
    <label className={cx('check shrink', atInput && 'at-input', className)}>
      <input type="checkbox" {...rest} /> {label}
    </label>
  );
}

/**
 * A field for a number, read the way it was typed: with a decimal comma or a point. A browser's own
 * number field drops the comma it doesn't expect, so "12,50" became 1250. What isn't a number (or is
 * outside `min` and `max`) changes nothing, and leaving the field shows the number that is used.
 */
export function NumberInput({ value, onValue, ...rest }: NumberProps & { value: number; onValue: (v: number) => void }) {
  return <NumberField {...rest} value={value} empty={0} onValue={(v) => onValue(v ?? 0)} />;
}

/** A NumberInput that can also be left empty: `undefined`, for "the default". */
export function OptionalNumberInput({ value, onValue, ...rest }: NumberProps & { value: number | undefined; onValue: (v: number | undefined) => void }) {
  return <NumberField {...rest} value={value} empty={undefined} onValue={onValue} />;
}

type NumberProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'onBlur' | 'min' | 'max' | 'inputMode'> & { min?: number; max?: number; whole?: boolean };
/** `empty` is what a field with nothing in it means. */
function NumberField({ value, onValue, empty, min = -Infinity, max = Infinity, whole, ...rest }: NumberProps & { value: number | undefined; empty: number | undefined; onValue: (v: number | undefined) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const read = (s: string): number | undefined => {
    const n = s.trim() ? parseNumber(s) : empty;
    return n === undefined || (n >= min && n <= max && (whole ? Number.isInteger(n) : Number.isFinite(n))) ? n : NaN;
  };
  const wrong = (n: number | undefined) => n !== undefined && isNaN(n);
  return (
    <input {...rest} type="text" inputMode={whole ? 'numeric' : 'decimal'} autoComplete="off" value={typed ?? (value === undefined ? '' : plainNumber(value))}
      aria-invalid={typed !== null && wrong(read(typed)) ? true : undefined}
      onChange={(e) => { setTyped(e.target.value); const n = read(e.target.value); if (!wrong(n)) onValue(n); }}
      onBlur={() => setTyped(null)} />
  );
}

/** Range input whose label shows the current value. */
/** `unit` follows the number as it is (" mm", "×"); a percent sign goes where the language puts it. */
export function Slider({ id, label, value, unit = '', shown, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & { id: string; label: string; value: number; unit?: string; shown?: string; onValue: (v: number) => void }) {
  return (
    <div>
      <label htmlFor={id}>{tu('setting', { label, value: shown ?? (unit === '%' ? tu('percent', { n: value }) : number(value, { useGrouping: false }) + unit) })}</label>
      <input id={id} type="range" value={value} onChange={(e) => onValue(Number(e.target.value))} {...rest} />
    </div>
  );
}

/** Native color picker in one of three sizes, optionally with an inline label. */
export function ColorInput({ size = 'sm', label, value, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'onChange'> & { size?: 'sm' | 'md' | 'lg'; label?: ReactNode; value: string; onValue: (v: string) => void }) {
  const input = <input type="color" className={`color-${size}`} value={value} onChange={(e) => onValue(e.target.value)} {...rest} />;
  return label ? <label className="check shrink">{label} {input}</label> : input;
}

/* ---------- Data display ---------- */

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid">{children}</div>;
}
export function Stat({ value, label }: { value: ReactNode; label: ReactNode }) {
  return <div className="stat"><b>{value}</b><span>{label}</span></div>;
}

/** Key/value list. */
export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {items.map(([k, v], i) => <div key={i} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

export function Chips({ children, flush = true }: { children: ReactNode; flush?: boolean }) {
  return <div className={cx('chips', flush && 'flush')}>{children}</div>;
}
export function Chip({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx('chip', className)} {...rest} />;
}

/** A horizontal meter. `label` names it for screen readers. */
export function Meter({ value, color, label }: { value: number; color?: string; label: string }) {
  return <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value}><div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color ?? 'var(--cat)' }} /></div>;
}

/** On/off switch (role="switch"). Use for settings that apply immediately. */
export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (on: boolean) => void; label: string; id?: string }) {
  return (
    <button type="button" id={id} role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  );
}

/** A settings row: title and description on the left, control on the right. */
export function SettingRow({ title, children, control }: { title: ReactNode; children?: ReactNode; control: ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-txt"><b>{title}</b>{children && <span>{children}</span>}</div>
      <div className="setting-ctl">{control}</div>
    </div>
  );
}
