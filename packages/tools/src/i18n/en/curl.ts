/** Reading a curl command, for the cURL Converter and the API Tester (src/lib/curl.ts). */
export default {
  notCurl: 'Start with “{command}”.',
  noUrl: 'No URL found in the command.',
  /** {option} is an option of curl, like --proxy. */
  ignored: 'Ignored option {option}',
  /** {value} is like @body.json, and {file} is body.json. */
  bodyFile: 'The body comes from the file {file}, which this page can’t read: put its contents in place of {value}.',
  /** {option} is what curl calls such a field: -F name=@file. */
  fileParts: 'File uploads ({option}) become placeholders: pick the file in code.',
} as const;
