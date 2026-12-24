/** MCP Server Tester, and the messages of src/lib/mcp.ts. Words of the protocol (message and capability names, log levels, content types) are not here. */
export default {
  /** After "Sends", in the note about where requests go. */
  whatIsSent: 'your messages, token and custom headers',
  serverUrl: 'Server URL',
  connect: 'Connect',
  connecting: 'Connecting…',
  disconnect: 'Disconnect',
  legacy: '{transport} (legacy)',
  token: 'Bearer token (optional)',
  remember: 'Remember the token for this server',
  customHeaders: 'Custom headers',
  header: 'Header',
  stdioNote: 'Servers that run over stdio can’t be reached from a browser. Put them behind a local HTTP bridge that speaks Streamable HTTP, then connect to its URL.',
  connectedTo: 'Connected to {name}.',
  connectedUnnamed: 'Connected to the server.',
  couldNotConnect: 'Could not connect.',
  disconnected: 'Disconnected.',
  server: 'Server',
  protocol: 'protocol {version}',
  instructions: 'Server instructions',

  // Tabs
  tools: 'Tools',
  resources: 'Resources',
  prompts: 'Prompts',
  toolsTab: 'Tools ({n})',
  resourcesTab: 'Resources ({n})',
  promptsTab: 'Prompts ({n})',
  activity: 'Activity',
  activityTab: 'Activity ({n})',
  log: 'Protocol log',
  logTab: 'Protocol log ({n})',

  // Tools
  noTools: 'The server lists no tools.',
  form: 'Form',
  rawJson: 'Raw JSON',
  arguments: 'Arguments (JSON)',
  required: 'Required: {names}',
  call: 'Call {tool}',
  progress: 'Progress',
  progressAt: 'Progress: {done}',
  progressOf: 'Progress: {done} of {total}',
  waiting: 'Waiting for the server…',
  requestFailed: 'Request failed',
  withCode: '{message} (code {code})',
  ms: '{time} ms',
  toolError: 'The tool reported an error',
  result: 'Result',
  blocks: { one: '{n} content block', other: '{n} content blocks' },
  structured: 'Structured content',
  rawResult: 'Raw result',
  imageAlt: 'Image from the server ({type})',

  // Resources
  resourceAlt: 'Resource {address}',
  download: { one: 'Download ({n} byte)', other: 'Download ({n} bytes)' },
  empty: 'Empty.',
  noResources: 'The server lists no resources.',
  read: 'Read',
  readThis: 'Read {address}',
  reading: 'Reading {address}…',
  template: 'Template',

  // Prompts
  noPrompts: 'The server lists no prompts.',
  getPrompt: 'Get prompt',

  // Activity and log
  logLevel: 'Server log level',
  noActivity: 'Notifications from the server (log messages, progress, list changes) show up here.',
  logNote: 'Every JSON-RPC message, in order. Expand one to see it in full.',
  exportJson: 'Export JSON',
  sent: 'sent',
  received: 'received',
  /** Time since the first message. */
  after: '+{seconds}s',
  sessionExpired: 'Session expired (404). Re-initializing…',
  unknownResponse: 'Response to an unknown or cancelled request',

  // What goes wrong
  /** When the server gives no reason. */
  error: 'Error',
  noStream: 'The server answered {status} to the event-stream request.',
  noEndpoint: 'The server didn’t send its “endpoint” event. Is this an HTTP + SSE server?',
  /** {site} is an address like https://example.com. */
  otherSite: 'The server asked for messages to go to another address ({site}). Your token and headers are only sent to the address you entered, so the connection was stopped.',
  streamClosed: 'The server closed the event stream.',
  cancelled: 'Cancelled.',
  notJson: 'The server sent something that isn’t JSON: {text}',
  unreachable: 'The browser couldn’t reach the server, or the server doesn’t allow this site (CORS).',
  cors: 'The server must send {allowOrigin}, accept the {request} and {lastRequest} request headers, and list {session} in {expose}.',
  checkLocal: 'Check the server is running and listening on that port and path (often {path}).',
  checkRemote: 'Check the URL (often ends in {path} or {ssePath}) and that the server is up.',
  localNetwork: 'Your browser may ask whether this site can reach devices on your local network. Allow it, or the browser blocks the request before it reaches the server. If you dismissed the prompt, allow it in the site settings (the icon next to the address) and reload.',
  stdioBridge: 'Servers that use stdio can’t be reached from a browser: run them behind a local HTTP bridge that speaks Streamable HTTP.',

  // Help for Sandy (another program). Commands, file names and addresses come in as values.
  sandyTitle: 'Testing Sandy, or another stdio server',
  sandyWhat: '<link>Sandy</link> is a sandboxed AI assistant that gathers data only through the MCP servers you declare, and it is itself an MCP server: its <code>{tools}</code> tools (gather, report, status, files…) are what a host model calls. This tester is useful in both directions. Sandy gives you a real server with typed tools to try the tester on, and the tester shows you exactly which tools Sandy exposes and every message it sends back, which helps when you are writing or debugging a Sandy configuration.',
  sandyInstall: 'Install Sandy: <code>{install}</code>. That gives you the <code>{sandy}</code> and <code>{sandyMcp}</code> commands, and <code>{init}</code> writes a starter <code>{config}</code> with a demo server. (In Claude Code, Sandy also installs as a plugin that runs in Docker; this tester needs the HTTP mode below.)',
  sandyStart: 'Inside your sandbox, with <code>{config}</code> in the working directory, start its MCP server over HTTP and let this site connect: <code>{start}</code>. Sandy refuses to start outside a sandbox, so run <code>{check}</code> first if it exits straight away.',
  sandyConnect: 'Connect here to <code>{address}</code>. If your browser asks whether this site may access devices on your local network, allow it: without that, the browser blocks the connection. Call <code>{status}</code> first to see the sandbox and server health, then try <code>{gather}</code> or <code>{report}</code>. Writes stay refused unless an approval is granted in Sandy.',
  sandyNote: 'Sandy listens only on loopback, so run it on the same machine as this browser. A sandbox that shares the machine’s network works as is; in a container, use host networking, because a published port does not reach the container’s loopback. Add <code>{tokenOption}</code> to require a token, then paste the token above. Other stdio servers still need a stdio-to-Streamable-HTTP bridge: start the server through the bridge and connect to the bridge.',
} as const;
