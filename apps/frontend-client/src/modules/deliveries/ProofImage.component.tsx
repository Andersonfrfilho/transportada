/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef } from 'react'

type ProofImageProps = Readonly<{
  image: Blob
  label: string
  mode: 'contain' | 'cover'
}>

const THUMBNAIL_SIZE_PX = 96
const FULL_MAX_WIDTH_PX = 1600

/**
 * O comprovante é servido por rota autenticada: a tela busca os bytes e **desenha num canvas**, como a
 * foto do perfil. Uma imagem em URL `blob:` exigiria `blob:` no `img-src`, e a CSP do portal fica como
 * está (ADR-0050 §5). `cover` recorta a miniatura quadrada; `contain` mostra a imagem inteira.
 */
export function ProofImage({ image, label, mode }: ProofImageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    let cancelled = false

    void createImageBitmap(image)
      .then((bitmap) => {
        const context = canvas.getContext('2d')
        if (cancelled || context === null) {
          bitmap.close()
          return
        }
        if (mode === 'cover') {
          const side = Math.min(bitmap.width, bitmap.height)
          canvas.width = THUMBNAIL_SIZE_PX
          canvas.height = THUMBNAIL_SIZE_PX
          context.drawImage(
            bitmap,
            (bitmap.width - side) / 2,
            (bitmap.height - side) / 2,
            side,
            side,
            0,
            0,
            THUMBNAIL_SIZE_PX,
            THUMBNAIL_SIZE_PX,
          )
        } else {
          const scale = Math.min(1, FULL_MAX_WIDTH_PX / bitmap.width)
          canvas.width = Math.round(bitmap.width * scale)
          canvas.height = Math.round(bitmap.height * scale)
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        }
        bitmap.close()
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [image, mode])

  return (
    <canvas
      aria-label={label}
      className={mode === 'cover' ? 'proof-image proof-image--thumbnail' : 'proof-image'}
      height={mode === 'cover' ? THUMBNAIL_SIZE_PX : undefined}
      ref={canvasRef}
      role="img"
      width={mode === 'cover' ? THUMBNAIL_SIZE_PX : undefined}
    />
  )
}
