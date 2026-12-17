// The one environment check this client makes, and it is a refusal rather than
// a branch: the player keeps the playing episode's audio in Cache Storage
// (lib/audio-cache.ts), which only exists in a secure context. The check runs
// once, before React mounts, so nothing downstream tests `isSecureContext`
// again or carries a streaming-only path for its absence.
//
// The server speaks plain HTTP, so a secure context comes from where the page
// is reached:
//
//   http://localhost:8000, http://127.0.0.1:8000, http://[::1]:8000   loopback
//   http://<label>.localhost:8000                                     RFC 6761
//   https://player.example                              TLS-terminating proxy
//
// A LAN address over plain http is the case this refuses.

/**
 * Put the refusal on screen in place of the app, with the origin underneath.
 * Plain DOM, no React: nothing else has started, and a message that needed the
 * app to render could fail the same way.
 */
function renderRefusal(root: HTMLElement): void {
  const panel = document.createElement('main')
  panel.className =
    'fixed inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center'
  const heading = document.createElement('h1')
  heading.className = 'text-xl font-semibold'
  heading.textContent = 's3player needs a secure connection'
  const why = document.createElement('p')
  why.className = 'max-w-md text-muted-foreground'
  why.textContent =
    'The player keeps a local copy of the playing episode, which browsers only allow in a secure context.'
  const ways = document.createElement('p')
  ways.className = 'max-w-md text-muted-foreground'
  ways.textContent =
    'Reach it over HTTPS, over an SSH tunnel to localhost, or at http://localhost.'
  const origin = document.createElement('p')
  origin.className = 'mt-3 font-mono text-sm text-muted-foreground'
  origin.textContent = window.location.origin
  panel.append(heading, why, ways, origin)
  root.replaceChildren(panel)
}

/** Whether the client may start, having said why on screen if it may not. */
export function startupPermitted(root: HTMLElement): boolean {
  if (window.isSecureContext) return true
  renderRefusal(root)
  return false
}
