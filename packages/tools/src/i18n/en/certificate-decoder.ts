/**
 * Certificate Decoder and lib/x509. Use the words browsers and operating systems use for the fields
 * of a certificate. Names of algorithms (SHA-256 with RSA), curves and name parts (CN, O) stay as
 * they are, and aren't here.
 */
export default {
  input: 'Certificate, chain or request',
  inputHint: 'Paste a certificate (-----BEGIN CERTIFICATE-----), a whole chain, or a certificate request (CSR).',
  drop: 'Or drop a .pem, .crt, .cer, .der or .csr file',
  notPem: 'This doesn’t look like PEM or base64.',
  notPemHelp: 'This doesn’t look like PEM or base64. Paste text that starts with -----BEGIN CERTIFICATE-----, or drop the file.',
  privateKey: 'This is a private key, not a certificate. It was not decoded. Keep it secret: don’t paste it into websites you don’t trust.',
  // {reason} is one of the reasons below.
  failedCertificate: 'Could not decode this certificate: {reason}',
  failedRequest: 'Could not decode this certificate request: {reason}',
  /** {label} is what the text calls itself, like "x509 crl". */
  failedOther: 'Could not decode this {label}: {reason}',
  endOfData: 'Unexpected end of data.',
  /** DER is the format of certificates. */
  indefinite: 'Indefinite lengths aren’t allowed in DER.',
  tooLarge: 'Length too large.',
  pastEnd: 'Length runs past the end of the data.',
  extraData: 'Extra data after the certificate.',
  badTime: 'Unreadable time “{time}”.',
  notCertificate: 'Not a certificate or certificate request.',
  // What it is, and whether it is valid today
  certificate: 'Certificate',
  caCertificate: 'CA certificate',
  request: 'Certificate request',
  // {days} is the number, without a separator for thousands.
  valid: { one: 'Valid: {days} day left', other: 'Valid: {days} days left' },
  expired: { one: 'Expired {days} day ago', other: 'Expired {days} days ago' },
  notYet: { one: 'Not valid yet: starts in {days} day', other: 'Not valid yet: starts in {days} days' },
  noSubject: '(no subject)',
  empty: '(empty)',
  // Fields
  subject: 'Subject',
  issuer: 'Issuer',
  selfSigned: 'Self-signed (subject and issuer are the same)',
  /** Certificates of a chain are numbered from 1. */
  issuedBy: 'Issued by certificate {number} below',
  validFrom: 'Valid from',
  validUntil: 'Valid until',
  serial: 'Serial number',
  publicKey: 'Public key',
  /** {type} is "RSA" or "RSA-PSS". */
  rsaKey: '{type} {bits}-bit (exponent {exponent})',
  /** EC: elliptic curve. */
  customCurve: 'EC custom curve',
  signature: 'Signature',
  version: 'Version',
  fingerprints: 'Fingerprints',
  extensions: 'Extensions',
  /** Behind the name of an extension: who doesn't understand it must refuse the certificate. */
  critical: 'critical',
  // Extensions
  subjectAltNames: 'Subject alternative names',
  issuerAltNames: 'Issuer alternative names',
  keyUsage: 'Key usage',
  extendedKeyUsage: 'Extended key usage',
  basicConstraints: 'Basic constraints',
  nameConstraints: 'Name constraints',
  subjectKeyId: 'Subject key identifier',
  authorityKeyId: 'Authority key identifier',
  authorityInfo: 'Authority information access',
  crlPoints: 'CRL distribution points',
  policies: 'Certificate policies',
  transparency: 'Certificate transparency timestamps',
  tlsFeature: 'TLS feature (OCSP must-staple)',
  // What a key is for
  digitalSignature: 'Digital signature',
  nonRepudiation: 'Non-repudiation',
  keyEncipherment: 'Key encipherment',
  dataEncipherment: 'Data encipherment',
  keyAgreement: 'Key agreement',
  certificateSigning: 'Certificate signing',
  crlSigning: 'CRL signing',
  encipherOnly: 'Encipher only',
  decipherOnly: 'Decipher only',
  tlsServer: 'TLS server',
  tlsClient: 'TLS client',
  codeSigning: 'Code signing',
  emailProtection: 'Email protection',
  timeStamping: 'Time stamping',
  ocspSigning: 'OCSP signing',
  anyUsage: 'Any',
  // Policies: how the owner was checked
  domainValidated: 'Domain validated',
  organizationValidated: 'Organization validated',
  extendedValidation: 'Extended validation',
  anyPolicy: 'Any policy',
  // What is in an extension
  /** A kind of name and the name: "DNS: example.com". */
  named: '{kind}: {value}',
  email: 'Email',
  directory: 'Directory',
  registeredId: 'Registered ID',
  /** {tag} is a number. */
  otherName: 'Other name (tag {tag})',
  caYes: 'Certificate authority: yes',
  caNo: 'Certificate authority: no',
  pathLength: 'Path length limit: {length}',
  keyId: 'Key ID: {id}',
  caIssuers: 'CA issuers',
  timestamps: { one: '{n} signed timestamp', other: '{n} signed timestamps' },
  /** An extension this tool doesn't know: how long it is. */
  length: '{size} bytes',
  notDecoded: '(could not be decoded)',
  about: 'Decoding happens in your browser; nothing is sent anywhere. This tool shows what a certificate says. It does not check signatures or whether the certificate is trusted or revoked.',
} as const;
