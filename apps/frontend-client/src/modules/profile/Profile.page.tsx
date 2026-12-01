/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useRef, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { getKeycloakAuthProvider } from '@/modules/shared/KeycloakAuthProvider.provider'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import {
  useProfile,
  useProfilePicture,
  useRemovePicture,
  useReplacePicture,
  useRequestWhatsAppVerification,
  useUnbindWhatsAppPhone,
  useWhatsAppPhone,
} from './queries/profile.query'
import { ProfilePicture } from './ProfilePicture.component'
import { prepareUserPictureUpload } from './shared/userPictureCompression.service'
import {
  chatAuthorizationView,
  companyLabel,
  formatPhone,
  formatTaxId,
  toPhoneDigits,
  WHATSAPP_STATUS_LABEL,
} from './shared/profileView.service'

type ProfilePageProps = Readonly<{ client: PortalClient }>

const ACCEPTED_PICTURE_TYPES = 'image/png,image/jpeg,image/webp'

const PICTURE_ERRORS: Readonly<Record<string, string>> = {
  USER_PICTURE_TOO_LARGE: 'A foto é grande demais. Escolha uma menor.',
  USER_PICTURE_UNSUPPORTED_FORMAT: 'Use uma foto PNG, JPEG ou WebP.',
}

const PHONE_ERRORS: Readonly<Record<string, string>> = {
  WHATSAPP_PHONE_INVALID: 'Número inválido. Use DDD e número, por exemplo (16) 99999-0001.',
}

function errorMessage(error: unknown, table: Readonly<Record<string, string>>): string {
  const code = error instanceof PortalRequestError ? error.code : ''
  return table[code] ?? 'Não foi possível concluir agora. Tente de novo.'
}

/**
 * Spec 348 T10 (D26). Nome e e-mail vêm da sessão e são só leitura: quem altera cadastro de acesso
 * é o escritório. A conta edita a própria foto e o próprio WhatsApp; senha vai ao provedor de login.
 */
