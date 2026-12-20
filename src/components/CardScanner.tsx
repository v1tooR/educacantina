import { Button } from '@/components/ui/button'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Camera, ImagePlus, ScanLine } from 'lucide-react'
import type { IScannerControls } from '@zxing/browser'
import './card-scanner.css'

export function CardScanner({
  locked,
  onRead,
  sampleCard,
}: {
  locked: boolean
  onRead: (code: string) => void
  sampleCard?: string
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

  async function readImage(source: File | string) {
    if (locked || imageRead.current) return

    const reader = new AbortController()
    imageRead.current = reader
    setCamera(false)
    setReadingImage(true)
    setError('')
    const url = typeof source === 'string' ? source : URL.createObjectURL(source)
    try {
      const { BrowserQRCodeReader } = await import('@zxing/browser')
      const result = await new BrowserQRCodeReader().decodeFromImageUrl(url)
      if (!reader.signal.aborted) onRead(result.getText())
    } catch {
      if (!reader.signal.aborted)
        setError('Não encontrei o QR code na foto. Enquadre toda a carteirinha e tente de novo.')
    } finally {
      if (typeof source !== 'string') URL.revokeObjectURL(url)
      imageRead.current = null
      if (!reader.signal.aborted) setReadingImage(false)
    }
  }

  function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) void readImage(file)
  }

  return (
    <section className="card-scanner" aria-labelledby="card-scan-title">
      <span className="card-scanner-icon">
        <ScanLine size={26} aria-hidden="true" />
      </span>
      <h2 id="card-scan-title">Ler carteirinha</h2>
      <p className="muted">Aponte a câmera para o QR code do aluno.</p>
      {camera && (
        <video
          ref={video}
          className="card-scanner-preview"
          muted
          playsInline
          aria-label="Prévia da câmera"
        />
      )}
      <div className="card-scanner-controls">
        <Button
          variant="default"
          className="button"
          disabled={locked || readingImage}
          onClick={() => {
            setError('')
            setCamera(!camera)
          }}
        >
          <Camera size={18} aria-hidden="true" /> {camera ? 'Fechar câmera' : 'Abrir câmera'}
        </Button>
        <Button
          variant="outline"
          className="button"
          disabled={locked || readingImage}
          onClick={() => {
            setCamera(false)
            fileInput.current?.click()
          }}
        >
          <ImagePlus size={18} aria-hidden="true" /> Ler QR pela foto
        </Button>
        <input ref={fileInput} type="file" accept="image/*" onChange={selectImage} hidden />
        {sampleCard && (
          <Button
            variant="outline"
            className="button"
            disabled={locked || readingImage}
            onClick={() => void readImage(sampleCard)}
          >
            Usar carteirinha de teste
          </Button>
        )}
      </div>
      {sampleCard && (
        <Button asChild variant="link" size="sm" className="card-scanner-download">
          <a href={sampleCard} download="carteirinha-de-teste.png">
            Baixar QR de teste
          </a>
        </Button>
      )}
      {(locked || readingImage) && (
        <p role="status">{locked ? 'Conferindo carteirinha…' : 'Lendo a foto…'}</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
