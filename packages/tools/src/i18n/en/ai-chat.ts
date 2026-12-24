/** Names of products and APIs (Anthropic Messages API, OpenAI-compatible, Ollama, LM Studio) stay as they are. */
export default {
  /** Given to the note about the network: "Sends your messages straight from your browser to …". */
  wholeChat: 'the whole chat up to that point, with its attachments, their file names and the system prompt,',
  loading: 'Loading…',
  // Connections: which server answers, with which key
  connection: 'Connection',
  chooseConnection: 'Choose a connection',
  /** Shown for a chat whose connection was deleted, or that was imported. */
  connectionGone: 'This chat’s connection isn’t in this browser. Choose one above to go on. Your next message sends it the whole chat.',
  /** {name} is the connection's name. */
  connectionChanged: 'This chat was started with another connection. Your next message sends the whole chat to {name}.',
  model: 'Model',
  modelPlaceholder: 'Load models, or type a name',
  loadModels: 'Load models',
  modelsLoaded: { one: '{n} model loaded.', other: '{n} models loaded.' },
  connections: 'Connections',
  /** {name} is the connection's name. */
  apiKey: 'API key for {name}',
  keyPlaceholder: 'Kept for this tab only',
  saveKey: 'Save the key in this browser',
  settings: 'Connection settings',
  name: 'Name',
  apiType: 'API type',
  baseUrl: 'Base URL',
  /** {path} and {example} are addresses. */
  baseUrlOpenai: 'Up to and including {path}, e.g. {example}',
  baseUrlAnthropic: 'Leave as is unless you use a gateway.',
  keyless: 'No key needed (local server)',
  add: 'Add:',
  /** {api} is "OpenAI-compatible", {app} is like "Ollama". */
  presetAny: '{api} (any URL)',
  presetLocal: '{app} (local)',
  deleteConnection: 'Delete this connection',
  confirmConnection: 'Delete the connection “{name}”?',
  forgetKeys: 'Forget all keys',
  keysForgotten: 'All keys forgotten.',
  /** A warning about keys: never make it sound safer than the English. */
  keyNote: 'Keys stay in this browser. Unless you choose to save one, it is kept for this tab only. A browser that reopens your tabs can bring it back, so on a shared computer use “Forget all keys”. A saved key can be read by anyone who can use this browser profile, so prefer keys with a spending limit.',
  /** {setting} is code. “Enable CORS” is what LM Studio calls it. */
  localNote: 'Local servers must allow this site (CORS). Ollama: set {setting} and restart it. LM Studio: turn on “Enable CORS” in the server settings.',
  // The list of chats
  conversations: 'Conversations',
  newChat: 'New chat',
  importedChat: 'Imported chat',
  searchLabel: 'Search conversations',
  searchPlaceholder: 'Search chats',
  chatName: 'Chat name',
  rename: 'Rename {name}',
  delete: 'Delete {name}',
  confirmDelete: 'Delete “{name}”?',
  noMatches: 'No matches.',
  noChats: 'Your chats are kept in this browser.',
  exportAll: 'Export all',
  import: 'Import',
  imported: { one: 'Imported {n} conversation.', other: 'Imported {n} conversations.' },
  notExport: 'This file isn’t a chat export from this tool.',
  /** Names of files, without their ending. */
  allFile: 'chats',
  oneFile: 'chat',
  // Settings of one chat
  chat: 'Chat',
  chatSettings: 'Chat settings',
  chatSettingsSystem: 'Chat settings · system prompt set',
  system: 'System prompt',
  systemPlaceholder: 'Optional instructions for the whole chat',
  temperature: 'Temperature',
  temperatureHint: 'Blank = the model’s default. Newer Claude models don’t accept it.',
  maxTokens: 'Max tokens',
  maxTokensHint: 'Blank = a sensible default.',
  exportMarkdown: 'Export Markdown',
  exportJson: 'Export JSON',
  // The messages
  messages: 'Messages',
  empty: 'Ask anything. Enter sends, Shift+Enter adds a line, Esc stops a reply.',
  you: 'You',
  assistant: 'Assistant',
  editMessage: 'Edit message',
  saveAndSend: 'Save and send',
  /** What the model wrote for itself before it answered. */
  reasoning: 'Reasoning',
  stopped: 'Stopped.',
  refused: 'The model declined to answer this.',
  cutOff: 'Cut off at the token limit.',
  previousVersion: 'Previous version',
  nextVersion: 'Next version',
  versionOf: 'Version {number} of {total}',
  edit: 'Edit',
  retry: 'Retry',
  /** Tokens that went to the model, and that it wrote. */
  usage: '{input} in · {output} out tokens',
  message: 'Message',
  needKey: 'Add an API key above, then type a message',
  attach: 'Attach',
  send: 'Send',
  wrongFile: '{name}: only images (PNG, JPEG, GIF, WebP) and text files up to 400 KB can be attached.',
  // Read out by screen readers
  waiting: 'Waiting for the reply…',
  declined: 'The model declined to answer.',
  finished: 'Reply finished. {text}',
  error: 'Error: {reason}',
  // Words in an exported Markdown file
  mdModel: 'Model: {model}',
  mdSystem: 'System',
  mdImage: 'image: {name}',
  mdFile: 'File: {name}',
  // Why a request failed. {status} is a number like 401.
  key: 'The server refused the key ({status}). Check that it is correct and has access to this model.',
  missing: 'Not found (404). Check the base URL and the model name.',
  /** {path} is "/v1". */
  missingOpenai: 'Not found (404). Check the base URL (it usually ends in {path}) and the model name.',
  limit: 'Rate limited or out of credit (429). Wait a moment, or check the account’s limits.',
  status: 'The server returned {status}.',
  broke: 'The server stopped with an error.',
  noReply: 'The request didn’t get a readable reply. Either the server can’t be reached, or it doesn’t allow calls from a web page (CORS).',
  // What to do about it
  helpAnthropic: 'The Anthropic Messages API accepts browser calls; this tool sends its direct-browser-access header. Check your connection and the base URL.',
  /** {variable} and {example} are code. */
  helpOllama: 'Ollama: allow this site with the {variable} environment variable, e.g. {example}, then restart Ollama.',
  helpLmStudio: 'LM Studio: Developer tab → server settings → turn on “Enable CORS”, and make sure the server is running.',
  helpNetwork: 'Your browser may ask whether this site can reach devices on your local network. Allow it.',
  helpHosted: 'Many hosted providers block calls from web pages. Use one that allows browser access, or run a model locally (Ollama, LM Studio) and connect to it.',
} as const;
