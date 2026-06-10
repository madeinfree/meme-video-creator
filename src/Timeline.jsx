import { useEffect, useRef, useState } from 'react'

const THUMB_COUNT = 12
const THUMB_HEIGHT = 56
const MIN_GAP = 0.1

export default function Timeline({
  videoUrl,
  duration,
  trimStart,
  trimEnd,
  currentTime,
  onChange,
  onSeek,
}) {
  const trackRef = useRef(null)
  const [thumbs, setThumbs] = useState([])

  // 拖曳 handler 是掛在 window 上的閉包，用 ref 讀最新的 trim 值
  const trimRef = useRef({ trimStart, trimEnd })
  trimRef.current = { trimStart, trimEnd }

  useEffect(() => {
    if (!videoUrl || !duration) return
    let cancelled = false

    const video = document.createElement('video')
    video.src = videoUrl
    video.muted = true
    video.preload = 'auto'
    const canvas = document.createElement('canvas')

    async function capture() {
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve
        video.onerror = reject
      })
      const aspect = video.videoWidth / video.videoHeight || 16 / 9
      canvas.height = THUMB_HEIGHT
      canvas.width = Math.max(1, Math.round(THUMB_HEIGHT * aspect))
      const ctx = canvas.getContext('2d')

      const result = []
      for (let i = 0; i < THUMB_COUNT; i++) {
        if (cancelled) return
        await new Promise((resolve) => {
          video.onseeked = resolve
          video.currentTime = ((i + 0.5) / THUMB_COUNT) * duration
        })
        if (cancelled) return
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        result.push(canvas.toDataURL('image/jpeg', 0.6))
        setThumbs([...result])
      }
    }

    setThumbs([])
    capture().catch(() => {})
    return () => {
      cancelled = true
      video.removeAttribute('src')
    }
  }, [videoUrl, duration])

  function timeFromPointer(e) {
    const rect = trackRef.current.getBoundingClientRect()
    const x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width)
    return (x / rect.width) * duration
  }

  function beginDrag(handle) {
    return (e) => {
      e.preventDefault()
      e.stopPropagation()
      const move = (ev) => {
        const t = timeFromPointer(ev)
        const { trimStart: s, trimEnd: en } = trimRef.current
        if (handle === 'start') {
          const v = Math.max(0, Math.min(t, en - MIN_GAP))
          onChange(v, en)
          onSeek(v)
        } else {
          const v = Math.min(duration, Math.max(t, s + MIN_GAP))
          onChange(s, v)
          onSeek(v)
        }
      }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    }
  }

  function handleTrackDown(e) {
    onSeek(timeFromPointer(e))
  }

  const pct = (t) => `${(t / duration) * 100}%`

  return (
    <div className="timeline-wrap">
      <div className="timeline" ref={trackRef} onPointerDown={handleTrackDown}>
        <div className="thumbs">
          {thumbs.map((src, i) => (
            <img key={i} src={src} alt="" draggable={false} />
          ))}
        </div>
        {thumbs.length < THUMB_COUNT && (
          <div className="thumbs-loading">產生縮圖中…</div>
        )}
        <div className="shade" style={{ left: 0, width: pct(trimStart) }} />
        <div
          className="shade"
          style={{ left: pct(trimEnd), width: pct(duration - trimEnd) }}
        />
        <div className="selection" style={{ left: pct(trimStart), width: pct(trimEnd - trimStart) }} />
        <div className="playhead" style={{ left: pct(Math.min(currentTime, duration)) }} />
        <div
          className="handle start"
          style={{ left: pct(trimStart) }}
          onPointerDown={beginDrag('start')}
        />
        <div
          className="handle end"
          style={{ left: pct(trimEnd) }}
          onPointerDown={beginDrag('end')}
        />
      </div>
    </div>
  )
}
