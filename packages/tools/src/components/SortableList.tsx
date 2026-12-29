import { useRef, useState, type ReactNode } from 'react';
import { tu } from './ui';

/** A vertical list reorderable by drag-and-drop or ↑/↓ buttons. */
export default function SortableList<T>({ items, onChange, getKey, render, label, onMove, canReorder, disabled }: {
  items: T[];
  onChange: (items: T[]) => void;
  getKey: (item: T) => string | number;
  render: (item: T, index: number) => ReactNode;
  /** Names the item in its buttons' labels ("Move Resize up"). */
  label?: (item: T) => string;
  /** Told after a move, e.g. to announce it. */
  onMove?: (item: T, to: number) => void;
  /** Whether a new order is allowed. A refused move doesn't happen, and its button is disabled. */
  canReorder?: (items: T[]) => boolean;
  /** Nothing can be moved or removed for now. */
  disabled?: boolean;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  /** After a removal the button that had focus is gone: focus goes to the item now in its place, or the one before. */
  const remove = (i: number) => {
    onChange(items.filter((_, j) => j !== i));
    requestAnimationFrame(() => {
      const rows = list.current?.querySelectorAll<HTMLElement>(':scope > li');
      rows?.[Math.min(i, rows.length - 1)]?.querySelector<HTMLElement>(':scope > button:last-of-type')?.focus();
    });
  };
  const moved = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return null;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    return canReorder && !canReorder(next) ? null : { next, x };
  };
  const move = (from: number, to: number) => {
    const m = moved(from, to);
    if (!m) return false;
    onChange(m.next);
    onMove?.(m.x, to);
    return true;
  };
  return (
    <ul ref={list} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((item, i) => (
        <li
          key={getKey(item)}
          draggable={!disabled}
          onDragStart={() => setDrag(i)}
          onDragOver={(e) => { e.preventDefault(); if (drag !== null && drag !== i && move(drag, i)) setDrag(i); }}
          onDragEnd={() => setDrag(null)}
          className="panel"
          style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0.75rem', cursor: disabled ? undefined : 'grab', opacity: drag === i ? 0.5 : 1 }}
        >
          <span className="muted" aria-hidden>⋮⋮</span>
          <div style={{ flex: 1, minWidth: 0 }}>{render(item, i)}</div>
          <button type="button" className="btn ghost" onClick={() => move(i, i - 1)} disabled={disabled || !moved(i, i - 1)} aria-label={label ? tu('moveItemUp', { item: label(item) }) : tu('moveUp')}>↑</button>
          <button type="button" className="btn ghost" onClick={() => move(i, i + 1)} disabled={disabled || !moved(i, i + 1)} aria-label={label ? tu('moveItemDown', { item: label(item) }) : tu('moveDown')}>↓</button>
          <button type="button" className="btn ghost" onClick={() => remove(i)} disabled={disabled} aria-label={label ? tu('removeItem', { item: label(item) }) : tu('remove')}>✕</button>
        </li>
      ))}
    </ul>
  );
}
