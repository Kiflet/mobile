import { useCallback, useEffect, useRef } from "react";

/**
 * Whether the screen is still open. What it waited for may come after the
 * driver has gone back, and must then change nothing, nor go back once more.
 */
export function useIsOpen(): () => boolean {
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  return useCallback(() => open.current, []);
}
