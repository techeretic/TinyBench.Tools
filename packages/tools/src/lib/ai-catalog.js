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
  // Transcribe (TOOL-108): encoder-decoder speech recognition, 8-bit weights, in three sizes.
  // Each runs on the processor: its 8-bit matrix ops aren't GPU kernels in ONNX Runtime Web.
  // Files: encoder, decoder (with cache), tokenizer, generation settings, model dimensions.
  {
    id: 'speech-fast-v1',
    name: 'fast speech recognition model',
    source: 'site',
    repo: 'onnx-community/whisper-tiny',
    revision: 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 10124990, sha256: '2af4a414ca47aa30f61246017e5fe82b0a8d229281d1255ba666a2a7f6b84d19' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 30719241, sha256: '25e807a962b6349356d0ea5d0dfe530b7e5bf0e2a484aeca0359d03143faddd3' },
      { path: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
      { path: 'generation_config.json', bytes: 3772, sha256: 'f5c67e5a4f7102f8cb4d058bc95da276bbc19eeec997267c3bb0f25ef68facd1' },
      { path: 'config.json', bytes: 2243, sha256: '46aeea0a406afbeb563fc8e59ca10609203df4299af6a83f73752fef369efd2d' },
    ],
    memoryMB: 400,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'speech-balanced-v1',
    name: 'balanced speech recognition model',
    source: 'hub',
    repo: 'onnx-community/whisper-base',
    revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 23201314, sha256: '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 53693315, sha256: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b' },
      { path: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
      { path: 'generation_config.json', bytes: 3832, sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0' },
      { path: 'config.json', bytes: 2243, sha256: 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b' },
    ],
    memoryMB: 700,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'speech-accurate-v1',
    name: 'accurate speech recognition model',
    source: 'hub',
    repo: 'onnx-community/whisper-small',
    revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 92326160, sha256: 'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 156750845, sha256: 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9' },
      { path: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
      { path: 'generation_config.json', bytes: 3893, sha256: 'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0' },
      { path: 'config.json', bytes: 2227, sha256: '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18' },
    ],
    memoryMB: 1500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
];
