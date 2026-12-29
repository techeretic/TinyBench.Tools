/** What every flow's page has: src/flows/impl, src/lib/flow-words.ts. A flow's own words are in its own file. */
export default {
  // The flow itself, and keeping it
  name: 'Flow name',
  /** The name of a flow that has none. */
  untitled: 'Untitled flow',
  load: 'Load a flow',
  choose: 'Choose…',
  /** Ready-made flows to start from, in that list. */
  starters: 'Starters',
  onDevice: 'Saved on this device',
  save: 'Save',
  deleteSaved: 'Delete saved',
  export: 'Export JSON',
  import: 'Import JSON',
  /** Names the button for screen readers. */
  importLabel: 'Import a flow (JSON)',
  share: 'Copy share link',
  // Steps
  steps: 'Steps',
  noSteps: 'No steps yet. Add one below.',
  addLabel: 'Add a step',
  add: 'Add step',
  /** {step} is a step's name, like "Resize". It stands at the start, so it needs no article. */
  moved: '{step} moved to step {to} of {total}.',
  added: '{step} added as step {at}.',
  /** Under an empty watermark text. */
  noText: 'Without a text, this step does nothing.',
  pattern: 'Output file names',
  // What just happened, for everyone and for screen readers
  loaded: 'Loaded “{name}”.',
  saved: 'Saved “{name}” on this device.',
  deleted: 'Deleted “{name}” from this device.',
  imported: { one: 'Imported “{name}” with {n} step.', other: 'Imported “{name}” with {n} steps.' },
  /** A privacy promise: the recipe never leaves the browser. */
  shared: 'Share link copied. The recipe is in the link itself and is never sent to a server.',
  /** When the browser doesn't let the page copy. */
  shareLink: 'Share link: {url}',
  /** After a link from the Flows page to a saved flow that is no longer there. */
  notSaved: '“{name}” is not saved in this browser any more.',
  cancelledRun: 'Cancelled. {done} of {total} finished.',
  // Errors
  cannotSave: 'This browser is not saving data for this site, so recipes can’t be saved here. Use Export instead.',
  notJson: 'This file is not valid JSON.',
  damagedLink: 'This share link is damaged. Ask for it again.',
  /** From a link or a file. A flow without one of its steps could look safe and not be, so it isn't opened at all. */
  unknownStep: 'This flow has a step that this page doesn’t know, so it wasn’t loaded. Reload the page to get the newest version, then try again.',
  tooManySteps: 'This flow has more than {max} steps, so it wasn’t loaded.',
  cannotProcess: 'Could not process this file.',
  // The files
  progress: '{done} of {total} finished',
  before: 'Before',
  result: 'Result',
  // How far a file is
  waiting: 'Waiting',
  working: 'Working…',
  cancelled: 'Cancelled',
  done: 'Done',
} as const;
