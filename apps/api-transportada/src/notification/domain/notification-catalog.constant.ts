/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { NOTIFICATION_CHANNEL } from '@adatechnology/notification-contracts'

/**
 * O assunto da notificação, do ponto de vista de quem recebe — não do módulo que entrega. O pacote
 * aceita `category` como string livre; aqui ela é fechada, porque é por categoria que o
 * destinatário liga e desliga canal na tela de preferências.
 */
export const NOTIFICATION_CATEGORY = {
  BILLING: 'billing',
  CTE_BATCH: 'cte-batch',
  FISCAL: 'fiscal',
  IDENTITY: 'identity',
  MDFE: 'mdfe',
  NFSE: 'nfse',
  TRIP: 'trip',
} as const
export type NotificationCategory =
  (typeof NOTIFICATION_CATEGORY)[keyof typeof NOTIFICATION_CATEGORY]

/**
 * Os canais que este produto entrega. O módulo conhece push, WhatsApp e SMS; nenhum deles tem
 * driver configurado aqui, e oferecê-los na tela prometeria entrega que não sai.
 */
export const NOTIFICATION_PRODUCT_CHANNELS = [
  NOTIFICATION_CHANNEL.INBOX,
  NOTIFICATION_CHANNEL.EMAIL,
] as const
export type NotificationProductChannel = (typeof NOTIFICATION_PRODUCT_CHANNELS)[number]

/**
 * O push (Web Push do app do motorista) **não é um canal do produto** para a tela de preferências do painel
 * (`NOTIFICATION_PRODUCT_CHANNELS` segue sendo caixa e e-mail; o painel não tem aparelho cadastrado): ele só
 * existe nas entradas do catálogo que falam com o motorista, e só sai com `VAPID_*` configurado e um aparelho
 * ativado no app. Sem isso a entrada continua entregando pela caixa de entrada, como antes.
 */
export type NotificationCatalogChannel =
  | NotificationProductChannel
  | typeof NOTIFICATION_CHANNEL.PUSH

