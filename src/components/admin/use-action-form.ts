"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import type { ActionState } from "@/app/admin/actions";

export const NO_STATE: ActionState = {};

type Action = (previous: ActionState, form: FormData) => Promise<ActionState>;

/**
 * One pipeline form: the action's last result, whether it is running, and two small courtesies.
 *
 *  - If the server rejects a field, focus moves to the first field marked invalid, so the person lands on
 *    the problem and a screen reader reads its message.
 *  - A second click while the first submission is still on its way is ignored, so a slow connection cannot
 *    record the same note or the same payment twice.
 *
 * The server action itself is passed straight to useActionState, which is what keeps the form working with
 * JavaScript switched off.
 */
export function useActionForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, NO_STATE);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok === false && state.errors) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [state]);

  const guard = (event: FormEvent<HTMLFormElement>) => {
    if (pending) event.preventDefault();
  };

  return { state, formAction, pending, formRef, guard };
}

const hasResult = (state: ActionState): boolean => state.ok !== undefined || state.message !== undefined;

/**
 * Of several action results shown in one place, the one that arrived most recently.
 * Used where two or three small forms (create, save, discard) share a single message line.
 */
export function useLatestState(states: readonly ActionState[]): ActionState {
  const [memo, setMemo] = useState<{ states: readonly ActionState[]; latest: ActionState }>(() => ({
    states,
    latest: states.find(hasResult) ?? NO_STATE,
  }));
  const changed = states.find((state, index) => state !== memo.states[index]);
  if (changed) {
    setMemo({ states, latest: changed });
    return changed;
  }
  return memo.latest;
}

const subscribeToNothing = () => () => undefined;

/** False on the server and during hydration, true once the page is running in a browser with JavaScript. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}
