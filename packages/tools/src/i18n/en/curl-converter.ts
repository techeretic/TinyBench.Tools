export default {
  command: 'curl command',
  code: 'Generated code',
  /** A comment in the code, after the line that adds a file. {file} is like @photo.png. */
  was: 'was {file}',
  /** The names of the tab and the menu items are what the browser calls them. */
  tip: 'Tip: in Chrome or Firefox DevTools, right-click a request in the Network tab and choose Copy › Copy as cURL (bash).',
} as const;