/** A chave é identidade de negócio do template: renomear quebra template já publicado no banco. */
export const NOTIFICATION_TEMPLATE_KEY = {
  BILLING_INVOICE_DUE: 'billing.invoice-due',
  CTE_BATCH_ISSUANCE_FAILED: 'cte-batch.issuance-failed',
  /**
   * O certificado digital A1 está perto de vencer / já venceu. Quem dispara é o worker
   * (`notification.schedules.run`); sem ele a única pista era o motivo `certificate_expired` no cartão
   * da importação automática, depois que a SEFAZ já tinha parado de responder.
   */
  FISCAL_CERTIFICATE_EXPIRED: 'fiscal.certificate-expired',
  FISCAL_CERTIFICATE_EXPIRING: 'fiscal.certificate-expiring',
  MDFE_MANIFEST_ISSUANCE_FAILED: 'mdfe.manifest-issuance-failed',
  /**
   * Spec 301: um XML de NF-e recebido por e-mail ou WhatsApp esgotou as tentativas e não foi importado. Sem o
   * conteúdo, o remetente nem o arquivo: o canal e o código do erro; o detalhe está em Notas fiscais.
   */
  NFE_XML_RECEIPT_FAILED: 'fiscal.nfe-xml-receipt-failed',
  NFSE_INVOICE_REJECTED: 'nfse.invoice-rejected',
  TRIP_DELIVERY_OCCURRENCE: 'trip.delivery-occurrence',
  /**
   * Spec 183 T601 (RF11): a operação escreveu ao motorista na conversa da ocorrência. Só caixa de
   * entrada — o motorista vive no app — e **sem o corpo**: o texto fica na conversa, atrás do login.
   */
  TRIP_CONVERSATION_MESSAGE: 'trip.conversation-message',
  /**
   * Spec 263 T2.5 (ADR-0101 §9): o mesmo aviso para a conversa de **nota** e de **viagem**. Chave nova de
   * propósito: o seed só cria template que não existe, e o da ocorrência não pode mudar de texto aqui.
   * Sem o corpo e sem nome de pessoa; o app abre o assunto pelo `subjectType`/`subjectId` do `payload`.
   */
  TRIP_SUBJECT_CONVERSATION_MESSAGE: 'trip.subject-conversation-message',
  /**
   * Spec 183 T654 (RF21): a operação escreveu à contratante pelo portal. Só e-mail — o portal não
   * tem caixa de entrada — e **sem o corpo**: quem lê é quem entra no portal (ADR-0073).
   */
  TRIP_CONTRACTOR_PORTAL_MESSAGE: 'trip.contractor-portal-message',
  /**
   * Spec 354 T4.5: a equipe respondeu a uma pergunta que o assistente do portal não soube responder. Só e-mail e
   * **sem o corpo da resposta**: quem lê é quem entra no portal, em Minhas perguntas (A6).
   */
  TRIP_CONTRACTOR_ASSISTANT_ANSWERED: 'trip.contractor-assistant-answered',
  /**
   * Spec 082 D8: a ocorrência de **parada** que o motorista relata do celular, uma chave por
   * motivo do catálogo (`TRIP_STOP_OCCURRENCE_KINDS`). O motorista nunca escreve o aviso — o
   * texto é o template da transportadora, e a tela dele só mostra a prévia.
   *
   * ⚠️ `other` **não tem chave de propósito**: o motivo livre não tem texto fixo que preste, e
   * motivo sem template configurado grava a ocorrência e segue, sem aviso.
   */
  TRIP_OCCURRENCE_APPOINTMENT_REQUIRED: 'trip.occurrence-appointment-required',
  TRIP_OCCURRENCE_DOCK_CLOSED: 'trip.occurrence-dock-closed',
  TRIP_OCCURRENCE_LONG_WAIT: 'trip.occurrence-long-wait',
  TRIP_OCCURRENCE_UNEXPECTED_CHARGE: 'trip.occurrence-unexpected-charge',
  /**
   * Spec 248 RF5: a contratante não respondeu no prazo e a operação é alertada de novo a cada intervalo.
   * Quem dispara é o worker (`occurrence.contractor-reply.alert`); a chave de dedupe leva o número do alerta.
   */
  TRIP_OCCURRENCE_CONTRACTOR_REPLY_OVERDUE: 'trip.occurrence-contractor-reply-overdue',
  /** Spec 266 / ADR-0105: o escritório (ou a tratativa) resolveu a ocorrência; a tripulação é avisada. */
  TRIP_OCCURRENCE_RESOLVED: 'trip.occurrence-resolved',
  /** Spec 266 / ADR-0105: o motorista reabriu a ocorrência respondendo; quem a resolveu é avisado. */
  TRIP_OCCURRENCE_REOPENED: 'trip.occurrence-reopened',
  /**
   * Avisos de push ao motorista sobre a viagem dele (só os modelos: o disparo de cada um depende de
   * decisão do dono). Sem nome de cliente, endereço ou valor: a tela bloqueada é pública.
   */
  TRIP_DRIVER_DISPATCHED: 'trip.driver-dispatched',
  TRIP_DRIVER_CANCELLED: 'trip.driver-cancelled',
  TRIP_DRIVER_STOPS_CHANGED: 'trip.driver-stops-changed',
  TRIP_CANHOTO_REJECTED: 'trip.canhoto-rejected',
} as const
export type NotificationTemplateKey =
  (typeof NOTIFICATION_TEMPLATE_KEY)[keyof typeof NOTIFICATION_TEMPLATE_KEY]

export type NotificationCatalogTemplate = {
  readonly body: string
  readonly subject?: string
}

export type NotificationCatalogEntry = {
  readonly category: NotificationCategory
  readonly channels: readonly NotificationCatalogChannel[]
  /** Os marcadores que o disparo tem de preencher; ausente, o texto renderiza um buraco. */
  readonly placeholders: readonly string[]
  readonly templateKey: NotificationTemplateKey
  readonly templates: Partial<Record<NotificationCatalogChannel, NotificationCatalogTemplate>>
}

/**
 * Os disparos que já têm dono no produto. Texto curto e sem PII: a caixa de entrada e o
 * e-mail dizem o que aconteceu e onde olhar, e o detalhe fica na tela.
 */
