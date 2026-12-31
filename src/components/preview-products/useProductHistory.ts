import { useCallback, useEffect, useRef, useState } from "react";

// History holds opaque navigation keys only. Product data and the navigation
// stack belong to this mount and are forgotten when account or shop changes.
//
// `index` must match the browser's position, because finish() counts back from
// it. Entries a finished flow leaves ahead, or an earlier mount leaves on either
// side, carry another key and are taken over as the root when reached.
export function useProductHistory<T>(root: T, picker?: T) {
  const [page, setPage] = useState(root);
  const stack = useRef([root]);
  const index = useRef(0);
  const session = useRef("");
  /** Refuses a Back or Forward. `delta` is how far it went, for `jump`. */
  const guard = useRef<((target: T, delta: number) => boolean) | null>(null);
  const locked = useRef<(() => void) | null>(null);
  const reset = useRef<{ next?: T } | null>(null);
  const mark = useCallback((method: "replaceState" | "pushState", depth: number) => {
    history[method]({ productFlow: session.current, depth }, "", location.href);
  }, []);
  const push = useCallback(
    (next: T, replace = false) => {
      if (!session.current) return;
      const depth = index.current + (replace ? 0 : 1);
      stack.current.splice(depth, Infinity, next);
      index.current = depth;
      mark(replace ? "replaceState" : "pushState", depth);
      setPage(next);
    },
    [mark],
  );
  useEffect(() => {
    // A round trip to Paper and prices or service setup may remount Products.
    // Restore only the picker. Products rebuilds its pick from fresh options.
    const saved = history.state;
    const returning = picker && saved?.returnToPicker && saved.depth === 1;
    const key = returning ? saved.productFlow : crypto.randomUUID();
    session.current = key;
    const path = location.pathname;
    let settling: ReturnType<typeof setTimeout> | undefined;
    if (returning && picker) {
      stack.current[1] = picker;
      index.current = 1;
      setPage(picker);
    } else mark("replaceState", 0);
    function pop(event: PopStateEvent) {
      if (!event.state?.productFlow || location.pathname !== path) return;
      const known =
        event.state.productFlow === session.current &&
        stack.current[event.state.depth] !== undefined;
      const depth: number = known ? event.state.depth : 0;
      const next = stack.current[depth];
      clearTimeout(settling);
      if (reset.current) {
        index.current = depth;
        if (depth) {
          // Another Back or Forward got in first. Wait for the last one to land,
          // so one step back is never counted twice.
          settling = setTimeout(() => history.go(-index.current), 50);
          return;
        }
        const target = reset.current.next;
        reset.current = null;
        stack.current.length = 1;
        // The entries still ahead belong to finished work. Stop recognising them.
        session.current = crypto.randomUUID();
        mark("replaceState", 0);
        return target ? push(target) : setPage(next);
      }
      if (known && depth === index.current) return;
      if (
        (known || index.current) &&
        (locked.current || (guard.current && !guard.current(next, depth - index.current)))
      ) {
        locked.current?.();
        if (known) history.go(index.current - depth);
        // The distance back is unknown here, so lay the open steps again.
        else
          for (let step = 0; step <= index.current; step++)
            mark(step ? "pushState" : "replaceState", step);
        return;
      }
      if (!known) {
        stack.current.length = 1;
        mark("replaceState", 0);
      }
      index.current = depth;
      setPage(next);
    }
    window.addEventListener("popstate", pop);
    return () => {
      session.current = "";
      clearTimeout(settling);
      window.removeEventListener("popstate", pop);
    };
  }, [push, mark, picker]);
  function back() {
    if (session.current && index.current) history.back();
  }
  /** Repeats a Back or Forward the guard refused, in one go. */
  function jump(delta: number) {
    if (session.current && stack.current[index.current + delta] !== undefined)
      history.go(delta);
  }
  const finish = useCallback(
    (next?: T) => {
      // Drop completed steps before showing a receipt or starting another draft.
      if (!session.current) return;
      if (reset.current) {
        // Already on the way back. A second step count would leave the page.
        reset.current = { next };
        return;
      }
      if (!index.current) {
        if (next) push(next);
        return;
      }
      reset.current = { next };
      history.go(-index.current);
    },
    [push],
  );
  return { page, push, back, jump, finish, guard, locked };
}
