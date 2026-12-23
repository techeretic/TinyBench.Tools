export default {
  selected: { one: '{n} selected', other: '{n} selected' },
  dragHint: 'drag to reorder',
  selectAll: 'Select all',
  selectNone: 'Select none',
  rotateSelected: 'Rotate selected',
  rotateAll: 'Rotate all',
  deleteSelected: 'Delete selected',
  // Buttons under each page, for screen readers
  selectPage: 'Select page {page}',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  rotate: 'Rotate',
  delete: 'Delete',
  /** Under a page that was moved: where it was in the original PDF. */
  wasPage: 'was page {page}',
  save: 'Save PDF',
  /** While no page is selected. */
  extractNone: 'Extract selected pages',
  extract: { one: 'Extract {n} selected page', other: 'Extract {n} selected pages' },
  resetOrder: 'Reset order',
  // Names of the new files. {name} is the old one.
  organizedFile: '{name}-organized.pdf',
  extractedFile: '{name}-extracted.pdf',
} as const;
