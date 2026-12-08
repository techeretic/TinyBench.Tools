// Which photos need HEIC & RAW Converter (TOOL-129): kept tiny so other tools (Image Converter,
// the drop router) can check a file without loading the converter.

export const RAW_EXT = ['dng', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'raf', 'rw2', 'rwl', 'orf', 'pef', 'srw', 'x3f', '3fr', 'fff', 'iiq', 'mos', 'mef', 'mrw', 'erf', 'kdc', 'dcr', 'raw'];
export type Kind = 'heic' | 'raw' | 'other';

export function kindOf(f: { name: string; type: string }): Kind {
  const ext = f.name.toLowerCase().split('.').pop() ?? '';
  if (/^image\/hei[cf](-sequence)?$/.test(f.type) || ['heic', 'heif', 'hif'].includes(ext)) return 'heic';
  if (RAW_EXT.includes(ext) || /^image\/(x-)?(adobe-dng|dng|canon|nikon|sony|fuji|panasonic|olympus|pentax)/.test(f.type)) return 'raw';
  return 'other';
}
