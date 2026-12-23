/**
 * The messages with "printed" in their comment are on the invoice itself, which is for someone else:
 * use the usual words of an invoice, and don't name a law or say that it meets one. Printed words need
 * letters the PDF's own font has: no narrow no-break space (U+202F).
 */
export default {
  loading: 'Loading…',
  number: 'Invoice number',
  issueDate: 'Issue date',
  dueDate: 'Due date',
  /** Before the buttons "On receipt", "7 days", "14 days"… */
  dueIn: 'Due in',
  onReceipt: 'On receipt',
  dueDays: { one: '{n} day', other: '{n} days' },
  fromYou: 'From (you)',
  name: 'Name or business',
  address: 'Address',
  email: 'Email',
  /** The number a business has with the tax office, whatever it is called in each country. */
  taxId: 'Tax ID',
  lineItems: 'Line items',
  /** For screen readers. {i} is the row. */
  itemDescription: 'Item {i} description',
  itemQuantity: 'Item {i} quantity',
  itemPrice: 'Item {i} unit price',
  itemAmount: 'Item {i} amount',
  removeItem: 'Remove item {i}',
  itemHint: 'What you did or sold',
  addItem: '+ Add item',
  currency: 'Currency',
  taxName: 'Tax name',
  /** Examples of names of a tax. */
  taxNameHint: 'Tax, VAT, GST…',
  taxRate: 'Tax rate (%)',
  notes: 'Notes and payment details',
  notesHint: 'Bank details, payment link, thanks… Kept for your next invoice.',
  addLogo: 'Add a logo',
  changeLogo: 'Change logo',
  removeLogo: 'Remove logo',
  yourLogo: 'Your logo',
  imageUnreadable: 'Could not read that image.',
  /** The color of headings and lines. */
  accent: 'Accent',
  /** Paper size in the US and Canada. */
  letter: 'Letter',
  preview: 'Invoice preview',
  previewOf: 'Preview of invoice {number}, page 1',
  building: 'Building the preview…',
  firstPage: 'Page 1 of {total}.',
  newInvoice: 'New invoice',
  saved: 'Saved your details. The next invoice will be {number}.',
  kept: 'Your details, logo and the next invoice number are kept in this browser only. So is the invoice you are working on, with your client’s details, until you press New invoice. Clear them any time in <link>Settings</link>.',
  /** The name of the downloaded file, without its ending. */
  fileName: 'invoice-{number}',
  fileNameFor: 'invoice-{number}-{client}',
  /** Printed: the number a first invoice gets. Letters, a hyphen and 0001. */
  firstNumber: 'INV-0001',
  /** Printed, large and in capitals. */
  title: 'Invoice',
  // Printed, before the number and the two dates
  printedNumber: 'Invoice no.',
  printedIssued: 'Issued',
  printedDue: 'Due',
  /** Printed: who the invoice is from. */
  printedFrom: 'From',
  /** Printed and on the page: who has to pay. */
  billTo: 'Bill to',
  printedTaxId: 'Tax ID: {id}',
  // Printed and on the page: the table and the sums
  description: 'Description',
  quantity: 'Qty',
  unitPrice: 'Unit price',
  amount: 'Amount',
  subtotal: 'Subtotal',
  discount: 'Discount',
  discountPercent: 'Discount ({percent}%)',
  /** The name of the tax when the person gave none. */
  tax: 'Tax',
  /** {name} is the tax, like "VAT". */
  taxLine: '{name} ({percent}%)',
  totalDue: 'Total due',
  /** Printed, above the notes. */
  printedNotes: 'Notes',
  // In the PDF's properties
  pdfTitle: 'Invoice {number}',
  pdfSubject: 'Invoice {number} for {client}',
  pdfCreator: '{site} Invoice Generator',
} as const;
