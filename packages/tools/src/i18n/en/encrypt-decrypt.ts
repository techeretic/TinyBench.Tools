/** Encrypt / Decrypt, and the errors of lib/crypt. Nothing here is part of what gets encrypted. */
export default {
  text: 'Text',
  file: 'File',
  encrypt: 'Encrypt',
  decrypt: 'Decrypt',
  encrypting: 'Encrypting…',
  decrypting: 'Decrypting…',
  toEncrypt: 'Text to encrypt…',
  toDecrypt: 'Paste encrypted text (Base64)…',
  sample: 'Meet at the north trail at 9. The gate code is 4821.',
  dropEncrypt: 'Drop a file to encrypt, or <u>browse</u>',
  dropDecrypt: 'Drop a file to decrypt, or <u>browse</u>',
  password: 'Password',
  confirm: 'Confirm password',
  /** A tick box: show the passwords as they are typed. */
  show: 'Show',
  mismatch: 'The passwords don’t match.',
  encrypted: '✓ Encrypted',
  decrypted: '✓ Decrypted',
  /** AES-256-GCM and PBKDF2-SHA-256 are names of methods. */
  about: 'AES-256-GCM with a key derived from your password (PBKDF2-SHA-256, 600,000 rounds). Decrypt here with the same password. <b>If you lose the password, the data can’t be recovered.</b>',
  notText: 'That doesn’t look like encrypted text from this tool.',
  notOurs: 'This isn’t something encrypted by this tool (or it was cut off).',
  wrong: 'Wrong password, or the data has been changed.',
  /** The name of a decrypted file that had none. */
  unnamed: 'decrypted',
} as const;
