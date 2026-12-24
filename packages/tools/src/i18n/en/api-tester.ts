export default {
  // The request
  method: 'Method',
  /** {example} is an address, {variable} the same with {{baseUrl}} in it. */
  urlHint: '{example} or {variable}',
  send: 'Send',
  /** {keys} are the keys to press. */
  sendTitle: 'Send ({keys})',
  sending: 'Sending…',
  importCurl: 'Import curl',
  newRequest: 'New request',
  pasteCurl: 'Paste a curl command',
  import: 'Import',
  // Parts of the request
  params: 'Params',
  paramsCount: 'Params ({n})',
  headers: 'Headers',
  headersCount: 'Headers ({n})',
  /** Short for authentication: how a request shows who sends it. */
  auth: 'Auth',
  body: 'Body',
  /** Names with a value, for use in the request as {{name}}. */
  variables: 'Variables',
  variablesCount: 'Variables ({n})',
  // The names of the tables. Each stands before "row 2 name".
  queryParameter: 'Query parameter',
  header: 'Header',
  formField: 'Form field',
  multipartField: 'Multipart field',
  variable: 'Variable',
  /** {name} is a header, like Cookie. */
  forbidden: 'Browsers don’t let web pages set {name}; it won’t be sent.',
  // Auth
  none: 'None',
  bearer: 'Bearer token',
  basic: 'Basic',
  apiKey: 'API key',
  token: 'Token',
  /** {variable} is {{token}}. */
  tokenHint: '{variable} or paste one',
  username: 'Username',
  password: 'Password',
  headerName: 'Header name',
  key: 'Key',
  authNote: 'Auth only adds a header to the request.',
  authSaved: 'Auth only adds a header to the request. It is saved in this browser because you turned on saving credentials.',
  authNotSaved: 'Auth only adds a header to the request. It isn’t saved: it is gone after a reload unless you turn on saving credentials below.',
  // Body
  text: 'Text',
  form: 'Form',
  multipart: 'Multipart',
  /** {format} is JSON, XML or TEXT. */
  bodyOf: '{format} body',
  textBody: 'TEXT body',
  formatJson: 'Format JSON',
  validJson: 'Valid JSON',
  fileName: 'File field {n} name',
  removeFile: 'Remove file {name}',
  addFile: '+ Add a file',
  bodyNotSaved: 'Values that look secret, like a password or a token, aren’t saved: they are gone after a reload unless you turn on saving credentials below.',
  filesNote: 'Files are sent as picked and never saved.',
  noBody: '{method} requests can’t carry a body in a browser. Switch the method to send it.',
  /** {variable} is {{name}}. */
  variablesNote: 'Use <code>{variable}</code> in the URL, headers, auth or body. Values are swapped in when you send.',
  // What is wrong with the request
  onlyHttp: 'Only {http} and {https} URLs can be requested.',
  badUrl: 'That URL isn’t valid.',
  noUrl: 'Enter a URL.',
  emptySecret: '{name} is empty (credentials aren’t saved unless you turn that on), so it is left out.',
  badHeader: '“{name}” isn’t a valid header name.',
  forbiddenLeftOut: 'Browsers don’t let pages set {name}; it is left out.',
  bodyLeftOut: '{method} requests can’t have a body in a browser; it is left out.',
  boundary: '{header} is set by the browser for multipart bodies.',
  badJson: 'The JSON body isn’t valid: {reason}',
  /** {names} are like {{baseUrl}}. */
  notDefined: 'Not defined: {names}. Add them under Variables.',
  // From curl
  methodChanged: '{method} requests can’t be sent from here, so the method is now GET.',
  /** {option} is what curl calls such a field: -F name=@file. */
  filesSkipped: 'File fields ({option}) were skipped: add the files under Body.',
  // The response. {status} is like "200 OK", {size} like "1.2 KB".
  said: '{status} in {ms} milliseconds, {size}.',
  ms: '{time} ms',
  redirected: 'Followed a redirect to {address}.',
  pretty: 'Pretty',
  raw: 'Raw',
  responseHeaders: 'Response headers ({n})',
  search: 'Search',
  searchHint: 'Find in the response',
  exposed: 'Browsers only show the headers a server exposes to web pages ({header}).',
  imageAlt: 'Image returned by the server',
  binary: 'Binary response ({size}).',
  /** The name of the downloaded file, without its ending. */
  responseFile: 'response',
  emptyBody: 'Empty body.',
  copyBody: 'Copy body',
  // As code
  copyAs: 'Copy as curl or fetch',
  copyCurl: 'Copy curl',
  copyFetch: 'Copy fetch',
  // History
  history: 'History',
  clearAll: 'Clear all',
  saveSecrets: 'Save credentials (auth, and values that look secret) in this browser',
  noHistory: 'Requests you send show up here. They are kept in this browser only.',
  failed: 'failed',
  notSaved: '(not saved)',
  load: 'Load',
  runAgain: 'Run again',
  /** {request} is like "GET https://…". */
  runAgainThis: 'Run again: {request}',
  /** A request from the history that isn't sent, and why. "Body" and "Send" are the labels above. */
  incomplete: 'This request isn’t complete.',
  incompleteWhy: 'Files, and secret-looking values in the body, aren’t saved. Add them again under Body, then press Send.',
  // No response
  cancelled: 'Request cancelled.',
  timedOut: 'The request timed out.',
  timedOutWhy: 'The server took too long to answer. Check the URL, or try again.',
  mixed: 'Blocked: this page is HTTPS and the URL is plain HTTP.',
  mixedWhy: 'Browsers block insecure requests from secure pages (mixed content).',
  mixedFix: 'Use the {https} address, or test a server on localhost (allowed).',
  noResponse: 'The browser couldn’t get a response.',
  cors: 'Most often this is CORS: the server must allow this site by sending an {header} header (and, for custom headers or methods, answer the OPTIONS preflight).',
  localDown: 'The server on localhost may not be running, or may not allow cross-origin requests. Enable CORS in its settings.',
  serverDown: 'The server may also be down, the address mistyped, or blocked by your network or an extension.',
  useCurl: 'To test a server without CORS, copy the request as curl and run it in a terminal.',
} as const;
