/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef } from 'react'

import { initialsOf } from './shared/profileView.service'

type ProfilePictureProps = Readonly<{
  /** Bytes da foto, buscados pela rota autenticada; `null` quando a conta não tem foto. */
  picture: Blob | null
  name: string
}>

const SIZE_PX = 128

/**
 * A foto é dado pessoal servido por rota autenticada: a tela busca os bytes e **desenha num canvas**.
 * Um `<img src="blob:…">` exigiria `blob:` no `img-src`, e a CSP do portal fica como está (ADR-0050 §5).
 * Sem foto, as iniciais — um quadrado vazio não diz de quem é a ficha.
 */
export function ProfilePicture({ name, picture }: ProfilePictureProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (picture === null || canvas === null) return
    let cancelled = false

    void createImageBitmap(picture)
      .then((bitmap) => {
        const context = canvas.getContext('2d')
        if (cancelled || context === null) return
        /** Recorte quadrado centralizado (cover): a foto nunca estica. */
        const side = Math.min(bitmap.width, bitmap.height)
        context.clearRect(0, 0, SIZE_PX, SIZE_PX)
        context.drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          SIZE_PX,
          SIZE_PX,
        )
        bitmap.close()
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [picture])

  if (picture === null) {
    return (
      <span aria-hidden="true" className="profile__avatar profile__avatar--initials">
        {initialsOf(name)}
      </span>
    )
  }

  return (
    <canvas
      aria-label={`Foto de ${name}`}
      className="profile__avatar"
      height={SIZE_PX}
      ref={canvasRef}
      role="img"
      width={SIZE_PX}
    />
  )
}
