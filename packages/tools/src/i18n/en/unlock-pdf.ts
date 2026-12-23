export default {
  drop: 'Drop a password-protected PDF here, or <u>browse</u>',
  loading: 'Loading the PDF engine…',
  notLocked: 'This PDF isn’t password-protected, so there’s nothing to unlock.',
  password: 'Password',
  unlock: 'Unlock PDF',
  unlocking: 'Unlocking…',
  /** {password} stays as it is: it is the real password of the sample. */
  samplePassword: 'The sample’s password is <b>{password}</b>.',
  restricted: 'This PDF opens without a password but limits printing, copying or editing. Removing those limits needs no password.',
  rights: 'Only remove restrictions from documents you have the right to use this way.',
  removeRestrictions: 'Remove restrictions',
  unlocked: 'Unlocked · {size}',
  fileName: '{name}-unlocked.pdf',
} as const;
