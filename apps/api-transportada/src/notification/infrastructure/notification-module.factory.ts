/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import type { QueuePort, WhatsAppDriverPort } from '@adatechnology/notification-contracts'
import {
  createNotificationModule,
  type NotificationModule,
} from '@adatechnology/notification-module'
import { createWebPushProvider } from '@adatechnology/push-provider'

import type { ApiEnvironment } from '../../shared/api.types.js'
import {
  NOTIFICATION_DEFAULT_LOCALE,
  NOTIFICATION_DEFAULT_TIMEZONE,
} from '../notification.constant.js'
import { createIdentityRecipientResolver } from './identity-recipient.resolver.js'
import { createWorkerOwnedEmailDriver } from './worker-owned-email.driver.js'
import { createHtmlEmailTemplateRenderer } from './html-email-template.renderer.js'
import { createInMemoryNotificationCache } from './in-memory-notification-cache.provider.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

type CreateApiNotificationModuleParams = {
  readonly config: Pick<ApiEnvironment, 'cryptography' | 'emailChannelEnabled' | 'vapid'>
  readonly db: Database
  /** Ausente, o módulo cai na fila em memória dele — que ninguém consome e que morre no restart. */
  readonly queue?: QueuePort
  /**
   * Ausente quando a instalação não tem canal de WhatsApp cadastrado. A ausência é o que faz o canal
   * **não ser oferecido** no fan-out: com o driver registrado, uma preferência por WhatsApp mandaria
   * a notificação para um canal que não existe e ela morreria ali, em vez de sair por e-mail.
   */
  readonly whatsappDriver?: WhatsAppDriverPort
}

/**
 * Composition root do módulo de notificações desta API. O `recipientResolver` é a única forma de o
 * módulo chegar ao contato de alguém — e ele resolve pelo vínculo com a empresa do contexto, nunca
 * pelo `userId` sozinho.
 *
 * Canal de e-mail desligado fica sem driver e sem feature: melhor a notificação existir só na caixa
 * do produto do que ser dada como enviada sem ter saído daqui.
 */
export function createApiNotificationModule({
  config,
  db,
  queue,
  whatsappDriver,
}: CreateApiNotificationModuleParams): NotificationModule {
  const emailDriver = config.emailChannelEnabled ? createWorkerOwnedEmailDriver() : undefined
  const pushDriver = config.vapid ? createWebPushProvider({ vapidKeys: config.vapid }) : undefined

  return createNotificationModule({
    config: {
      defaultLocale: NOTIFICATION_DEFAULT_LOCALE,
      defaultTimezone: NOTIFICATION_DEFAULT_TIMEZONE,
      suppressionHmacKey: config.cryptography.notificationSuppressionHmacKey,
    },
    db: db as never,
    features: {
      email: emailDriver !== undefined,
      whatsapp: whatsappDriver !== undefined,
      push: pushDriver !== undefined,
    },
    providers: {
      // Sem `cache` o módulo **pula** a checagem de nonce do webhook em silêncio, e o replay passa.
      cache: createInMemoryNotificationCache(),
      channels: {
        ...(emailDriver === undefined ? {} : { email: emailDriver }),
        ...(whatsappDriver === undefined ? {} : { whatsapp: whatsappDriver }),
        ...(pushDriver === undefined ? {} : { push: pushDriver }),
      },
      ...(queue === undefined ? {} : { queue }),
      recipientResolver: createIdentityRecipientResolver({ db }),
      templateRenderer: createHtmlEmailTemplateRenderer(),
    },
  })
}
