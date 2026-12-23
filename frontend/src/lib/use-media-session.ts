import { type RefObject, useEffect, useEffectEvent } from 'react'

// Skips used when the OS does not say how far its button moves.
const SEEK_BACKWARD_S = 15
const SEEK_FORWARD_S = 30

// Headsets and car controls often only have next/previous, so those skip within
// the episode too, as podcast apps do.
const ACTIONS: MediaSessionAction[] = [
  'play',
  'pause',
  'seekbackward',
  'seekforward',
  'seekto',
  'previoustrack',
  'nexttrack',
]

// Bitmaps, because lock screens do not render SVG artwork.
const ARTWORK: MediaImage[] = [256, 512].map((size) => ({
  src: `/artwork/${size}.png`,
  sizes: `${size}x${size}`,
  type: 'image/png',
}))

// The OS advances its own clock while playing, so it only needs the position
// when playback starts, stops, recovers from a stall, or jumps.
const POSITION_EVENTS = ['play', 'playing', 'pause', 'seeking', 'seeked']

interface MediaSessionOptions {
  audioRef: RefObject<HTMLAudioElement | null>
  /** Whether this page may control playback. While false, nothing is shown. */
  enabled: boolean
  title: string
  artist: string
  album: string
  isPlaying: boolean
  /** Seconds; anything not finite and positive hides the scrubber. */
  duration: number
  getPosition: () => number
  onPlay: () => void
  onPause: () => void
  onSeekBy: (seconds: number) => void
  onSeekTo: (seconds: number) => void
}

/**
 * Publishes the player to the OS media controls: lock screen, notification
 * shade, headsets, watches and cars.
 */
export function useMediaSession({
  audioRef,
  enabled,
  title,
  artist,
  album,
  isPlaying,
  duration,
  getPosition,
  onPlay,
  onPause,
  onSeekBy,
  onSeekTo,
}: MediaSessionOptions): void {
  const active = enabled && 'mediaSession' in navigator

  const handleAction = useEffectEvent((details: MediaSessionActionDetails) => {
    switch (details.action) {
      case 'play':
        onPlay()
        break
      case 'pause':
        onPause()
        break
      case 'seekbackward':
      case 'previoustrack':
        onSeekBy(-(details.seekOffset || SEEK_BACKWARD_S))
        break
      case 'seekforward':
      case 'nexttrack':
        onSeekBy(details.seekOffset || SEEK_FORWARD_S)
        break
      case 'seekto':
        if (details.seekTime != null) onSeekTo(details.seekTime)
        break
    }
  })

  // Registered once per activation, so the controls do not flicker as the
  // player re-renders.
  useEffect(() => {
    if (!active) return
    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler)
      } catch {
        // The browser does not know this action; it throws rather than ignore.
      }
    }
    for (const action of ACTIONS) {
      setHandler(action, (details) => handleAction(details))
    }
    return () => {
      for (const action of ACTIONS) setHandler(action, null)
    }
  }, [active])

  // With no play handler the browser starts the audio itself on a media key.
  useEffect(() => {
    if (enabled || !('mediaSession' in navigator)) return
    navigator.mediaSession.setActionHandler('play', () => {})
    return () => navigator.mediaSession.setActionHandler('play', null)
  }, [enabled])

  useEffect(() => {
    if (!active) return
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album,
      artwork: ARTWORK,
    })
    return () => {
      navigator.mediaSession.metadata = null
    }
  }, [active, title, artist, album])

  useEffect(() => {
    if (!active) return
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused'
  }, [active, isPlaying])

  useEffect(() => {
    if (!active) return
    return () => {
      navigator.mediaSession.playbackState = 'none'
    }
  }, [active])

  const readPosition = useEffectEvent(getPosition)
  useEffect(() => {
    const audio = audioRef.current
    if (!active || !audio || !Number.isFinite(duration) || duration <= 0) return
    const sync = () => {
      navigator.mediaSession.setPositionState({
        duration,
        // A position outside the duration throws.
        position: Math.max(0, Math.min(duration, readPosition())),
      })
    }
    sync()
    for (const event of POSITION_EVENTS) audio.addEventListener(event, sync)
    return () => {
      for (const event of POSITION_EVENTS) {
        audio.removeEventListener(event, sync)
      }
      navigator.mediaSession.setPositionState()
    }
  }, [active, audioRef, duration])
}
