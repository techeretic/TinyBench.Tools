// qpdf (WASM) for encrypting and decrypting PDFs, which pdf-lib can't do.
// It runs in qpdf-worker.js (copied by `tools-assets`); the 1.3 MB module loads on first use only.
import { assetUrl } from '../config';

export interface QpdfResult { code: number; output: Uint8Array | null; log: string[] }

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: QpdfResult) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(assetUrl('qpdf-worker.js'));
    worker.onmessage = (e: MessageEvent<QpdfResult & { id: number }>) => {
      const { id, ...r } = e.data;
      pending.get(id)?.(r);
      pending.delete(id);
    };
    worker.onerror = () => {
      for (const resolve of pending.values()) resolve({ code: 99, output: null, log: ['Could not load the PDF engine.'] });
      pending.clear();
      worker = null;
    };
  }
  return worker;
}

/** Run qpdf with the given arguments. The input is available as /in.pdf; write output to /out.pdf. */
export function runQpdf(args: string[], input: Uint8Array): Promise<QpdfResult> {
  const id = ++seq;
  const copy = input.slice();
  return new Promise((resolve) => {
    pending.set(id, resolve);
    getWorker().postMessage({ id, args, input: copy }, [copy.buffer]);
  });
}

/** qpdf exit codes: 0 ok, 3 ok with warnings, 2 error. */
export const succeeded = (r: QpdfResult) => (r.code === 0 || r.code === 3) && !!r.output;

const invalidPassword = (r: QpdfResult) => r.log.some((l) => /invalid password/i.test(l));

export type Protection = 'none' | 'restrictions' | 'password';

/**
 * Whether a PDF is encrypted, and if so whether it needs a password to open
 * ('restrictions' = only an owner password limiting printing/copying/editing).
 */
export async function protection(bytes: Uint8Array): Promise<Protection> {
  // --show-encryption without a password separates all three cases. (--is-encrypted can't:
  // it exits 2 both for "not encrypted" and for "can't open without a password".)
  const r = await runQpdf(['--show-encryption', '/in.pdf'], bytes);
  if (invalidPassword(r)) return 'password';
  if (r.code === 0 || r.code === 3) return r.log.some((l) => /not encrypted/i.test(l)) ? 'none' : 'restrictions';
  throw new Error('Could not read this PDF. It may be damaged.');
}

export class WrongPassword extends Error {
  constructor() { super('That password is not correct.'); }
}

/** Remove encryption. With no password, only works when there is no open password. */
export async function decrypt(bytes: Uint8Array, password = ''): Promise<Uint8Array> {
  const args = password ? [`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'] : ['--decrypt', '/in.pdf', '/out.pdf'];
  const r = await runQpdf(args, bytes);
  if (succeeded(r)) return r.output!;
  if (invalidPassword(r)) throw new WrongPassword();
  throw new Error('Could not unlock this PDF. ' + (r.log.at(-1) ?? ''));
}

export interface Permissions { print: boolean; copy: boolean; edit: boolean }

const randomPassword = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));

/**
 * Encrypt with AES-256. The owner password (needed to lift the restrictions in
 * readers that honor them) is random and never shown.
 */
export async function encrypt(bytes: Uint8Array, userPassword: string, perms: Permissions): Promise<Uint8Array> {
  const args = [
    '--encrypt',
    `--user-password=${userPassword}`,
    `--owner-password=${randomPassword()}`,
    '--bits=256',
    `--print=${perms.print ? 'full' : 'none'}`,
    `--extract=${perms.copy ? 'y' : 'n'}`,
    `--modify=${perms.edit ? 'all' : 'none'}`,
    '--',
    '/in.pdf',
    '/out.pdf',
  ];
  const r = await runQpdf(args, bytes);
  if (succeeded(r)) return r.output!;
  if (invalidPassword(r)) throw new Error('This PDF is already password-protected. Remove the password first with Unlock PDF.');
  throw new Error('Could not protect this PDF. ' + (r.log.at(-1) ?? ''));
}
