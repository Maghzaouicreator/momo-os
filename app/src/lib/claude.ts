// Opening Claude from the app. On iPhone, links tapped inside a Home Screen web
// app open in Safari (signed out), not the Claude app, so we use the app's
// claude:// scheme. claude.ai/project/<id> maps to claude://project/<id> the way
// the documented claude.ai/code/… links map to claude://code/…. If the app
// doesn't open, fall back to the web link.

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export const CLAUDE_PROJECTS = "https://claude.ai/projects";

export function claudeAppLink(webUrl: string): string {
  try {
    const u = new URL(webUrl);
    if (u.hostname !== "claude.ai") return webUrl;
    return `claude:/${u.pathname}${u.search}`;
  } catch {
    return "claude://";
  }
}

export function openClaude(webUrl: string | null | undefined) {
  const url = webUrl || CLAUDE_PROJECTS;
  openApp(claudeAppLink(url), url);
}

/** Opens another app by its URL scheme (iPhone), falling back to the web link. */
export function openApp(appUrl: string, webUrl: string) {
  if (!isIOS()) {
    window.open(webUrl, "_blank", "noopener");
    return;
  }
  // If the other app takes over, this page is hidden and the fallback is cancelled.
  const fallback = window.setTimeout(() => {
    if (document.visibilityState === "visible") window.location.href = webUrl;
  }, 1500);
  document.addEventListener("visibilitychange", () => window.clearTimeout(fallback), { once: true });
  window.location.href = appUrl;
}

/** Opens a web page in Safari itself (iPhone), where they are signed in. A plain link from a
 *  Home Screen web app opens in an in-app view that doesn't share Safari's sign-ins, so we
 *  use the x-safari-https:// scheme (iOS 17+). If Safari doesn't take over, a normal link. */
export function openInSafari(webUrl: string) {
  if (!isIOS() || !webUrl.startsWith("https://")) {
    window.open(webUrl, "_blank", "noopener");
    return;
  }
  openApp(`x-safari-${webUrl}`, webUrl);
}

/** LinkedIn: the person's profile if we have it, else messaging, always in Safari,
 *  where they are signed in (some people don't use the LinkedIn app). */
export function openLinkedIn(profileUrl: string | null) {
  const match = profileUrl?.match(/linkedin\.com\/in\/([^/?#]+)/);
  openInSafari(match ? `https://www.linkedin.com/in/${match[1]}/` : "https://www.linkedin.com/messaging/");
}
