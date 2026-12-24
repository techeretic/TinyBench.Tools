export default {
  token: 'Token',
  threeParts: 'A JWT has three parts separated by dots.',
  undecodable: 'Could not decode. Check that the token is complete.',
  // Decoding proves nothing about who made a token. These must say exactly that in every language.
  matches: '<b>✓ The signature matches this secret.</b> Someone with the secret signed this token, and its contents haven’t changed since. Your server still has to check the expiry, issuer and audience.',
  noMatch: '<b>✗ The signature does not match this secret. Don’t trust this token.</b> It was changed, made up, or signed with a different secret.',
  notVerified: '<b>Decoded, not verified.</b> Anyone can write a token with any contents, so don’t trust what this one says.',
  noSignature: 'It has no signature, so there is nothing to check.',
  /** Quotes the label "verify" up to the bracket. */
  enterSecret: 'To check that it is genuine, enter its secret under “Verify signature”.',
  notSecure: 'Your browser can only check signatures on a secure page (https:// or localhost), so this one can’t be checked here.',
  /** {alg} is the name of a kind of signature, like RS256. */
  cannotCheck: 'This tool can’t check {alg} signatures. Check it on your server, with the issuer’s public key.',
  issued: 'Issued',
  /** The token isn't valid before this time. */
  notBefore: 'Not before',
  expires: 'Expires',
  /** A time, and how far away it is: "1/2/2026, 10:00:00 AM (3 days ago)". */
  time: '{time} ({relative})',
  timeExpired: '{time} ({relative}) — expired',
  // The two parts of a token, as its standard calls them
  header: 'Header',
  payload: 'Payload',
  verify: 'Verify signature (HMAC secret)',
  hintNoSignature: 'This token has no signature',
  hintSecret: 'Enter the shared secret',
  hintOnlyHmac: 'Only {names} can be verified here',
  sampleSecret: 'The secret of this example token is <code>{secret}</code>.',
} as const;
