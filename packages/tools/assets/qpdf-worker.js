// Runs qpdf (compiled to WASM, in vendor/qpdf/ next to this file) off the main thread, for Protect / Unlock PDF.
// Message in:  { id, args: string[], input: Uint8Array }  (the input is written to /in.pdf; write output to /out.pdf)
// Message out: { id, code, output: Uint8Array | null, log: string[] }
// A fresh qpdf instance per job: callMain is not meant to be re-entered after it exits.
let factory = null;

self.onmessage = async (e) => {
  const { id, args, input } = e.data;
  const log = [];
  // qpdf's Emscripten build binds its output to console.log/error when an instance is created.
  const capture = (...a) => log.push(a.join(' '));
  console.log = capture;
  console.error = capture;
  console.warn = capture;
  try {
    if (!factory) {
      importScripts(new URL('vendor/qpdf/qpdf.js', self.location.href).href);
      factory = self.Module;
    }
    const qpdf = await factory({ locateFile: () => new URL('vendor/qpdf/qpdf.wasm', self.location.href).href, noInitialRun: true });
    qpdf.FS.writeFile('/in.pdf', input);
    let code;
    try {
      code = qpdf.callMain(args);
    } catch (err) {
      if (typeof err?.status === 'number') code = err.status;
      else { log.push(String(err)); code = 99; }
    }
    let output = null;
    try { output = qpdf.FS.readFile('/out.pdf'); } catch { /* no output */ }
    self.postMessage({ id, code, output, log }, output ? [output.buffer] : []);
  } catch (err) {
    self.postMessage({ id, code: 99, output: null, log: [...log, String(err)] });
  }
};