export const NOTIFICATION_CATALOG: readonly NotificationCatalogEntry[] = [
  /**
   * Spec 183 T601 (RF11): a mensagem da operação ao motorista vira aviso na caixa dele. O texto diz
   * a ocorrência e onde responder; o que a operação escreveu fica na conversa.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: ['occurrenceLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_CONVERSATION_MESSAGE,
    templates: {
      inbox: {
        body: 'A operação mandou uma mensagem sobre a ocorrência {{occurrenceLabel}}. Abra a ocorrência no app para ler e responder.',
      },
      /** Push: título e uma linha, sem o corpo da mensagem (ele fica na conversa, atrás do login). */
      push: {
        body: '📦 Ocorrência {{occurrenceLabel}}\nToque para ler e responder.',
        subject: '💬 Nova mensagem do escritório',
      },
    },
  },
  /** Spec 263 T2.5: a mensagem da operação sobre uma nota ou uma viagem; o rótulo diz qual. */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: ['subjectLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_SUBJECT_CONVERSATION_MESSAGE,
    templates: {
      inbox: {
        body: 'A operação mandou uma mensagem · {{subjectLabel}}. Abra Conversas no app para ler e responder.',
      },
      push: {
        body: '📦 {{subjectLabel}}\nToque para ler e responder.',
        subject: '💬 Nova mensagem do escritório',
      },
    },
  },
  /**
   * Spec 183 T654 (RF21): a mensagem da operação à contratante pelo portal vira aviso por e-mail às
   * contas do portal dela. O texto diz a nota e onde ler; o que foi escrito fica no portal. ⚠️ Sem
   * o link do portal: nem a API nem o worker conhecem a URL dele hoje (só o build do portal, em
   * `VITE_CLIENT_APP_URL`), e uma variável nova é decisão do dono da instalação.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.EMAIL],
    placeholders: ['occurrenceLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_PORTAL_MESSAGE,
    templates: {
      email: {
        body: 'A transportadora mandou uma mensagem sobre a ocorrência {{occurrenceLabel}}. Entre no portal de acompanhamento, em Ocorrências, para ler e responder.',
        subject: 'Nova mensagem sobre a ocorrência {{occurrenceLabel}}',
      },
    },
  },
  /**
   * Spec 354 T4.5: o texto de partida do aviso de pergunta respondida. Sem variável: nem a pergunta nem a resposta
   * saem no e-mail (conteúdo do cliente), só a indicação de onde ler. Editável em Notificações.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.EMAIL],
    placeholders: ['linkMinhasPerguntas'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_CONTRACTOR_ASSISTANT_ANSWERED,
    templates: {
      email: {
        body: 'A transportadora respondeu à sua pergunta no assistente. Entre no portal de acompanhamento, em Minhas perguntas, para ler a resposta. Endereço do portal: {{linkMinhasPerguntas}}',
        subject: 'Sua pergunta no portal foi respondida',
      },
    },
  },
  /**
   * Spec 079: a ocorrência que a empresa escolheu ser avisada.
   *
   * ⚠️ **Sem PII.** O texto diz a nota, o tipo e a parada — nunca o nome de quem recebeu nem o
   * telefone que a nota trouxe. Caixa de entrada e e-mail atravessam log de terceiro; o detalhe
   * fica na tela, atrás de autenticação.
   *
   * ⚠️ **O padrão é não avisar.** Só dispara o tipo que alguém ligou: aviso que ninguém pediu vira
   * ruído, e ruído faz o operador ignorar também o que importa.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['documentLabel', 'occurrenceType', 'stopLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_DELIVERY_OCCURRENCE,
    templates: {
      email: {
        body: 'A nota {{documentLabel}} teve uma ocorrência: {{occurrenceType}}.\nParada: {{stopLabel}}.\nAbra a viagem no TransportAdA para ver o registro.',
        subject: 'Ocorrência na entrega da nota {{documentLabel}}',
      },
      inbox: {
        body: 'A nota {{documentLabel}} teve uma ocorrência: {{occurrenceType}} ({{stopLabel}}).',
      },
    },
  },
  /**
   * Spec 082 D8: o relato de parada do motorista, um template por motivo. Mesmas regras da
   * ocorrência de entrega acima: sem PII (a hora, a parada e a nota — nunca quem recebeu), e o
   * detalhe fica na viagem, atrás de autenticação. `{{documentLabel}}` sai como `—` quando o
   * relato não aponta nota.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['documentLabel', 'occurredAt', 'stopLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_UNEXPECTED_CHARGE,
    templates: {
      email: {
        body: 'O motorista relatou cobrança não prevista na parada {{stopLabel}} às {{occurredAt}}.\nNota: {{documentLabel}}.\nAbra a viagem no TransportAdA para ver o relato.',
        subject: 'Cobrança não prevista na parada {{stopLabel}}',
      },
      inbox: {
        body: 'Cobrança não prevista na parada {{stopLabel}} às {{occurredAt}} (nota {{documentLabel}}).',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['documentLabel', 'occurredAt', 'stopLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_LONG_WAIT,
    templates: {
      email: {
        body: 'O motorista relatou espera longa na parada {{stopLabel}} às {{occurredAt}}.\nNota: {{documentLabel}}.\nAbra a viagem no TransportAdA para ver o relato.',
        subject: 'Espera longa na parada {{stopLabel}}',
      },
      inbox: {
        body: 'Espera longa na parada {{stopLabel}} às {{occurredAt}} (nota {{documentLabel}}).',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['documentLabel', 'occurredAt', 'stopLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_DOCK_CLOSED,
    templates: {
      email: {
        body: 'O motorista encontrou a doca fechada na parada {{stopLabel}} às {{occurredAt}}.\nNota: {{documentLabel}}.\nAbra a viagem no TransportAdA para ver o relato.',
        subject: 'Doca fechada na parada {{stopLabel}}',
      },
      inbox: {
        body: 'Doca fechada na parada {{stopLabel}} às {{occurredAt}} (nota {{documentLabel}}).',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['documentLabel', 'occurredAt', 'stopLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_APPOINTMENT_REQUIRED,
    templates: {
      email: {
        body: 'O motorista foi barrado por exigência de agendamento na parada {{stopLabel}} às {{occurredAt}}.\nNota: {{documentLabel}}.\nAbra a viagem no TransportAdA para ver o relato.',
        subject: 'Agendamento exigido na parada {{stopLabel}}',
      },
      inbox: {
        body: 'Agendamento exigido na parada {{stopLabel}} às {{occurredAt}} (nota {{documentLabel}}).',
      },
    },
  },
  /**
   * Spec 248 RF5: o retorno da contratante venceu. Sem PII: a ocorrência pelo rótulo (nota ou tipo) e o
   * número do alerta; o contato da contratante e o anexo ficam na tela, atrás de autenticação.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['alertNumber', 'occurrenceLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_CONTRACTOR_REPLY_OVERDUE,
    templates: {
      email: {
        body: 'A contratante ainda não respondeu ao pedido da ocorrência {{occurrenceLabel}}. Este é o alerta {{alertNumber}}.\nAbra a ocorrência no TransportAdA para acompanhar.',
        subject: 'Contratante sem resposta na ocorrência {{occurrenceLabel}}',
      },
      inbox: {
        body: 'A contratante ainda não respondeu ao pedido da ocorrência {{occurrenceLabel}} (alerta {{alertNumber}}).',
      },
    },
  },
  /**
   * Spec 266 RF9: a ocorrência foi resolvida. Só o tipo no texto: a observação do operador fica na
   * ocorrência, atrás do login do app.
   */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: ['typeName'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_RESOLVED,
    templates: {
      inbox: {
        body: 'A ocorrência "{{typeName}}" foi resolvida pelo escritório. Abra a ocorrência no app para ver.',
      },
      push: {
        body: '📋 "{{typeName}}"\nO escritório resolveu. Toque para ver.',
        subject: '✅ Ocorrência resolvida',
      },
    },
  },
  /** Spec 266 RF9: o motorista reabriu; o texto da mensagem dele fica na conversa, nunca no aviso. */
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX],
    placeholders: ['typeName'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_OCCURRENCE_REOPENED,
    templates: {
      inbox: {
        body: 'O motorista reabriu a ocorrência "{{typeName}}". Abra a ocorrência no TransportAdA para responder.',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: [],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_DRIVER_DISPATCHED,
    templates: {
      inbox: {
        body: 'Você tem uma nova viagem. Abra o app para ver o roteiro e as paradas.',
      },
      push: {
        body: '📍 Veja o roteiro e as paradas.\nToque para abrir.',
        subject: '🚚 Nova viagem para você',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: [],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_DRIVER_CANCELLED,
    templates: {
      inbox: {
        body: 'Sua viagem foi cancelada pelo escritório. Não saia com a carga e abra o app para ver.',
      },
      push: {
        body: '⚠️ O escritório cancelou. Não saia com a carga.\nToque para ver.',
        subject: '🚫 Viagem cancelada',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: [],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_DRIVER_STOPS_CHANGED,
    templates: {
      inbox: {
        body: 'As paradas da sua viagem mudaram. Abra o app para ver a nova ordem.',
      },
      push: {
        body: '🗺️ A ordem das paradas mudou.\nToque para ver a nova rota.',
        subject: '🔄 Rota atualizada',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.TRIP,
    channels: [NOTIFICATION_CHANNEL.INBOX, NOTIFICATION_CHANNEL.PUSH],
    placeholders: ['occurrenceLabel'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.TRIP_CANHOTO_REJECTED,
    templates: {
      inbox: {
        body: 'O canhoto da {{occurrenceLabel}} foi recusado na conferência. Abra o app e envie uma nova foto.',
      },
      push: {
        body: '📄 {{occurrenceLabel}}\nEnvie uma nova foto, bem nítida.',
        subject: '📸 Canhoto recusado',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.CTE_BATCH,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['batchName', 'failedCount'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.CTE_BATCH_ISSUANCE_FAILED,
    templates: {
      email: {
        body: 'O lote {{batchName}} terminou com {{failedCount}} CT-e sem autorização.\nAbra o lote no TransportAdA para ver a rejeição de cada documento.',
        subject: 'Falha na emissão do lote {{batchName}}',
      },
      inbox: {
        body: 'O lote {{batchName}} terminou com {{failedCount}} CT-e sem autorização.',
      },
    },
  },
  /**
   * Spec 065 D2b: o automático **recusou**, e ninguém estava na frente da tela para ver. Sem este
   * aviso a recusa só existe em log, e a viagem circula sem manifesto até alguém abrir a tela por
   * outro motivo — que é a diferença entre um atraso e uma multa em barreira.
   */
  {
    category: NOTIFICATION_CATEGORY.MDFE,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['plate', 'reason'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.MDFE_MANIFEST_ISSUANCE_FAILED,
    templates: {
      email: {
        body: 'O MDF-e da viagem do veículo {{plate}} não foi emitido automaticamente.\nMotivo: {{reason}}\nAbra a viagem no TransportAdA para emitir à mão.',
        subject: 'MDF-e da viagem {{plate}} não foi emitido',
      },
      inbox: {
        body: 'O MDF-e da viagem do veículo {{plate}} não foi emitido: {{reason}}',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.FISCAL,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['channel', 'errorCode'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.NFE_XML_RECEIPT_FAILED,
    templates: {
      email: {
        body: 'Um envio de XML de notas recebido por {{channel}} não foi importado depois de várias tentativas (erro {{errorCode}}).\nQuem enviou já foi avisado. Abra Notas fiscais no TransportAdA para conferir e peça o reenvio.',
        subject: 'Envio de XML de notas não foi importado',
      },
      inbox: {
        body: 'Um envio de XML recebido por {{channel}} não foi importado (erro {{errorCode}}). Confira em Notas fiscais.',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.NFSE,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['invoiceNumber', 'rejectionReason'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.NFSE_INVOICE_REJECTED,
    templates: {
      email: {
        body: 'A NFS-e {{invoiceNumber}} foi rejeitada pela prefeitura.\nMotivo informado: {{rejectionReason}}',
        subject: 'NFS-e {{invoiceNumber}} rejeitada',
      },
      inbox: {
        body: 'A NFS-e {{invoiceNumber}} foi rejeitada: {{rejectionReason}}',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.FISCAL,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['daysLeft', 'expiresAt'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.FISCAL_CERTIFICATE_EXPIRING,
    templates: {
      email: {
        body: 'O certificado digital da empresa vence em {{expiresAt}} (faltam {{daysLeft}} dias).\nDepois dessa data a importação automática de notas e a emissão de documentos param.\nEnvie o certificado novo em Configurações da empresa no TransportAdA.',
        subject: 'Certificado digital vence em {{daysLeft}} dias',
      },
      inbox: {
        body: 'O certificado digital vence em {{expiresAt}} (faltam {{daysLeft}} dias). Envie o novo em Configurações da empresa.',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.FISCAL,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['expiresAt'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.FISCAL_CERTIFICATE_EXPIRED,
    templates: {
      email: {
        body: 'O certificado digital da empresa venceu em {{expiresAt}}.\nA importação automática de notas e a emissão de documentos estão paradas até o envio de um certificado novo.\nEnvie o certificado novo em Configurações da empresa no TransportAdA.',
        subject: 'Certificado digital vencido',
      },
      inbox: {
        body: 'O certificado digital venceu em {{expiresAt}}. Importação e emissão estão paradas: envie o novo em Configurações da empresa.',
      },
    },
  },
  {
    category: NOTIFICATION_CATEGORY.BILLING,
    channels: NOTIFICATION_PRODUCT_CHANNELS,
    placeholders: ['dueDate', 'invoiceNumber'],
    templateKey: NOTIFICATION_TEMPLATE_KEY.BILLING_INVOICE_DUE,
    templates: {
      email: {
        body: 'A fatura {{invoiceNumber}} vence em {{dueDate}}.\nAbra o faturamento no TransportAdA para conferir os CT-es dela.',
        subject: 'Fatura {{invoiceNumber}} vence em {{dueDate}}',
      },
      inbox: {
        body: 'A fatura {{invoiceNumber}} vence em {{dueDate}}.',
      },
    },
  },
]
