export default {
  type: 'Key type',
  /** The comment at the end of a public key: usually who and where it is for. */
  comment: 'Comment',
  commentHint: 'you@laptop',
  generate: 'Generate key pair',
  another: 'Generate another',
  generating: 'Generating…',
  noEd25519: 'This browser can’t make Ed25519 keys, so only RSA is offered. Current versions of the major browsers support Ed25519.',
  chooseRsa: 'This browser can’t make Ed25519 keys. Choose RSA instead.',
  rsaSlow: 'RSA keys take a moment to generate, longest for 4096-bit. Ed25519 is shorter, faster and the usual choice today.',
  failed: 'Could not generate the key.',
  public: 'Public key',
  /** {path} is a file. */
  publicAbout: 'Put this on servers and sites you log in to, for example in <code>{path}</code>. It’s safe to share.',
  private: 'Private key',
  /** {path} is a file, {chmod} and {keygen} are commands to copy. */
  privateAbout: 'Keep this secret, and don’t share it with anyone. Save it as <code>{path}</code>, then run <code>{chmod}</code>. It has no passphrase; to add one, run <code>{keygen}</code>.',
  fingerprint: 'Fingerprint',
  /** {keygen} is a command. */
  fingerprintAbout: 'Matches what <code>{keygen}</code> and servers show for this key, so you can check you’re looking at the same one.',
  /** "Randomart" is what ssh-keygen calls the picture it draws of a key. */
  randomart: 'Randomart image of the key',
  privacy: 'Keys are made by your browser’s built-in cryptography and never leave this page. Nothing is stored: once you leave, the private key is gone unless you saved it.',
} as const;
