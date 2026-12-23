export default {
  visualOnly: 'This adds a visual signature (an image of your signature on the page), not a certificate-based digital signature.',
  // Turning pages. The buttons have an arrow next to them.
  prev: 'Prev',
  next: 'Next',
  /** Signatures and texts that are on the pages so far. */
  placed: { one: '{n} placed', other: '{n} placed' },
  signatureLabel: 'Signature (drag to move, arrow keys to nudge, Delete to remove)',
  textLabel: 'Text “{text}” (drag to move)',
  moveHint: 'Drag to move. Use the corner dot to resize, arrow keys to nudge, and Delete to remove.',
  // Ways to make a signature
  draw: 'Draw',
  type: 'Type',
  /** Use an image of a signature. It is opened on this device and sent nowhere. */
  upload: 'Upload',
  black: 'Black',
  blue: 'Blue',
  padLabel: 'Signature pad: draw your signature here',
  yourName: 'Your name',
  dropSignature: 'Drop a photo or scan of your signature',
  dropSignatureReplace: '<b>{name}</b> · drop another to replace',
  transparent: 'Make the white background transparent',
  drawFirst: 'Draw your signature first.',
  typeFirst: 'Type your name first.',
  imageFirst: 'Choose an image first.',
  place: 'Place signature on page {page}',
  // Other text on the page
  date: 'Date',
  addDate: 'Add date',
  text: 'Text',
  textExample: 'Initials, name, title…',
  addText: 'Add text',
  // The form in the PDF
  formFields: 'Form fields ({count})',
  /** Nothing chosen in a list. */
  none: '(none)',
  flatten: 'Flatten the form (values can no longer be edited)',
  /** What is wrong with the text in one field of the form. */
  fieldError: '“{field}”: {reason}',
  save: 'Save signed PDF',
  fileName: '{name}-signed.pdf',
} as const;
