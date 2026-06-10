import { useRef, useState } from 'react'
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile, toBlobURL } from '@ffmpeg/util'
import Timeline from './Timeline.jsx'
import './App.css'

const FFMPEG_CORE_URL = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm'

const AUDIO_MODES = {
  keep: '保留原音',
  replace: '用音樂取代原音',
  mix: '原音 + 音樂混音',
}

function formatTime(sec) {
  const m = Math.floor(sec / 60)
  const s = (sec % 60).toFixed(1).padStart(4, '0')
  return `${m}:${s}`
}

export default function App() {
  const ffmpegRef = useRef(new FFmpeg())
  const videoRef = useRef(null)

  const [videoFile, setVideoFile] = useState(null)
  const [videoUrl, setVideoUrl] = useState(null)
  const [duration, setDuration] = useState(0)
  const [trimStart, setTrimStart] = useState(0)
  const [trimEnd, setTrimEnd] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)

  const [musicFile, setMusicFile] = useState(null)
  const [audioMode, setAudioMode] = useState('keep')
  const [musicVolume, setMusicVolume] = useState(0.5)

  const [status, setStatus] = useState('')
  const [progress, setProgress] = useState(null)
  const [outputUrl, setOutputUrl] = useState(null)
  const [busy, setBusy] = useState(false)

  function handleVideoSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    if (outputUrl) URL.revokeObjectURL(outputUrl)
    setVideoFile(file)
    setVideoUrl(URL.createObjectURL(file))
    setOutputUrl(null)
    setStatus('')
  }

  function handleMetadata(e) {
    const d = e.target.duration
    setDuration(d)
    setTrimStart(0)
    setTrimEnd(d)
    setCurrentTime(0)
  }

  function seekTo(t) {
    if (videoRef.current) videoRef.current.currentTime = t
    setCurrentTime(t)
  }

  async function loadFFmpeg() {
    const ffmpeg = ffmpegRef.current
    if (ffmpeg.loaded) return ffmpeg
    setStatus('載入 FFmpeg（首次約 30MB，之後有快取）…')
    await ffmpeg.load({
      coreURL: await toBlobURL(`${FFMPEG_CORE_URL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${FFMPEG_CORE_URL}/ffmpeg-core.wasm`, 'application/wasm'),
    })
    ffmpeg.on('progress', ({ progress: p }) => {
      setProgress(Math.min(100, Math.round(p * 100)))
    })
    return ffmpeg
  }

  async function handleExport() {
    if (!videoFile) return
    setBusy(true)
    setOutputUrl(null)
    setProgress(null)
    try {
      const ffmpeg = await loadFFmpeg()

      const ext = videoFile.name.split('.').pop() || 'mp4'
      const inputName = `input.${ext}`
      setStatus('寫入檔案…')
      await ffmpeg.writeFile(inputName, await fetchFile(videoFile))

      const useMusic = musicFile && audioMode !== 'keep'
      let musicName = null
      if (useMusic) {
        const mext = musicFile.name.split('.').pop() || 'mp3'
        musicName = `music.${mext}`
        await ffmpeg.writeFile(musicName, await fetchFile(musicFile))
      }

      const trim = ['-ss', String(trimStart), '-to', String(trimEnd)]
      let args
      if (!useMusic) {
        args = [...trim, '-i', inputName, '-c', 'copy', 'output.mp4']
      } else if (audioMode === 'replace') {
        args = [
          ...trim, '-i', inputName, '-i', musicName,
          '-map', '0:v', '-map', '1:a',
          '-filter:a', `volume=${musicVolume}`,
          '-c:v', 'copy', '-c:a', 'aac', '-shortest',
          'output.mp4',
        ]
      } else {
        args = [
          ...trim, '-i', inputName, '-i', musicName,
          '-filter_complex',
          `[1:a]volume=${musicVolume}[m];[0:a][m]amix=inputs=2:duration=first[a]`,
          '-map', '0:v', '-map', '[a]',
          '-c:v', 'copy', '-c:a', 'aac',
          'output.mp4',
        ]
      }

      setStatus('處理中…')
      await ffmpeg.exec(args)

      const data = await ffmpeg.readFile('output.mp4')
      const blob = new Blob([data.buffer], { type: 'video/mp4' })
      setOutputUrl(URL.createObjectURL(blob))
      setStatus('完成！')
    } catch (err) {
      console.error(err)
      setStatus(`失敗：${err.message ?? err}`)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <div className="app">
      <h1>🎬 Meme Video Creator</h1>

      <section className="card">
        <h2>1. 上傳影片</h2>
        <input type="file" accept="video/*" onChange={handleVideoSelect} />
        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            onLoadedMetadata={handleMetadata}
            onTimeUpdate={(e) => setCurrentTime(e.target.currentTime)}
          />
        )}
      </section>

      {duration > 0 && (
        <>
          <section className="card">
            <h2>2. 剪輯</h2>
            <Timeline
              videoUrl={videoUrl}
              duration={duration}
              trimStart={trimStart}
              trimEnd={trimEnd}
              currentTime={currentTime}
              onChange={(s, e) => {
                setTrimStart(s)
                setTrimEnd(e)
              }}
              onSeek={seekTo}
            />
            <p className="hint">
              拖曳兩側把手調整範圍，點擊時間軸可跳到該位置。
              輸出片段：{formatTime(trimStart)} → {formatTime(trimEnd)}
              （{(trimEnd - trimStart).toFixed(1)} 秒）
            </p>
          </section>

          <section className="card">
            <h2>3. 音樂</h2>
            <input
              type="file" accept="audio/*"
              onChange={(e) => setMusicFile(e.target.files?.[0] ?? null)}
            />
            <div className="modes">
              {Object.entries(AUDIO_MODES).map(([key, label]) => (
                <label key={key}>
                  <input
                    type="radio" name="audioMode" value={key}
                    checked={audioMode === key}
                    disabled={key !== 'keep' && !musicFile}
                    onChange={() => setAudioMode(key)}
                  />
                  {label}
                </label>
              ))}
            </div>
            {audioMode !== 'keep' && musicFile && (
              <label>
                音樂音量 {Math.round(musicVolume * 100)}%
                <input
                  type="range" min="0" max="1" step="0.05"
                  value={musicVolume}
                  onChange={(e) => setMusicVolume(Number(e.target.value))}
                />
              </label>
            )}
          </section>

          <section className="card">
            <h2>4. 匯出</h2>
            <button onClick={handleExport} disabled={busy}>
              {busy ? '處理中…' : '匯出 MP4'}
            </button>
            {status && (
              <p className="status">
                {status}{progress != null && ` ${progress}%`}
              </p>
            )}
            {outputUrl && (
              <div className="result">
                <video src={outputUrl} controls />
                <a href={outputUrl} download="meme.mp4">
                  <button>下載 meme.mp4</button>
                </a>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
