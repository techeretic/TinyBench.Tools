export default {
  /** The draft a new visitor sees. It is Markdown: keep the #, -, |, > and other signs. {code} is a block of code. */
  sample: '# Hello, Markdown\n\nWrite on the left, see it rendered on the right. Your draft is **saved in this browser** and never uploaded.\n\n## Lists\n\n- Bullet points\n- [x] Task lists\n- [ ] …and unchecked ones\n\n1. Numbered\n2. Lists\n\n## Code\n\n{code}\n\n## Tables\n\n| Tool | Runs where |\n| --- | --- |\n| This editor | Your browser |\n\n> Blockquotes, *emphasis*, ~~strikethrough~~, and [links](https://example.com) all work.\n',
  split: 'Split',
  write: 'Write',
  preview: 'Preview',
  words: { one: '{n} word · saved locally', other: '{n} words · saved locally' },
  copyHtml: 'Copy HTML',
  confirmClear: 'Clear the editor? This deletes your saved draft.',
  placeholder: 'Write Markdown here…',
  empty: 'Nothing to preview yet.',
  /** Above the preview, when the text has images from other sites. */
  blocked: 'Images from other sites aren’t loaded, because that tells those sites you are viewing this text. They are shown as links.',
  loadImages: 'Load images',
  /** For screen readers: a checkbox in a list of tasks. */
  task: 'Task',
  /** The file's name and title when the text has no heading. */
  untitled: 'document',
} as const;
