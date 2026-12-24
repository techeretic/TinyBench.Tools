// Text files that aren't UTF-8. File.text() turns every "é" of an older file into "�" without a word.

/**
 * A file's text. `declared` finds the encoding the file names itself (in an XML declaration, say).
 * Without one: UTF-16 by its byte order mark, UTF-8 if it is valid, and otherwise Windows-1252, which
 * is what spreadsheets in Western Europe and the Americas write.
 */
export async function readText(file: Blob, declared?: (start: string) => string | undefined): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mark = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '';
  if (mark) return new TextDecoder(mark).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* another encoding */ }
  const name = declared?.(new TextDecoder('latin1').decode(bytes.subarray(0, 200)));
  try { if (name && !/^utf-?8$/i.test(name)) return new TextDecoder(name).decode(bytes); } catch { /* an unknown name */ }
  return new TextDecoder('windows-1252').decode(bytes);
}
