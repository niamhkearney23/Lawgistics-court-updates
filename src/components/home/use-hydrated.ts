"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False in server-rendered HTML and until React has taken the page over, true afterwards. Interactive pieces use it
 * to switch from their complete, no-script presentation to their interactive one.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
