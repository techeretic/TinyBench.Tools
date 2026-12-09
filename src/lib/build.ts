// Which build this is. The macOS app (PUBLIC_TB_APP=1, TinyBench.macOS repo) and the self-hosted Docker image
// (PUBLIC_TB_SELFHOST=1, TOOL-153) leave out the visit counter; only tinybench.tools has it.
export const APP = import.meta.env.PUBLIC_TB_APP === '1';
export const SELF_HOSTED = import.meta.env.PUBLIC_TB_SELFHOST === '1';
export const ANALYTICS = import.meta.env.PROD && !APP && !SELF_HOSTED;
