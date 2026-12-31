type Leave = (href: string) => void;
let holder: Leave | null = null;

/** One open editor with unsaved work asks before the portal moves elsewhere. */
export function holdNavigation(leave: Leave) {
  holder = leave;
  return () => {
    if (holder === leave) holder = null;
  };
}

/**
 * For `router.push` outside a link, such as opening a notification. True means
 * the editor is asking and continues to `href` itself if the person agrees.
 * Never use it for sign-out or an access redirect.
 */
export function navigationHeld(href: string) {
  if (!holder) return false;
  holder(href);
  return true;
}
