/** A privacy tool: a translation must not promise more than the English. Other messages on this page are in image.ts and ai-model.ts. */
export default {
  plates: 'Also find license plates',
  platesNote: 'Plate detection is less reliable than face detection: check every plate, and drag a box over any it misses.',
  drop: 'Drop photos, or <u>browse</u>',
  dropMore: { one: '{n} photo added: drop more, or <u>browse</u>', other: '{n} photos added: drop more, or <u>browse</u>' },
  unreadable: 'Couldn’t read {name}.',
  choose: 'Choose a photo.',
  find: 'Find faces',
  findMany: { other: 'Find faces ({n} photos)' },
  findBoth: 'Find faces and plates',
  findBothMany: { other: 'Find faces and plates ({n} photos)' },
  needsModel: 'Download the model above first, or drag boxes by hand.',
  // Working
  progress: 'Detection progress',
  starting: 'Starting the detector…',
  findingFaces: 'Finding faces…',
  findingFacesIn: 'Finding faces in photo {photo} of {total}…',
  findingPlates: 'Finding license plates…',
  findingPlatesIn: 'Finding license plates in photo {photo} of {total}…',
  // What was found, and the boxes on the photo
  found: { one: 'Found {n} face. Select a box to leave it uncovered, or drag on the photo to cover more.', other: 'Found {n} faces. Select a box to leave it uncovered, or drag on the photo to cover more.' },
  /** {plates} is the next message: "Found 3 faces and 1 plate." */
  foundBoth: { one: 'Found {n} face and {plates}. Select a box to leave it uncovered, or drag on the photo to cover more.', other: 'Found {n} faces and {plates}. Select a box to leave it uncovered, or drag on the photo to cover more.' },
  platesFound: { one: '{n} plate', other: '{n} plates' },
  byHand: 'Drag on the photo to cover an area by hand.',
  /** The picture, for screen readers. */
  preview: '{name}, with the selected areas covered',
  /** The boxes, numbered, for screen readers. */
  'face-on': 'Face {number}: covered',
  'face-off': 'Face {number}: not covered',
  'plate-on': 'License plate {number}: covered',
  'plate-off': 'License plate {number}: not covered',
  /** A box the person drew. */
  'manual-on': 'Your box {number}: covered',
  selectToRemove: 'Select to remove',
  selectToLeave: 'Covered: select to leave it',
  selectToCover: 'Not covered: select to cover',
  // How to cover, and saving
  coverWith: 'Cover with',
  blur: 'Blur',
  pixelate: 'Pixelate',
  fill: 'Solid color',
  coverColor: 'Cover color',
  strength: 'Strength',
  metadata: 'Saved photos have their location and camera details removed.',
  scaled: 'Very large photos are saved at about 16 MP, the most phone browsers can reliably hold.',
  // Before saving all, when some photos were never searched for faces. {names} are file names.
  unchecked: { one: 'This photo wasn’t checked, so faces in it may not be covered: {names}', other: 'These photos weren’t checked, so faces in them may not be covered: {names}' },
  /** Names the button above (find). */
  uncheckedHelp: 'Press Find faces to check them, cover them by hand, or choose what to save.',
  saveChecked: 'Save only the checked photos',
  saveAnyway: 'Save all anyway',
  blurredFile: '{name}-blurred.{ext}',
  zipFile: 'blurred-photos.zip',
} as const;
