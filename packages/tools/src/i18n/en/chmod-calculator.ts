export default {
  input: 'Type a mode ({examples})',
  invalid: 'That isn’t a valid octal or symbolic mode.',
  // Common modes, and what they are for
  files: 'Files',
  scripts: 'Scripts, folders',
  privateKeys: 'Private keys',
  privateFolders: 'Private folders',
  sharedGroup: 'Shared group',
  likeTmp: 'Like {folder}',
  owner: 'Owner',
  group: 'Group',
  others: 'Others',
  read: 'Read',
  write: 'Write',
  execute: 'Execute',
  /** Says what a box does: "Owner Read". */
  box: '{who} {permission}',
  digit: 'Digit',
  setuid: 'Run as the file’s owner',
  setgid: 'Run as the group / inherit group in dirs',
  sticky: 'Only owners can delete (e.g. {folder})',
  octal: 'Octal',
  symbolic: 'Symbolic ({command})',
  path: 'File or folder',
  /** Stands for a file's name in the command while the field is empty: one word, without spaces. */
  file: 'file',
  recursive: 'Recursive ({option})',
} as const;
