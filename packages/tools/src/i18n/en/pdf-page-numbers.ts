export default {
  // Where the number goes
  position: 'Position',
  top: 'Top',
  bottom: 'Bottom',
  left: 'Left',
  center: 'Center',
  right: 'Right',
  /** In the list of formats: the person types one. */
  custom: 'Custom…',
  /** {n} and {total} are what the person types. They stay as they are in every language. */
  customLabel: 'Custom format: {n} is the page number, {total} the last one',
  start: 'Start at',
  margin: 'Margin: {size}pt',
  skipFirst: 'Skip the first page (cover)',
  save: { one: 'Number {n} page', other: 'Number {n} pages' },
  saving: 'Numbering…',
  preview: 'Preview of the numbered page',
  /** The name of the new file. {name} is the old one. */
  fileName: '{name}-numbered.pdf',
} as const;
