import { iconSvg, type IconName } from '../lib/icons';

/** Static, trusted SVG markup from src/lib/icons.ts. */
export default function Icon({ name, size = 16, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return <span className="icon" style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: iconSvg(name, size, stroke) }} />;
}
