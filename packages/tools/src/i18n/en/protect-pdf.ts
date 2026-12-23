/** What this tool promises, and what it doesn't: see `limits` and `forgotten`. */
export default {
  loading: 'Loading the PDF engine…',
  already: 'This PDF is already password-protected. Remove the password first with <link>Unlock PDF</link>.',
  password: 'Password',
  repeat: 'Repeat password',
  show: 'Show password',
  mismatch: 'The passwords don’t match.',
  forgotten: 'There is no way to recover a forgotten password, so keep it somewhere safe. A long passphrase is stronger than a short, complex one.',
  /** Above three boxes to tick: print, copy, edit. */
  allow: 'After opening, allow people to',
  print: 'Print',
  copy: 'Copy text and images',
  edit: 'Edit, comment, fill forms and rearrange pages',
  limits: 'Most PDF readers honor these limits, but they are a request, not a lock: anyone who can open the file could remove them with the right software.',
  protect: 'Protect PDF',
  encrypting: 'Encrypting…',
  protected: 'Protected with AES-256 · {size}',
  fileName: '{name}-protected.pdf',
} as const;
