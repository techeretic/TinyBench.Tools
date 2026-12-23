export default {
  secret: 'Secret (Base32)',
  newSecret: '↻ New secret',
  badSecret: 'A secret uses only the letters A–Z and digits 2–7 (Base32).',
  current: 'Current code',
  timer: 'Seconds until the next code',
  /** {left} is a number of seconds. The other two are codes. */
  around: '{left}s left · previous <mono>{previous}</mono> · next <mono>{next}</mono>',
  copyCode: 'Copy code',
  check: 'Check a code from your app',
  match: '✓ Matches the current code.',
  adjacent: 'Matches the previous or next code: your device clock is slightly off, which most servers allow.',
  noMatch: 'Doesn’t match. Check the secret, digits, period and algorithm.',
  qr: 'QR code to add this secret to an authenticator app',
  /** Who the code is for, and whose it is: authenticator apps show both. */
  issuer: 'Issuer',
  account: 'Account',
  /** The first of two buttons: "6 digits" and "8". */
  sixDigits: '6 digits',
  seconds: '{n} s',
  defaults: 'Most apps (Google Authenticator, 1Password, Authy) expect the defaults: 6 digits, 30 seconds, SHA-1.',
} as const;