export function ProfilePage({ client }: ProfilePageProps) {
  const identity = getKeycloakAuthProvider().getProfile()
  const profile = useProfile(client)
  const picture = useProfilePicture(client)
  const replacePicture = useReplacePicture(client)
  const removePicture = useRemovePicture(client)
  const pictureInputRef = useRef<HTMLInputElement>(null)

  async function choosePicture(file: File): Promise<void> {
    replacePicture.mutate(await prepareUserPictureUpload(file))
  }

  const pictureBusy = replacePicture.isPending || removePicture.isPending
  const pictureError = replacePicture.error ?? removePicture.error

  return (
    <section className="page">
      <h1 className="page__title">Meu perfil</h1>
      <p className="page__subtitle">Seus dados de acesso ao portal.</p>

      <div className="panel profile__panel">
        <div className="profile__identity">
          {picture.isLoading ? (
            <Skeleton height="4rem" variant="block" width="4rem" />
          ) : (
            <ProfilePicture name={identity.displayName} picture={picture.data ?? null} />
          )}
          <div className="profile__identity-text">
            <strong>{identity.displayName}</strong>
            {identity.subtitle === undefined ? null : <span>{identity.subtitle}</span>}
          </div>
          <div className="profile__actions">
            <input
              accept={ACCEPTED_PICTURE_TYPES}
              className="profile__file"
              onChange={(event) => {
                const [file] = Array.from(event.target.files ?? [])
                if (file !== undefined) void choosePicture(file)
                /** Sem limpar, escolher o mesmo arquivo de novo não dispara `change`. */
                event.target.value = ''
              }}
              ref={pictureInputRef}
              tabIndex={-1}
              type="file"
            />
            <Button
              disabled={pictureBusy}
              onClick={() => pictureInputRef.current?.click()}
              size="sm"
              type="button"
              variant="secondary"
            >
              <Icon name="upload" />
              {picture.data === null || picture.data === undefined ? 'Enviar foto' : 'Trocar foto'}
            </Button>
            {picture.data === null || picture.data === undefined ? null : (
              <Button
                disabled={pictureBusy}
                onClick={() => removePicture.mutate()}
                size="sm"
                type="button"
                variant="secondary"
              >
                <Icon name="trash" />
                Remover
              </Button>
            )}
          </div>
        </div>
        {pictureError === null ? null : (
          <p className="profile__error" role="alert">
            {errorMessage(pictureError, PICTURE_ERRORS)}
          </p>
        )}

        <div className="profile__fields">
          <label className="field">
            <span className="field__label">Nome</span>
            <Input readOnly value={identity.displayName} />
          </label>
          <label className="field">
            <span className="field__label">E-mail</span>
            <Input readOnly value={identity.subtitle ?? ''} />
          </label>
        </div>
      </div>

      <WhatsAppSection client={client} />

      <div className="panel profile__panel">
        <h2 className="profile__heading">Empresas vinculadas</h2>
        {profile.isLoading ? (
          <Skeleton height="4rem" variant="block" width="100%" />
        ) : profile.error !== null ? (
          <p className="profile__error" role="alert">
            Não foi possível carregar as empresas agora.{' '}
            <Button onClick={() => void profile.refetch()} size="sm" type="button" variant="ghost">
              Tentar de novo
            </Button>
          </p>
        ) : (
          <>
            <div className="ui-table-scroll">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th className="profile__col-document">Documento</th>
                    {profile.data?.chatAuthorized === null ? null : <th>Chat e ocorrências</th>}
                  </tr>
                </thead>
                <tbody>
                  {(profile.data?.companies ?? []).map((company) => (
                    <tr key={company.taxId}>
                      <td>
                        {companyLabel(company)}
                        {/* No celular o documento desce para baixo do nome: a tabela não rola de lado. */}
                        <span className="profile__document-inline">
                          {formatTaxId(company.taxId)}
                        </span>
                      </td>
                      <td className="profile__col-document">{formatTaxId(company.taxId)}</td>
                      {profile.data?.chatAuthorized === null ? null : (
                        <td>
                          <ChatBadge authorized={profile.data?.chatAuthorized ?? null} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="page__subtitle profile__note">
              Os vínculos e as permissões são feitos pela transportadora.
            </p>
          </>
        )}
      </div>

      <div className="panel profile__panel profile__footer">
        <Button
          onClick={() => void getKeycloakAuthProvider().changePassword()}
          size="sm"
          type="button"
          variant="secondary"
        >
          <Icon name="shield" />
          Alterar senha
        </Button>
        <Button
          onClick={() => void getKeycloakAuthProvider().logout()}
          size="sm"
          type="button"
          variant="secondary"
        >
          <Icon name="logout" />
          Sair
        </Button>
      </div>
    </section>
  )
}

function ChatBadge({ authorized }: Readonly<{ authorized: boolean | null }>) {
  const view = chatAuthorizationView(authorized)
  if (view === 'hidden') return null
  return view === 'authorized' ? (
    <Badge variant="success">Autorizada</Badge>
  ) : (
    <Badge variant="secondary">Não autorizada</Badge>
  )
}

function WhatsAppSection({ client }: ProfilePageProps) {
  const state = useWhatsAppPhone(client)
  const requestVerification = useRequestWhatsAppVerification(client)
  const unbind = useUnbindWhatsAppPhone(client)
  const [phone, setPhone] = useState('')

  const status = state.data?.status ?? 'none'
  const code = requestVerification.data

  return (
    <div className="panel profile__panel">
      <h2 className="profile__heading">WhatsApp</h2>
      <p className="page__subtitle profile__note">
        Confirmar o número permite consultar suas entregas pelo WhatsApp.
      </p>

      {state.isLoading ? (
        <Skeleton height="3rem" variant="block" width="100%" />
      ) : state.error !== null ? (
        <p className="profile__error" role="alert">
          Não foi possível ler o número agora.
        </p>
      ) : (
        <>
          <div className="profile__fields">
            <label className="field">
              <span className="field__label">Telefone com WhatsApp</span>
              <Input
                autoComplete="tel"
                inputMode="tel"
                onChange={(event) => setPhone(event.target.value)}
                placeholder={
                  state.data?.phone === undefined
                    ? '(16) 99999-0001'
                    : formatPhone(state.data.phone)
                }
                type="tel"
                value={phone}
              />
            </label>
            <div className="field">
              <span className="field__label">Situação</span>
              <div className="profile__status">
                <Badge variant={status === 'verified' ? 'success' : 'secondary'}>
                  {WHATSAPP_STATUS_LABEL[status]}
                </Badge>
                {state.data?.phone === undefined ? null : (
                  <span>{formatPhone(state.data.phone)}</span>
                )}
              </div>
            </div>
          </div>

          <div className="profile__actions">
            <Button
              disabled={toPhoneDigits(phone).length < 10 || requestVerification.isPending}
              onClick={() => requestVerification.mutate(phone)}
              size="sm"
              type="button"
            >
              <Icon name="shield" />
              Verificar WhatsApp
            </Button>
            {status === 'none' ? null : (
              <Button
                disabled={unbind.isPending}
                onClick={() => unbind.mutate()}
                size="sm"
                type="button"
                variant="secondary"
              >
                <Icon name="trash" />
                Desvincular
              </Button>
            )}
          </div>

          {code !== undefined && status === 'pending' ? (
            <p className="profile__note" role="status">
              Envie o código <strong>{code.code}</strong> para o WhatsApp{' '}
              <strong>{code.companyNumber}</strong>, a partir do telefone informado. O código vale
              por poucos minutos.
            </p>
          ) : null}
          {requestVerification.error === null && unbind.error === null ? null : (
            <p className="profile__error" role="alert">
              {errorMessage(requestVerification.error ?? unbind.error, PHONE_ERRORS)}
            </p>
          )}
        </>
      )}
    </div>
  )
}
