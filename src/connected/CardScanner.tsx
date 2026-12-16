import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Camera, ImagePlus, ScanLine } from 'lucide-react'
import type { IScannerControls } from '@zxing/browser'

export function CardScanner({
  locked,
  onRead,
}: {
  locked: boolean
  onRead: (code: string) => void
}) {
  const [camera, setCamera] = useState(false)
  const [readingImage, setReadingImage] = useState(false)
  const [error, setError] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const imageRead = useRef<AbortController | null>(null)

  useEffect(() => () => imageRead.current?.abort(), [])

  useEffect(() => {
    const preview = video.current
    if (!camera || !preview) return
    let stopped = false
    let stream: MediaStream | undefined
    let controls: IScannerControls | undefined

    function stop() {
      stopped = true
      controls?.stop()
      stream?.getTracks().forEach((track) => track.stop())
    }

    async function start(preview: HTMLVideoElement) {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(
          'Abra a cantina em um endereço HTTPS para usar a câmera, ou leia uma foto do QR code.',
        )
        setCamera(false)
        return
      }
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser')
        if (stopped) return
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        })
        if (stopped) {
          stop()
          return
        }
        controls = await new BrowserQRCodeReader().decodeFromStream(stream, preview, (result) => {
          if (stopped || !result) return
          stop()
          setCamera(false)
          onRead(result.getText())
        })
        if (stopped) controls.stop()
      } catch (reason) {
        if (stopped) return
        stop()
        setCamera(false)
        setError(
          reason instanceof DOMException && reason.name === 'NotAllowedError'
            ? 'Permita o acesso à câmera nas configurações do navegador ou leia uma foto do QR code.'
            : 'Não foi possível abrir a câmera. Tente novamente ou leia uma foto do QR code.',
        )
      }
    }

    void start(preview)
    return stop
  }, [camera, onRead])

  async function readImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || locked || imageRead.current) return

    const reader = new AbortController()
    imageRead.current = reader
    setCamera(false)
    setReadingImage(true)
    setError('')
    const url = URL.createObjectURL(file)
    try {
      const { BrowserQRCodeReader } = await import('@zxing/browser')
      const result = await new BrowserQRCodeReader().decodeFromImageUrl(url)
      if (!reader.signal.aborted) onRead(result.getText())
    } catch {
      if (!reader.signal.aborted)
        setError('Não encontrei o QR code na foto. Enquadre toda a carteirinha e tente de novo.')
    } finally {
      URL.revokeObjectURL(url)
      imageRead.current = null
      if (!reader.signal.aborted) setReadingImage(false)
    }
  }

  return (
    <section className="connected-purchase connected-card-scan" aria-labelledby="card-scan-title">
      <span className="connected-card-icon">
        <ScanLine size={26} aria-hidden="true" />
      </span>
      <h2 id="card-scan-title">Ler carteirinha</h2>
      <p className="muted">Aponte a câmera para o QR code do aluno.</p>
      {camera && (
        <video
          ref={video}
          className="connected-card-preview"
          muted
          playsInline
          aria-label="Prévia da câmera"
        />
      )}
      <div className="connected-card-controls">
        <button
          className="button primary"
          disabled={locked || readingImage}
          onClick={() => {
            setError('')
            setCamera(!camera)
          }}
        >
          <Camera size={18} aria-hidden="true" /> {camera ? 'Fechar câmera' : 'Abrir câmera'}
        </button>
        <button
          className="button secondary"
          disabled={locked || readingImage}
          onClick={() => {
            setCamera(false)
            fileInput.current?.click()
          }}
        >
          <ImagePlus size={18} aria-hidden="true" /> Ler QR pela foto
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          onChange={(event) => void readImage(event)}
          hidden
        />
      </div>
      {(locked || readingImage) && (
        <p role="status">{locked ? 'Conferindo carteirinha…' : 'Lendo a foto…'}</p>
      )}
      {error && (
        <p className="connected-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
