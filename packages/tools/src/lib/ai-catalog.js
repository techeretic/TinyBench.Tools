// The on-device AI models tools use (TOOL-106). Plain JS, like the tool registry, so
// `tools-assets` (Node) can read it to copy the 'site' models into a site's public folder.
// Types: ModelSpec in ai-models.ts. Each tool ticket adds its model here, with every file's
// exact size and SHA-256 at a pinned revision. Names are plain descriptions: no brand names.
//
// Source rule (decision TOOL-139): under ~50 MB → 'site' (served from the site's own
// domain); larger → 'hub' (the model-hosting service, pinned revision).

/** @type {import('./ai-models').ModelSpec[]} */
export const models = [
  // Background Remover (TOOL-107), quick: a small salient-object model (Apache-2.0), 320×320 input.
  {
    id: 'cutout-small-v1',
    name: 'small background removal model',
    source: 'site',
    repo: 'BritishWerewolf/U-2-Netp',
    revision: '7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8',
    files: [{ path: 'onnx/model.onnx', bytes: 4574861, sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8' }],
    memoryMB: 300,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  // Background Remover (TOOL-107), fine edges: a high-resolution segmentation model (MIT),
  // 1024×1024 input, half precision. Needs WebGPU: on WebAssembly it runs out of memory.
  {
    id: 'cutout-fine-v1',
    name: 'fine-edge background removal model',
    source: 'hub',
    repo: 'onnx-community/BiRefNet_lite-ONNX',
    revision: 'de15b22ba131738a16dff04aab8bdf8dc32e3ac1',
    files: [{ path: 'onnx/model_fp16.onnx', bytes: 114538221, sha256: 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402' }],
    memoryMB: 2048,
    webgpu: 'required',
    f16: true,
    license: 'MIT',
  },
];
