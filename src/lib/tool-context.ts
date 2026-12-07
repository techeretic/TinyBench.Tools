import { createContext, useContext, useEffect } from 'react';
import { hasHandOff } from './handoff';

/** The slug of the tool being rendered, set by <Tool>. Lets shared parts (Dropzone) find hand-offs. */
export const ToolSlug = createContext<string | null>(null);
export const useToolSlug = () => useContext(ToolSlug);

/** Calls `onPending` once if files were handed to this tool (lib/handoff), e.g. to switch to file mode. */
export function useHandOffPending(onPending: () => void) {
  const slug = useToolSlug();
  useEffect(() => {
    if (!slug) return;
    let live = true;
    hasHandOff(slug).then((p) => p && live && onPending());
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
}
