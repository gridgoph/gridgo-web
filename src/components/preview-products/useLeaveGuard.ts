import { useEffect } from "react";
import { holdNavigation } from "@/lib/leave-guard";

// In-page Back is guarded by useProductHistory. This covers the ways out of
// the page: links (sidebar, service setup), notifications and header search
// (holdNavigation), and closing or reloading the tab.
export function useLeaveGuard(active: boolean, leave: (href: string) => void) {
  useEffect(() => {
    if (!active) return;
    function unloading(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function follow(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (
        !link ||
        link.hasAttribute("download") ||
        (link.target && link.target !== "_self") ||
        link.origin !== location.origin ||
        (link.pathname === location.pathname && link.search === location.search)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      leave(link.pathname + link.search + link.hash);
    }
    const release = holdNavigation(leave);
    window.addEventListener("beforeunload", unloading);
    // Capture before the router's own link handler starts the navigation.
    document.addEventListener("click", follow, true);
    return () => {
      release();
      window.removeEventListener("beforeunload", unloading);
      document.removeEventListener("click", follow, true);
    };
  }, [active, leave]);
}
