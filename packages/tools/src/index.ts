// @pshetye/tools: privacy-first browser tools as React components.
// Entry points: '@pshetye/tools' (this file), '@pshetye/tools/ds', '@pshetye/tools/styles/index.css'.
export { configureTools, toolsConfig, assetUrl, type ToolsConfig, type HrefTarget } from './config';
export { tools, categories, toolBySlug, categoryById, toolsIn, liveCategories, type ToolMeta, type Category, type CategoryId, type Faq } from './tools/registry.js';
export { loaders } from './tools/loaders';
export { default as Tool } from './tools/Tool';
export { linkLabels, observeLabels } from './lib/label-links';
export { keepFiles, keptFiles, handOffTo, handOffFiles, hasHandOff, takeHandOff, purgeExpiredFiles, clearKeptFiles, isTextFile, KEEP_MS, type KeptFiles } from './lib/handoff';
export { useToolSlug, useHandOffPending } from './lib/tool-context';
export {
  registerModels, modelSpec, modelBytes, modelHost, modelHosts, listSavedModels, deleteModel, clearModels, onModelsChange, isModelSaved,
  type ModelSpec, type ModelFile, type SavedModel,
} from './lib/ai-models';
export { useModel, ModelSession, deviceInfo, checkModel, downloadModel, backendLabel, type ModelState, type Backend, type DeviceInfo, type PlainTensor } from './lib/ai-runtime';
export { default as ModelPanel, ModelNote } from './components/ModelPanel';
