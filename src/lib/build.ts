// Which build this is. The macOS app (PUBLIC_TB_APP=1, TinyBench.macOS repo) and the self-hosted Docker image
// (PUBLIC_TB_SELFHOST=1, TOOL-153) leave out the visit counter; only tinybench.tools has it.
export const APP = import.meta.env.PUBLIC_TB_APP === '1';
export const SELF_HOSTED = import.meta.env.PUBLIC_TB_SELFHOST === '1';
export const ANALYTICS = import.meta.env.PROD && !APP && !SELF_HOSTED;
// The small self-host image (#57) leaves out the 'site' AI models (PUBLIC_TB_SITE_MODELS=0): its AI tools
// download them from TinyBench's copies on the model-hosting service, only when asked, like the large ones.
export const SITE_MODELS = import.meta.env.PUBLIC_TB_SITE_MODELS !== '0';
/**
 * The home page and header. 'jobs': starts from what people want to do, with one menu (tinybench.tools).
 * 'classic': the big headline and every button in the header (self-hosted copies and the macOS app).
 * PUBLIC_TB_HOME picks another one.
 */
export type Look = 'classic' | 'jobs';
export const LOOK: Look = import.meta.env.PUBLIC_TB_HOME || (APP || SELF_HOSTED ? 'classic' : 'jobs');
