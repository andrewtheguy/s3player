// Single-episode audio cache, the web counterpart of the Apple app's
// AudioDownloader: the episode being played is downloaded whole into Cache
// Storage, every other episode's file is dropped, and the copy survives
// reloads and browser restarts. Cache Storage only exists in a secure context,
// which preflight.ts requires before the app starts.

const CACHE_NAME = 's3player-audio'

export function audioStreamUrl(episodeId: number): string {
  return `/api/shows/episodes/${episodeId}/audio`
}

function cacheKey(episodeId: number): string {
  return `/audio-cache/${episodeId}`
}

/** The cached file for an episode, or null when it has none. */
export async function getCachedAudio(episodeId: number): Promise<Blob | null> {
  const cache = await caches.open(CACHE_NAME)
  const response = await cache.match(cacheKey(episodeId))
  if (!response) return null
  const blob = await response.blob()
  if (blob.size > 0) return blob
  await cache.delete(cacheKey(episodeId))
  return null
}

/** Drop an episode's cached file, e.g. one the browser cannot decode. */
export async function deleteCachedAudio(episodeId: number): Promise<void> {
  const cache = await caches.open(CACHE_NAME)
  await cache.delete(cacheKey(episodeId))
}

/**
 * Make this episode the only one cached, putting back the file this tab is
 * playing if another tab has since replaced it.
 */
export async function keepOnlyCachedAudio(
  episodeId: number,
  blob: Blob,
): Promise<void> {
  await purgeAudioCacheExcept(episodeId)
  const cache = await caches.open(CACHE_NAME)
  if (await cache.match(cacheKey(episodeId))) return
  await cache.put(
    cacheKey(episodeId),
    new Response(blob, { headers: { 'Content-Type': blob.type } }),
  )
}

/** Drop every cached file except this episode's. */
export async function purgeAudioCacheExcept(episodeId: number): Promise<void> {
  const cache = await caches.open(CACHE_NAME)
  const keep = cacheKey(episodeId)
  const requests = await cache.keys()
  await Promise.all(
    requests
      .filter((request) => new URL(request.url).pathname !== keep)
      .map((request) => cache.delete(request)),
  )
}

/**
 * Download an episode's whole file into the cache and return it. The entry is
 * written only once the body has been read to the end, so an aborted or broken
 * download leaves nothing behind.
 */
export async function downloadAudio(
  episodeId: number,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
): Promise<Blob> {
  const response = await fetch(audioStreamUrl(episodeId), { signal })
  if (response.status !== 200 || !response.body) {
    throw new Error(`audio download failed: HTTP ${response.status}`)
  }
  const total = Number(response.headers.get('Content-Length')) || 0
  const [toCache, toCount] = response.body.tee()
  const cache = await caches.open(CACHE_NAME)
  const stored = cache.put(
    cacheKey(episodeId),
    new Response(toCache, {
      headers: {
        'Content-Type': response.headers.get('Content-Type') ?? 'audio/mpeg',
      },
    }),
  )
  // Awaited below; this only keeps an abort mid-read from surfacing as an
  // unhandled rejection.
  stored.catch(() => {})

  const reader = toCount.getReader()
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    loaded += value.byteLength
    if (total > 0) onProgress(Math.min(loaded / total, 1))
  }
  await stored
  if (total > 0 && loaded !== total) {
    await cache.delete(cacheKey(episodeId))
    throw new Error(`audio download truncated: ${loaded} of ${total} bytes`)
  }

  const blob = await getCachedAudio(episodeId)
  if (!blob) throw new Error('audio download produced an empty file')
  return blob
}
