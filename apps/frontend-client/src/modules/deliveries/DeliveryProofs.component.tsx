/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { DeliveryProof } from '@/modules/shared/portal.types'
import { ProofImage } from './ProofImage.component'
import { useDeliveryProofImage, useDeliveryProofs } from './queries/portal.query'
import { proofCaption, proofLabel } from './shared/deliveryProof.service'

type DeliveryProofsProps = Readonly<{ accessKey: string; client: PortalClient }>

/** Canhoto, assinatura e fotos da carga da nota, com a imagem inteira ao tocar na miniatura. */
export function DeliveryProofs({ accessKey, client }: DeliveryProofsProps) {
  const proofs = useDeliveryProofs(client, accessKey)
  const [openPosition, setOpenPosition] = useState<number | null>(null)
  const list = proofs.data ?? []
  const opened = list.find((proof) => proof.position === openPosition)

  return (
    <section aria-labelledby={`proofs-${accessKey}`} className="delivery-proofs">
      <h3 className="delivery-proofs__title" id={`proofs-${accessKey}`}>
        Comprovantes
      </h3>
      {proofs.isLoading && <p className="panel__label">Carregando os comprovantes…</p>}
      {proofs.error !== null && (
        <div className="delivery-proofs__error" role="alert">
          <p className="panel__label">Não foi possível carregar os comprovantes agora.</p>
          <Button onClick={() => void proofs.refetch()} size="sm" type="button" variant="secondary">
            Tentar de novo
          </Button>
        </div>
      )}
      {proofs.data !== undefined && list.length === 0 && (
        <p className="panel__label">Nenhum comprovante anexado a esta nota ainda.</p>
      )}
      {list.length > 0 && (
        <ul className="delivery-proofs__grid">
          {list.map((proof) => (
            <li key={proof.position}>
              <ProofThumbnail
                accessKey={accessKey}
                client={client}
                isOpen={proof.position === openPosition}
                label={proofLabel(proof, list)}
                onToggle={() =>
                  setOpenPosition((current) => (current === proof.position ? null : proof.position))
                }
                proof={proof}
              />
            </li>
          ))}
        </ul>
      )}
      {opened !== undefined && (
        <ProofViewer
          accessKey={accessKey}
          client={client}
          label={proofLabel(opened, list)}
          onClose={() => setOpenPosition(null)}
          proof={opened}
        />
      )}
    </section>
  )
}

type ProofThumbnailProps = Readonly<{
  accessKey: string
  client: PortalClient
  isOpen: boolean
  label: string
  onToggle: () => void
  proof: DeliveryProof
}>

function ProofThumbnail({
  accessKey,
  client,
  isOpen,
  label,
  onToggle,
  proof,
}: ProofThumbnailProps) {
  const image = useDeliveryProofImage(client, {
    accessKey,
    position: proof.position,
    size: 'thumbnail',
  })

  return (
    <Button
      aria-label={`${isOpen ? 'Fechar' : 'Abrir'} ${label}, ${proofCaption(proof)}`}
      aria-pressed={isOpen}
      className="delivery-proofs__thumbnail"
      onClick={onToggle}
      type="button"
      variant="ghost"
    >
      {image.data !== undefined ? (
        <ProofImage image={image.data} label={label} mode="cover" />
      ) : image.error !== null ? (
        <span className="delivery-proofs__unavailable">
          <Icon name="image" size="sm" />
          Indisponível
        </span>
      ) : (
        <Skeleton height="6rem" width="6rem" />
      )}
      <span className="delivery-proofs__label">{label}</span>
      <span className="delivery-proofs__caption">{proofCaption(proof)}</span>
    </Button>
  )
}

type ProofViewerProps = Readonly<{
  accessKey: string
  client: PortalClient
  label: string
  onClose: () => void
  proof: DeliveryProof
}>

function ProofViewer({ accessKey, client, label, onClose, proof }: ProofViewerProps) {
  const image = useDeliveryProofImage(client, { accessKey, position: proof.position, size: 'full' })

  return (
    <figure className="delivery-proofs__viewer">
      {image.data !== undefined ? (
        <ProofImage image={image.data} label={label} mode="contain" />
      ) : image.error !== null ? (
        <p className="panel__label" role="alert">
          Não foi possível abrir a imagem agora.
        </p>
      ) : (
        <p className="panel__label" role="status">
          Abrindo a imagem…
        </p>
      )}
      <figcaption className="delivery-proofs__viewer-caption">
        <span>
          {label} · {proofCaption(proof)}
        </span>
        <Button onClick={onClose} size="sm" type="button" variant="secondary">
          <Icon name="close" size="sm" />
          Fechar
        </Button>
      </figcaption>
    </figure>
  )
}
