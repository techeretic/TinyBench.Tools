/** The notice, download and messages of every tool that runs an AI model on the device. */
export default {
  note: 'This tool runs an AI model on your device. The first time, it downloads the {model} ({size}) from {host}, once. It’s saved in this browser, so the tool then works offline. Your files never leave your device.',
  noteFallback: 'This tool runs an AI model on your device. The first time, it downloads the {model} ({size}) from {host} (or {other} if that’s unavailable), once. It’s saved in this browser, so the tool then works offline. Your files never leave your device.',
  // The same two, for when parts of the files go to the user’s own AI provider
  noteOnly: 'This tool runs an AI model on your device. The first time, it downloads the {model} ({size}) from {host}, once. It’s saved in this browser, so the tool then works offline.',
  noteFallbackOnly: 'This tool runs an AI model on your device. The first time, it downloads the {model} ({size}) from {host} (or {other} if that’s unavailable), once. It’s saved in this browser, so the tool then works offline.',
  /** {license} is a licence’s name, like "MIT". */
  source: 'Model: <link>{name}</link> · {license} license · version {version}',
  ourCopy: 'TinyBench’s copy',
  checking: 'Checking this device…',
  download: 'Download the model ({size})',
  resume: 'Resume download ({saved} of {size} saved)',
  progress: 'Model download progress',
  downloading: 'Downloading: {saved} of {size} ({percent}%)',
  onGpu: 'Runs on your graphics chip (WebGPU)',
  onCpu: 'Runs on your processor (WebAssembly)',
  readyGpu: 'Runs on your graphics chip (WebGPU). The {model} is saved in this browser ({size}); you can delete it in <link>Settings</link>.',
  readyCpu: 'Runs on your processor (WebAssembly). The {model} is saved in this browser ({size}); you can delete it in <link>Settings</link>.',
  // Why a model can't run here
  needsHttps: 'AI tools need a secure address, and this page was opened over plain http://. Open it at an https:// address, or at http://localhost on the computer that runs it.',
  needsStorage: 'This browser can’t save AI models on the device, so this tool can’t run here. A current version of any major browser can.',
  needsWebgpu: 'This tool needs WebGPU (the browser’s access to the graphics chip), and this browser or device doesn’t offer it. A recent desktop browser usually does.',
  needsMemory: 'This model needs about {need} of memory to run, and this device reports {have}.',
  needs16bit: 'This device’s graphics chip doesn’t support the 16-bit numbers this model uses.',
  gpuTooSmall: 'This device’s graphics chip can’t hold this model.',
  noSpace: 'Not enough free storage for this model: it needs {need} and the browser allows {have} more.',
  stopped: 'The download stopped.',
  notStarted: 'The model could not start.',
  /** It was deleted while the tool was open. */
  notSaved: 'This model is not downloaded yet.',
  // In the tools: before the download, and while the model loads
  needed: 'Download the model above first.',
  starting: 'Starting the model…',
} as const;
