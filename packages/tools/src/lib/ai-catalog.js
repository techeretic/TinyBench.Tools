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
  // Object Eraser (TOOL-117): an inpainting model (Apache-2.0) for 512 × 512 squares, with
  // 8-bit weights and float maths. WebGPU when available (a fill takes about 12 s on one
  // processor thread), the processor otherwise.
  {
    id: 'inpaint-v1',
    name: 'inpainting model',
    source: 'hub',
    repo: 'opencv/inpainting_lama',
    revision: 'aee6d22f0a13e5e35af1c9a1c3afd62841fc6f3f',
    files: [
      { path: 'inpainting_lama_2025jan.onnx', bytes: 92591623, sha256: '7df918ac3921d3daf0aae1d219776cf0dc4e4935f035af81841b40adcf74fdf2' },
    ],
    memoryMB: 1200,
    webgpu: 'preferred',
    license: 'Apache-2.0',
  },
  // Portrait Blur (TOOL-118): a small monocular depth model (Apache-2.0), 8-bit weights, input
  // about 518 px on the short side. Output matches full precision closely (correlation 0.999).
  {
    id: 'depth-v1',
    name: 'depth model',
    source: 'site',
    repo: 'onnx-community/depth-anything-v2-small',
    revision: '4472b7362082ad9968fee890ca0f1e5aca36b93d',
    files: [{ path: 'onnx/model_quantized.onnx', bytes: 27258801, sha256: 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d' }],
    memoryMB: 400,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  // Noise Remover (TOOL-119), studio: a deep filtering network for 48 kHz speech (MIT), the
  // neural graph only; lib/denoise.ts does the processing around it. Matches the original model
  // to 70 dB on a 23 s clip (see the ticket).
  {
    id: 'denoise-studio-v1',
    name: 'studio noise removal model',
    source: 'site',
    repo: 'soniqo/DeepFilterNet3-ONNX',
    revision: '63d8ba442ba900143c468b798e94a04009b2f0c9',
    files: [{ path: 'deepfilter.onnx', bytes: 8608859, sha256: 'e1157049059434ae0d5857e32c812abea227b975e946b2eb64d001abbce156d3' }],
    memoryMB: 400,
    webgpu: 'cpu',
    license: 'MIT',
  },
  // Token Counter (TOOL-121): tokenizer files only (no network weights), served by this site.
  // Counts match the reference tokenizers exactly on our test set.
  {
    id: 'tok-200k-v1',
    name: '200k-vocabulary tokenizer',
    source: 'site',
    repo: 'Xenova/gpt-4o',
    revision: '7956d98f2a83b2751a98ea7136fdf7fe6cf54e69',
    files: [
      { path: 'tokenizer.json', bytes: 9729051, sha256: '43a3ad4618a6a938f8c2614154ea10c31ad53a62d5683ae0b0e6133575cef07e' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'MIT',
  },
  {
    id: 'tok-100k-v1',
    name: '100k-vocabulary tokenizer',
    source: 'site',
    repo: 'Xenova/gpt-4',
    revision: '1d9f1f1b1fae88c0e4df1dab0a397f8de6229075',
    files: [
      { path: 'tokenizer.json', bytes: 4233780, sha256: '239eb2359f79c38497476671aaa835e01fb43d42743c612a8514a0dfa2ac93a2' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'MIT',
  },
  {
    id: 'tok-152k-v1',
    name: '152k-vocabulary tokenizer',
    source: 'site',
    repo: 'Qwen/Qwen2.5-0.5B-Instruct',
    revision: '7ae557604adf67be50417f59c2c2f167def9a775',
    files: [
      { path: 'tokenizer.json', bytes: 7031645, sha256: 'c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539' },
      { path: 'tokenizer_config.json', bytes: 7305, sha256: '5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'tok-131k-v1',
    name: '131k-vocabulary tokenizer',
    source: 'site',
    repo: 'mistralai/Mistral-Nemo-Instruct-2407',
    revision: '04d8a90549d23fc6bd7f642064003592df51e9b3',
    files: [
      { path: 'tokenizer.json', bytes: 9264445, sha256: 'e11c71726323d33da7b8d6f6f269f1988931c0a52b7122bcdd8c05042974e0db' },
      { path: 'tokenizer_config.json', bytes: 181297, sha256: '67f3aeef765b7d78012a081dba98efd4900cd2bac24eac182296841c7e2aef2a' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'tok-128k-v1',
    name: '128k-vocabulary tokenizer',
    source: 'site',
    repo: 'deepseek-ai/DeepSeek-V3-0324',
    revision: 'e9b33add76883f293d6bf61f6bd89b497e80e335',
    files: [
      { path: 'tokenizer.json', bytes: 7847652, sha256: '621ac2e32d0dba658404412318818aaa8ce8cda492e59830109d8da6b517fb41' },
      { path: 'tokenizer_config.json', bytes: 3883, sha256: '7f1394a1791473968ebf8ca25adc2c7f4678388a85c4aff1d4cffca881828734' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'MIT',
  },
  // Find Personal Info (TOOL-120): a small named-entity model (upstream Apache-2.0), cased,
  // 8-bit weights: names, places and organizations. Same answers as full precision on our checks.
  {
    id: 'ner-v1',
    name: 'name recognition model',
    source: 'hub',
    repo: 'onnx-community/distilbert-NER-ONNX',
    revision: '3a19fe9404a4469d91aa3d551558a97f68872f67',
    files: [
      { path: 'onnx/model_quantized.onnx', bytes: 65772734, sha256: '9419a876387ff2bbe5f21ab7429c7bef93eac86c50353390d4d8fca6e4a210d8' },
      { path: 'tokenizer.json', bytes: 669021, sha256: 'cb26b43c98e8266ae3e99c2a583cf8315d73b33a17e6b20b4df7ff1f22392d34' },
    ],
    memoryMB: 400,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  // Alt Text (TOOL-116): a 230M-parameter vision-language model (MIT), 8-bit weights, run on the
  // processor: image encoder, token embeddings, text encoder and decoder.
  {
    id: 'describe-image-v1',
    name: 'image description model',
    source: 'hub',
    repo: 'onnx-community/Florence-2-base-ft',
    revision: 'e88a44eaf3791a35eae0c5a47b3dbcd36e67eb6f',
    files: [
      { path: 'onnx/vision_encoder_quantized.onnx', bytes: 93746540, sha256: '3b79d54f23f666f731549db23cb070c35a979ce19cbd9720e90e67a78dc9768c' },
      { path: 'onnx/embed_tokens_quantized.onnx', bytes: 39390433, sha256: '6b2258db1c8ee9b160576ccde3cd3814d83a2edaed0dd1c6ca9ff3c38fa62214' },
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 43651493, sha256: 'f4ad7a68f1fb875d3bcf735ea14a7021b7ba7e83baf7cf10289881b4ed6d9b85' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 98177697, sha256: 'f22f52f980c33df0efa15932c2f3db6d9d3595ce6387eca938b8cfe23dc4c641' },
      { path: 'tokenizer.json', bytes: 2297961, sha256: 'd69dcdb2323e124ac4f800cb9863ddccea0d7bb11e16125e8df3bd60f2f8aeac' },
      { path: 'config.json', bytes: 5432, sha256: 'd90c22ed72eb55291f183fcd9b98ebd3bd3d92bfcffb6c7f6e1606085e793525' },
    ],
    memoryMB: 1000,
    webgpu: 'cpu',
    license: 'MIT',
  },
  // Text to Speech (TOOL-115): an 82M-parameter speech model (Apache-2.0), 8-bit weights, run on
  // the processor, with six voices (each a 510 × 256 table of style vectors).
  {
    id: 'tts-voice-v1',
    name: 'speech model and voices',
    source: 'hub',
    repo: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    revision: '1939ad2a8e416c0acfeecc08a694d14ef25f2231',
    files: [
      { path: 'onnx/model_quantized.onnx', bytes: 92361116, sha256: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478' },
      { path: 'tokenizer.json', bytes: 3497, sha256: '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34' },
      { path: 'voices/af_heart.bin', bytes: 522240, sha256: 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b' },
      { path: 'voices/af_bella.bin', bytes: 522240, sha256: 'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b' },
      { path: 'voices/am_michael.bin', bytes: 522240, sha256: '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1' },
      { path: 'voices/am_fenrir.bin', bytes: 522240, sha256: 'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43' },
      { path: 'voices/bf_emma.bin', bytes: 522240, sha256: '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73' },
      { path: 'voices/bm_george.bin', bytes: 522240, sha256: 'c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc' },
    ],
    memoryMB: 600,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  // Text to Speech (TOOL-115): English pronunciation dictionaries (Apache-2.0), American and
  // British, from the speech model's own text tools; served by the site.
  {
    id: 'tts-lexicon-us-v1',
    name: 'American English pronunciation dictionary',
    source: 'site',
    from: 'github',
    repo: 'hexgrad/misaki',
    revision: 'fba1236595f2d2bf21d414ba6e57d25256afada3',
    files: [
      { path: 'misaki/data/us_gold.json', bytes: 3000469, sha256: 'dc414872a49a28ae6c141463d502fd945f3b2fde040484fdc47d00cc4612686f' },
      { path: 'misaki/data/us_silver.json', bytes: 3099517, sha256: 'de8f67be911bb6c659187b4a65fd966b6a30e56350e0f790d763210b053ac475' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'tts-lexicon-gb-v1',
    name: 'British English pronunciation dictionary',
    source: 'site',
    from: 'github',
    repo: 'hexgrad/misaki',
    revision: 'fba1236595f2d2bf21d414ba6e57d25256afada3',
    files: [
      { path: 'misaki/data/gb_gold.json', bytes: 2838552, sha256: '29e62f4b60261c88f7f3c2c7811ca3825978948090b72d2b27d565b729282f71' },
      { path: 'misaki/data/gb_silver.json', bytes: 3663898, sha256: '48131e2d92ccc41655f4543e87e0f938e71463eb5a54be7f0693bb712ebb6bce' },
    ],
    memoryMB: 100,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  // Translate (TOOL-114): one small encoder-decoder model per language pair (Apache-2.0; English to
  // German is CC-BY-4.0, credited in the tool). 8-bit weights, run on the processor.
  // Files: encoder, decoder (merged, with cache), tokenizer, model dimensions.
  {
    id: 'mt-en-es-v1',
    name: 'English to Spanish translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-en-es',
    revision: '4b002a4c7edd54a7ced58877258b87f7efd3f892',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 52899742, sha256: '03434edd1147e6c49e22066e9dc5888235e99cc35a6711d1c4ea5b06455d5da9' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 60212804, sha256: '58ee5ddd6e22d1693d8722b90c1486afb93700a4376cf28fd74175052ad530ae' },
      { path: 'tokenizer.json', bytes: 6262682, sha256: '285eb29e7155ee48851a77960797813f86a125f70d2c1a124f613f1fbd2b19c3' },
      { path: 'config.json', bytes: 1468, sha256: '499eae1f97eeba63172fc884f92fd727ae803b7ceb79c0f653aa4b011152af2f' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-es-en-v1',
    name: 'Spanish to English translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-es-en',
    revision: 'eadfd7c658a9d8929ac3b8e996b68a68e2c7d480',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 52899742, sha256: 'c01e70f8455efc350831aa2af7ed187b16829241f0018ba07d1ba643a391bc18' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 60212804, sha256: '4cd91ab30240d295ce907b5100826031838c672005e57e524d711122d75605fa' },
      { path: 'tokenizer.json', bytes: 6262682, sha256: '285eb29e7155ee48851a77960797813f86a125f70d2c1a124f613f1fbd2b19c3' },
      { path: 'config.json', bytes: 1433, sha256: 'fab3a7f93185bc5aa7b419f6a1e6e74d98c8f2a506c94493d3019bf46da3478d' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-en-fr-v1',
    name: 'English to French translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-en-fr',
    revision: '28726206f80896b90035bd99cccd5cc1e151f916',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 50090398, sha256: '0a81bdba62f53223740a8c6c6f58e716eba8ea1f92dfa569caf27ed5e3b6a0f7' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 57381512, sha256: '333b244bce16023df04541c8cf9fd60aec9b0569da393c4b831d561897b0bda8' },
      { path: 'tokenizer.json', bytes: 5637839, sha256: '8391785c1a2139e7af4678571ccd8dc654ecbb72e4be186940f65d7c604f0246' },
      { path: 'config.json', bytes: 1411, sha256: 'b522b73fcc86f77981349c1df2a2e041eed0dbcbea4acf2635019cf21d51ffc0' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-fr-en-v1',
    name: 'French to English translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-fr-en',
    revision: '6b166a182780e118c997879d0ad5be4b53671644',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 50090398, sha256: 'e727cb26ac6bf816394c49671af69c9ae5798868fed1e40849872415dffc1772' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 57381512, sha256: '73bc7ac8e29c42e6f212ebcc29a2991d3646a04aabb642c0036aa54b40e4e1a9' },
      { path: 'tokenizer.json', bytes: 5637839, sha256: '8391785c1a2139e7af4678571ccd8dc654ecbb72e4be186940f65d7c604f0246' },
      { path: 'config.json', bytes: 1411, sha256: '6c2851f154d7b88c7767e4fdcf8a5694a36a456bfa6cbcde1b13fdbade3b56f6' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-en-de-v1',
    name: 'English to German translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-en-de',
    revision: '1ca130c44c4c5441ef16d48aae521a424ab644f7',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 49366942, sha256: '15834b45fabd2dfb8c6c029b3ca3e7289aeefd90ece798ce42bcf548d1bd3b8d' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 56652404, sha256: '8b46a825964cdd182fe47cc780f0fb87d357eae1f47cf20aa63c1c09be5b510c' },
      { path: 'tokenizer.json', bytes: 5498450, sha256: '8e0fcf45621ea87fa680c7f9969c37a7f819c1f4c7658a2e6e0879b866a14b17' },
      { path: 'config.json', bytes: 1411, sha256: '517955ebf66cd6523f9982851dd41771b74fb2d9c00b4933ba2922ac7a63336f' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'CC-BY-4.0',
  },
  {
    id: 'mt-de-en-v1',
    name: 'German to English translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-de-en',
    revision: '399dfd68706739fffd503f876093e455ae268a06',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 49366942, sha256: '4cedda8f8c89b72a42b3c6cd1e7a27f2de24457093e3bf80cb3e46829641fcd8' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 56652404, sha256: '4712800584b2d77c2f9e620bf29523e2b20b62f65ade5011ee01780e2b0ea5d3' },
      { path: 'tokenizer.json', bytes: 5498450, sha256: '8e0fcf45621ea87fa680c7f9969c37a7f819c1f4c7658a2e6e0879b866a14b17' },
      { path: 'config.json', bytes: 1376, sha256: '6754743ec4754957d8552dad869d1314f3af6626b67446ec4cebe5e2fbaa0fc4' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-en-hi-v1',
    name: 'English to Hindi translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-en-hi',
    revision: '7aad72006a1588a9c3485ed6203aed99eebbc872',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 51337630, sha256: '3045cd6eaf06db96cff853204d6f0ffeb0c5af238a4f5a87a19fcaa94f7493c4' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 58638488, sha256: '8baba43a14b15ca4543d30ab36e7d34f2e516fb9af7e0b83b77a5e6a6f66d198' },
      { path: 'tokenizer.json', bytes: 6679560, sha256: 'f493d2d245a353cf9cb3d7f92ef60fd8d65f88efc91d73a1e22ee0f714a68928' },
      { path: 'config.json', bytes: 1389, sha256: '2f7015bbf571018afd1a365d1ade99a648bc89edf3146be93ec0e23cbffd6302' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-hi-en-v1',
    name: 'Hindi to English translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-hi-en',
    revision: '99853100ed9d932987a6816e8cf7b1b6742a6116',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 50916254, sha256: 'dc5a1b084a83019bbb9798809dea5f2d16cc30a9a257238ec93120b3c2892ebf' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 58213820, sha256: '52655659006c8ce742cc761282d49b3be4e73bfbf080f1b6a546aa96170d5813' },
      { path: 'tokenizer.json', bytes: 6578153, sha256: 'bcf130f7fd0c371040618d74b6f19cf252d73c6734443676016302e4b94d78bb' },
      { path: 'config.json', bytes: 1376, sha256: '871af963159a6d00721312fc21782633a389461b6dab23c76cd7c0e68236764d' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'mt-ja-en-v1',
    name: 'Japanese to English translation model',
    source: 'hub',
    repo: 'Xenova/opus-mt-ja-en',
    revision: '1a906cfaaf7c8f4193f67f5885c082aa6dbd9d16',
    files: [
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 50705822, sha256: '345262b16bcdda1468b0f3380c112b7ce79f731176b4b1d21f6edd5b2ae0d25c' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 58001744, sha256: 'b304d0014e4e1575437b6af95467b6cb54405d923732d8359113bd6dbbee93c0' },
      { path: 'tokenizer.json', bytes: 5991485, sha256: '770ff2855437cf44f1f110550c5a9dca773253a167aeac36076b2073d259aa3b' },
      { path: 'config.json', bytes: 1376, sha256: 'd35476f1d3858883feec67e5a63ddc387452a70fda9c8e26db99c71aa2ad6a34' },
    ],
    memoryMB: 500,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
];

// Image Upscaler (TOOL-110): 4× super-resolution, small compact networks (BSD-3-Clause, from the
// official Real-ESRGAN weights), both served by the site. "Photo" is the general model (any
// input size); "illustration" is the anime/art model, exported for fixed 256×256 tiles.
models.push(
  {
    id: 'upscale-photo-v1',
    name: 'photo upscaling model',
    source: 'site',
    repo: 'CoderViking/realesr-general-x4v3-onnx',
    revision: 'c6a971706797c7502945a2b4c4274fce4900d4ab',
    files: [{ path: 'realesr-general-x4v3.onnx', bytes: 4866417, sha256: '1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112' }],
    memoryMB: 600,
    webgpu: 'preferred',
    license: 'BSD-3-Clause',
  },
  {
    id: 'upscale-art-v1',
    name: 'illustration upscaling model',
    source: 'site',
    repo: 'Tomoali/realesr-animevideov3-onnx',
    revision: '903f497f80951d432ca187d50d4df7ccddf822bb',
    files: [{ path: 'animevideov3_nchw_256x256_fp32.onnx', bytes: 2494775, sha256: '139f166bd2b955c7d4cd31ca2616eb97dacc4365c1c315d880735ce72a0663d9' }],
    memoryMB: 600,
    webgpu: 'preferred',
    license: 'BSD-3-Clause',
  },
);

// Photo Noise Remover (#12): a denoising network trained on real camera noise (MIT), fixed
// 256×256 input in float32, run in overlapping tiles. 118 MB, so it comes from the model hub.
models.push({
  id: 'photo-denoise-v1',
  name: 'photo noise removal model',
  source: 'hub',
  repo: 'mlboydaisuke/NAFNet-SIDD-width32-OpenVINO',
  revision: 'ccea65867e9e54460335054c81eea25524edac4d',
  files: [{ path: 'nafnet_sidd_width32_fp16.onnx', bytes: 123972868, sha256: 'a9ca266868fad47ce1d19ae2677809e8e69a3c131afbe54ba24c431fe0dc069a' }],
  memoryMB: 1024,
  webgpu: 'preferred',
  license: 'MIT',
});

// Blur Faces & Plates (TOOL-111): small detectors from the OpenCV model zoo, served by the site.
// Faces: 640×640 anchor-free detector (MIT). Plates: 320×240 detector trained on Chinese plates
// (Apache-2.0): it finds many other plates too, but less reliably, and the tool says so.
models.push(
  {
    id: 'face-detect-v1',
    name: 'face detection model',
    source: 'site',
    repo: 'opencv/face_detection_yunet',
    revision: '3cc26e7f1014a5ee5d74a42acee58bafc9d0a310',
    files: [{ path: 'face_detection_yunet_2023mar.onnx', bytes: 232589, sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4' }],
    memoryMB: 200,
    webgpu: 'cpu',
    license: 'MIT',
  },
  {
    id: 'plate-detect-v1',
    name: 'license plate detection model',
    source: 'site',
    repo: 'opencv/license_plate_detection_yunet',
    revision: '962e8d8849878106cb84039dab61cf97bb683b31',
    files: [{ path: 'license_plate_detection_lpd_yunet_2023mar.onnx', bytes: 4146213, sha256: '6d4978a7b6d25514d5e24811b82bfb511d166bdd8ca3b03aa63c1623d4d039c7' }],
    memoryMB: 200,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
);

// Ask Your Documents (TOOL-112). Search: a sentence-embedding model (Apache-2.0, 23 MB, 8-bit),
// served by the site. Answers: two chat models from the model hub (Apache-2.0, 4-bit weights
// with 16-bit math); the small one can fall back to the processor, slowly.
models.push(
  {
    id: 'embed-minilm-v1',
    name: 'document search model',
    source: 'site',
    repo: 'Xenova/all-MiniLM-L6-v2',
    revision: '751bff37182d3f1213fa05d7196b954e230abad9',
    files: [
      { path: 'onnx/model_quantized.onnx', bytes: 22972370, sha256: 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1' },
      { path: 'tokenizer.json', bytes: 711661, sha256: 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0' },
    ],
    memoryMB: 400,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  },
  {
    id: 'ask-small-v1',
    name: 'small language model',
    source: 'hub',
    repo: 'onnx-community/Qwen2.5-0.5B-Instruct',
    revision: '22942cb7d7ba4cc81bb4673549ca4d4614469b5e',
    files: [
      { path: 'onnx/model_q4f16.onnx', bytes: 483003582, sha256: 'b11c1dd99efd57e6c6e5bc4443a019931a5fbd5dd500d48644d8225f5ce0b2cb' },
      { path: 'tokenizer.json', bytes: 7031673, sha256: 'a8506e7111b80c6d8635951a02eab0f4e1a8e4e5772da83846579e97b16f61bf' },
      { path: 'config.json', bytes: 678, sha256: '777e01f0fbb3346eb229cb6fb278ed6533c1e4dcb9ebf4bed0f6e94ef17fa1b5' },
      { path: 'generation_config.json', bytes: 242, sha256: 'f7e7ce458658b2d40d9eb213b91b77a8bf698845ab89360976722d7ac46928a3' },
    ],
    memoryMB: 1500,
    tensorMB: 280,
    webgpu: 'preferred',
    f16: true,
    license: 'Apache-2.0',
  },
  {
    id: 'ask-better-v1',
    name: 'larger language model',
    source: 'hub',
    repo: 'onnx-community/Qwen2.5-1.5B-Instruct',
    revision: 'd54957e3af1be04546436e874a60fe386041b244',
    files: [
      { path: 'onnx/model_q4f16.onnx', bytes: 1221878940, sha256: '19dec9f63488016185ba997d5e4492b5ac5b4f7ef1abb45243a91de958838dcd' },
      { path: 'tokenizer.json', bytes: 7031673, sha256: 'a8506e7111b80c6d8635951a02eab0f4e1a8e4e5772da83846579e97b16f61bf' },
      { path: 'config.json', bytes: 809, sha256: '215eb99c4955b0c42ea9f6e0980d922c228950c5dbc09bde6dc451fbba4d21f3' },
      { path: 'generation_config.json', bytes: 242, sha256: 'f7e7ce458658b2d40d9eb213b91b77a8bf698845ab89360976722d7ac46928a3' },
    ],
    memoryMB: 3000,
    tensorMB: 450,
    webgpu: 'required',
    f16: true,
    license: 'Apache-2.0',
  },
);

// Image to Text and Make PDF Searchable (TOOL-109): text recognition data for the OCR engine,
// one small file per language (the engine's "fast" models, Apache-2.0, 1-4 MB each), all served
// by the site. [code, bytes, sha256]; ids are ocr-<code>-v1. Plain names are set in ocr.ts.
const OCR_REPO = 'lm-kit/tessdata-fast';
const OCR_REVISION = 'bc1f3580293f86fabee4b57cdff0c96a7d15bef0';
/** @type {[string, number, string][]} */
export const ocrPacks = [
  ['ara', 1432056, 'e3206d3dc87fd50c24a0fb9f01838615911d25168f4e64415244b67d2bb3e729'],
  ['bul', 1675212, 'aebc9b0fcc8cfaf8a9f38a02bb7b85052bd850744696a2c11cf0081820e5b21e'],
  ['ces', 3795684, '934bcaf97ef3348413263331131c9fa7f55f30db333c711929c124fb635f7e1b'],
  ['chi_sim', 2469156, 'a5fcb6f0db1e1d6d8522f39db4e848f05984669172e584e8d76b6b3141e1f730'],
  ['chi_tra', 2366642, '529c5b5797d64b126065cd55f2bb4c7fd7b15790798091b1ff259941a829330b'],
  ['dan', 2580059, 'acb1fd074487a31d1294fcdfd7d7c673467ffd8aeacb2ccd61ebcbf04eb4e2fa'],
  ['deu', 1525436, '19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d'],
  ['ell', 1419514, '4fba8a0b461038d51f1c20d043d4f2ac38c4e778f1b90830847f7bd8fa3ba726'],
  ['eng', 4113088, '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2'],
  ['fas', 431500, 'db1c0a91208aff00d3cf1ed2c1d23f76419afd5f024688b4f71adc3f2ce4a505'],
  ['fin', 7865732, '61a04cd62b507c3d9ae0e1cda399e6715ebf49dea9df47897c8acdcd3bd3e13c'],
  ['fra', 1130365, 'ced037562e8c80c13122dece28dd477d399af80911a28791a66a63ac1e3445ca'],
  ['heb', 961404, '11f9e43ab227f786352a50f75c94c2e9906f1baba86d93276da19da7ce0904db'],
  ['hin', 1122751, '4c73ffc59d497c186b19d1e90f5d721d678ea6b2e277b719bee4e2af12271825'],
  ['hrv', 4103348, '9e515d9832ce259dbab550b1cc6b998f8b929faf2edacaaca981b05adb130571'],
  ['hun', 5296273, '35067e7cfe102dcdc953f9a758fdfaa6296b17a1ee6d874ee780fa306430b9fb'],
  ['hye', 3463717, 'b701d0d95799a716143dedb0197504e56f27a1bb133d6607ff5778c6988cb67c'],
  ['ind', 1122661, '69786901da87ab8766c1ea7fbb10b28f2110c14da3f6c8f2735df131fba95d88'],
  ['ita', 2701314, 'b8f89e1e785118dac4d51ae042c029a64edb5c3ee42ef73027a6d412748d8827'],
  ['jpn', 2471260, '1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d'],
  ['kor', 1677415, '6b85e11d9bbf07863b97b3523b1b112844c43e713df8b66418a081fd1060b3b2'],
  ['nld', 6050296, 'ced0e5e046a84c908a6aa7accbef9a232c4a5d9a8276691b81c6ee64d02963f6'],
  ['nor', 3610079, '0451eb4f8049ae78196806bf878a389a2f40f1386fe038568cf4441226ba6ef2'],
  ['pol', 4765518, 'c4476cdbc0e33d898d32345122b7be1cbf85ace15f920f06c7714756e1ef79b2'],
  ['por', 1982756, 'c4932b937207a9514b7514d518b931a99938c02a28a5a5a553f8599ed58b7deb'],
  ['ron', 2376323, '9adfde6b51ba4b97efd10ea37c3070fd3fc2bad7815e81f5c3c198cd96216cc9'],
  ['rus', 3861738, 'e16e5e036cce1d9ec2b00063cf8b54472625b9e14d893a169e2b0dedeb4df225'],
  ['slk', 4427661, 'fbcc400a9c74c6a13d922fcb1211b655d1b165387b675ed75cd2dbd756b974a5'],
  ['spa', 2294433, '6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464'],
  ['srp', 2149931, 'aa41ae3d9cc705e60d398ab38a5c3cc8b772c0d420c7d4f0859beb13d0e321b6'],
  ['swe', 4167034, 'f7304988d41f833efebcc2d529df54b1903ecebbc3da1faabd19a0fddd4fe586'],
  ['tha', 1072600, '294227cc2d1292b0acb28d61d4115c88252b96d466ca90b417cf4cf0c67bf07c'],
  ['tur', 4550554, '7393381111e1152420fc4092cb44eef4237580d21b92bf30d7d221aad192c6b7'],
  ['ukr', 3825102, 'd59e53e2bded32f4445f124b4b00240fcac7e8044c003ab822ccb94f0b3db59b'],
  ['vie', 531275, '79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1'],
];
for (const [code, bytes, sha256] of ocrPacks) {
  models.push({
    id: `ocr-${code}-v1`,
    name: 'text recognition data',
    source: 'site',
    repo: OCR_REPO,
    revision: OCR_REVISION,
    files: [{ path: `${code}.traineddata`, bytes, sha256 }],
    memoryMB: 200,
    webgpu: 'cpu',
    license: 'Apache-2.0',
  });
}

// TinyBench's own copies on the model hub (TOOL-159): the same files, byte for byte, in the
// pshetye account. Large (hub) models: browsers try the copy first, then the original repo. Small (site)
// models: browsers only ever use the site; the build fetches them from the copy first. Key:
// "<original repo>@<pinned revision>". A new model must be copied there too (mirror.py).
/** @type {Record<string, [string, string]>} */
const MIRRORS = {
  'BritishWerewolf/U-2-Netp@7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8': ['pshetye/BritishWerewolf-U-2-Netp', 'a31100776fc2b2dcf0ef57454f6d1f5c567ef4fe'],
  'CoderViking/realesr-general-x4v3-onnx@c6a971706797c7502945a2b4c4274fce4900d4ab': ['pshetye/CoderViking-realesr-general-x4v3-onnx', '25ad41990ff708538e69dead6aa1e94c89e87f3f'],
  'Qwen/Qwen2.5-0.5B-Instruct@7ae557604adf67be50417f59c2c2f167def9a775': ['pshetye/Qwen-Qwen2.5-0.5B-Instruct', '7241e5c9aa271bbcf1ad8d5f8ba7056ab6dd05ec'],
  'Tomoali/realesr-animevideov3-onnx@903f497f80951d432ca187d50d4df7ccddf822bb': ['pshetye/Tomoali-realesr-animevideov3-onnx', 'b2522af7ec00e6751758e1f2d3d860a15bb18b05'],
  'Xenova/all-MiniLM-L6-v2@751bff37182d3f1213fa05d7196b954e230abad9': ['pshetye/Xenova-all-MiniLM-L6-v2', 'be82b066feb871efcfb0ad71250b229683b6a380'],
  'Xenova/gpt-4@1d9f1f1b1fae88c0e4df1dab0a397f8de6229075': ['pshetye/Xenova-gpt-4', 'bd9469836b4655f587f6fe931dd0e3fdbc95c605'],
  'Xenova/gpt-4o@7956d98f2a83b2751a98ea7136fdf7fe6cf54e69': ['pshetye/Xenova-gpt-4o', '22b63d1aa9d0a8b1ac56257acf15a08b1a7bfefc'],
  'Xenova/opus-mt-de-en@399dfd68706739fffd503f876093e455ae268a06': ['pshetye/Xenova-opus-mt-de-en', '40ed876af2092b17376cc952e9283caaba3d43ba'],
  'Xenova/opus-mt-en-de@1ca130c44c4c5441ef16d48aae521a424ab644f7': ['pshetye/Xenova-opus-mt-en-de', '19b1c79832327176a15e98cb7a2190de89ae5f0c'],
  'Xenova/opus-mt-en-es@4b002a4c7edd54a7ced58877258b87f7efd3f892': ['pshetye/Xenova-opus-mt-en-es', '0e751b5caa24060463bd92dcb0884329e571036f'],
  'Xenova/opus-mt-en-fr@28726206f80896b90035bd99cccd5cc1e151f916': ['pshetye/Xenova-opus-mt-en-fr', '62d066d186e896ebc38c8405610aa148836d24b9'],
  'Xenova/opus-mt-en-hi@7aad72006a1588a9c3485ed6203aed99eebbc872': ['pshetye/Xenova-opus-mt-en-hi', '7914e9bee805d118039697b586530150ff59e689'],
  'Xenova/opus-mt-es-en@eadfd7c658a9d8929ac3b8e996b68a68e2c7d480': ['pshetye/Xenova-opus-mt-es-en', 'f3386521c5e27f04cc1e5ac2420c38a9a52985a4'],
  'Xenova/opus-mt-fr-en@6b166a182780e118c997879d0ad5be4b53671644': ['pshetye/Xenova-opus-mt-fr-en', '0cbd85b2251bfeb69ed79711f074c9df62980ca1'],
  'Xenova/opus-mt-hi-en@99853100ed9d932987a6816e8cf7b1b6742a6116': ['pshetye/Xenova-opus-mt-hi-en', '35f3b7e8bf7f3d7185dd717064c27756c64b7be7'],
  'Xenova/opus-mt-ja-en@1a906cfaaf7c8f4193f67f5885c082aa6dbd9d16': ['pshetye/Xenova-opus-mt-ja-en', 'a0f2ca881aff0461a63b995a4ba1f8802431e482'],
  'deepseek-ai/DeepSeek-V3-0324@e9b33add76883f293d6bf61f6bd89b497e80e335': ['pshetye/deepseek-ai-DeepSeek-V3-0324', '26b2ba6babcca7f7eb983a261df1064d89bc5879'],
  'hexgrad/misaki@fba1236595f2d2bf21d414ba6e57d25256afada3': ['pshetye/hexgrad-misaki', '1132b0613415238e932e00a5e4e3f02018de8914'],
  'lm-kit/tessdata-fast@bc1f3580293f86fabee4b57cdff0c96a7d15bef0': ['pshetye/lm-kit-tessdata-fast', '475c4e151e5c9a088f6d8cb26295f2b0d4251136'],
  'mistralai/Mistral-Nemo-Instruct-2407@04d8a90549d23fc6bd7f642064003592df51e9b3': ['pshetye/mistralai-Mistral-Nemo-Instruct-2407', 'c39c0a5daf09eaa22f81bac20756e7867681bc7e'],
  'mlboydaisuke/NAFNet-SIDD-width32-OpenVINO@ccea65867e9e54460335054c81eea25524edac4d': ['pshetye/mlboydaisuke-NAFNet-SIDD-width32-OpenVINO', 'c57104e6e97104369b47def757484e69200b9301'],
  'onnx-community/BiRefNet_lite-ONNX@de15b22ba131738a16dff04aab8bdf8dc32e3ac1': ['pshetye/onnx-community-BiRefNet_lite-ONNX', '6dc5c185450b820cc3ddc271204b2eeb6fc67a74'],
  'onnx-community/Florence-2-base-ft@e88a44eaf3791a35eae0c5a47b3dbcd36e67eb6f': ['pshetye/onnx-community-Florence-2-base-ft', 'a98317f5ae13ce0a6b4b875271b248ee51c822df'],
  'onnx-community/Kokoro-82M-v1.0-ONNX@1939ad2a8e416c0acfeecc08a694d14ef25f2231': ['pshetye/onnx-community-Kokoro-82M-v1.0-ONNX', '6b653569b14e4cd12fedf0813761ddbf6bed4b8f'],
  'onnx-community/Qwen2.5-0.5B-Instruct@22942cb7d7ba4cc81bb4673549ca4d4614469b5e': ['pshetye/onnx-community-Qwen2.5-0.5B-Instruct', '73dd92965f606ecc42ec07a7c4ce4b7b4a55db1d'],
  'onnx-community/Qwen2.5-1.5B-Instruct@d54957e3af1be04546436e874a60fe386041b244': ['pshetye/onnx-community-Qwen2.5-1.5B-Instruct', '107d40291708752e831577a172e397b8fe1b6bf2'],
  'onnx-community/depth-anything-v2-small@4472b7362082ad9968fee890ca0f1e5aca36b93d': ['pshetye/onnx-community-depth-anything-v2-small', '8a4b05f91560352b99c7b7256cd95f5efb7c5543'],
  'onnx-community/distilbert-NER-ONNX@3a19fe9404a4469d91aa3d551558a97f68872f67': ['pshetye/onnx-community-distilbert-NER-ONNX', 'ad971cafc544a29a37124c515d4bb86cffedc99e'],
  'onnx-community/whisper-base@27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c': ['pshetye/onnx-community-whisper-base', 'ddf06dba70ae8f672a0dbfe41194e2484fa64457'],
  'onnx-community/whisper-small@36050c46d777d46dc4b5f43f6d90574fc38f8732': ['pshetye/onnx-community-whisper-small', 'dc11ba432f711bc23a6ff7247ce2f5e225e9a2ba'],
  'onnx-community/whisper-tiny@ff4177021cc41f7db950912b73ea4fdf7d01d8e7': ['pshetye/onnx-community-whisper-tiny', 'd446d8113e85980e19cddf332d8d201ff7e1d752'],
  'opencv/face_detection_yunet@3cc26e7f1014a5ee5d74a42acee58bafc9d0a310': ['pshetye/opencv-face_detection_yunet', 'c8a8ac8fd23287bbfa6f35a1464d02344ebf23a7'],
  'opencv/inpainting_lama@aee6d22f0a13e5e35af1c9a1c3afd62841fc6f3f': ['pshetye/opencv-inpainting_lama', '89ae8ba4b26e4f496f7fc13366b7df237303384a'],
  'opencv/license_plate_detection_yunet@962e8d8849878106cb84039dab61cf97bb683b31': ['pshetye/opencv-license_plate_detection_yunet', 'b6dc7b917de0d2a58b1a6ecf5a2eeca20f86842e'],
  'soniqo/DeepFilterNet3-ONNX@63d8ba442ba900143c468b798e94a04009b2f0c9': ['pshetye/soniqo-DeepFilterNet3-ONNX', '207bc55e0ecd352d8088efaa7c1bb34fa2024048'],
};
for (const m of models) {
  const copy = MIRRORS[`${m.repo}@${m.revision}`];
  if (copy) m.mirror = { repo: copy[0], revision: copy[1] };
}
