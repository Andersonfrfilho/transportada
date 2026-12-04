/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

/** A batida do agendador. É o piso de granularidade de toda rotina — nada corre mais fino que ela. */
export const JOB_TICK_INTERVAL_SECONDS = 300

/**
 * Teto de intervalo, noventa dias. Não existe cadência legítima acima disso, e sem teto o campo de
 * período viraria um segundo jeito de desligar rotina — desligar tem controle próprio, que marca o
 * cartão com desde quando e por quem. Rotina parada por um "intervalo de um ano" não se anuncia.
 */
export const JOB_MAXIMUM_INTERVAL_SECONDS = 7_776_000

/**
 * O que o invólucro do ciclo escreve, igual para todas as rotinas: ele não conhece o assunto de
 * nenhuma delas, só sabe se terminou, se o operador pediu parada, se o lease venceu com o processo
 * morto, ou se subiu um erro que ninguém previu.
 *
 * `unexpected_error` é o pouso do imprevisto, e existe por um motivo estreito: sem ele, um erro fora
 * do vocabulário deixaria a linha **sem `finished_at`**, que é exatamente a morte calada que esta
 * spec veio consertar. Ele aparecer em produção é lacuna de vocabulário, e a resposta é dar nome ao
 * caso na rotina que o produziu.
 */
export const JOB_WRAPPER_OUTCOMES = [
  'succeeded',
  'cancelled',
  'abandoned',
  'unexpected_error',
] as const
export type JobWrapperOutcome = (typeof JOB_WRAPPER_OUTCOMES)[number]

/**
 * As rotinas agendadas da instalação, cada uma com o menor intervalo que aceita e o
 * vocabulário fechado de falha dela. O nome é a chave natural do relógio (`job_schedules`) e o
 * rótulo de toda execução — ele viaja no envelope, no CHECK do banco e na tela, então mudar um valor
 * daqui é migração, não renomeação.
 *
 * O `outcome` de falha é **código estável por rotina**, nunca texto solto: quem traduz é o painel, e
 * "falhou" sem dizer o quê obriga o operador a abrir um log que ele não tem acesso para ler. O
 * código não é validado por CHECK no banco de propósito: a coluna é uma só para todas as rotinas, e
 * um CHECK sobre a união dos vocabulários aceitaria `anp_unreachable` numa execução de
 * notificação — cobraria uma migration por palavra nova sem impedir o único erro que importa.
 *
 * ⚠️ Cópia por valor na API, no worker, no cron e no frontend — quatro apps que não importam código
 * umas das outras. Mudou aqui? mude nas quatro, e os `test/job-catalog/catalog.contract.ts` de cada
 * lado é que guardam a paridade.
 */
export const JOB_CATALOG = [
  {
    /**
     * O vocabulário é o de `distribution-eligibility.policy.ts`, palavra por palavra: a rotina só
     * falha pelo que a elegibilidade recusa, e uma segunda lista divergiria na primeira razão nova.
     */
    failureOutcomes: [
      'company_disabled',
      'not_opted_in',
      'missing_synthetic_membership',
      'certificate_missing',
      'certificate_not_yet_valid',
      'certificate_expired',
      'cooldown_active',
    ],
    job: 'nfe.distribution.pull',
    /**
     * A batida, e não a janela de uma hora da SEFAZ: o ciclo fora da janela é no-op, recusado por
     * `cooldown_active` **antes** de qualquer chamada, então um intervalo fino não bate no serviço
     * dela — só reencontra a permissão mais perto do instante em que ela reabre.
     */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    failureOutcomes: [
      'anp_unreachable',
      'anp_week_not_published',
      'anp_malformed_workbook',
      'aneel_unreachable',
      'aneel_empty_slice',
    ],
    job: 'fuel.price.pull',
    /**
     * Um dia. A ANP publica uma vez por semana e a ANEEL homologa por vigência, então nada abaixo
     * disso traz dado novo — e as duas são serviço público, de graça e sem contrato: bater de
     * minuto em minuto por um erro de digitação é o caminho para sermos bloqueados.
     */
    minimumIntervalSeconds: 86_400,
  },
  {
    failureOutcomes: [
      'provider_unreachable',
      'malformed_response',
      'credential_missing',
      'document_unavailable',
    ],
    job: 'nfse.status.pull',
    /** Provedor contratado, com timeout próprio: aqui a nota autorizada precisa liquidar rápido. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    failureOutcomes: ['queue_unreachable', 'template_missing'],
    job: 'notification.schedules.run',
    /** Não sai da instalação — só lê agendamento vencido e publica na nossa própria fila. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 057 / ADR-0045 §3: a coordenada tem prazo, e o prazo só existe porque uma rotina o
     * cumpre. Retenção escrita e não implementada é retenção que não existe.
     *
     * A rotina não fala com ninguém de fora e não depende de nada além do próprio banco — daí o
     * vocabulário de falha vazio: o que pode dar errado aqui é o imprevisto, e o invólucro já tem
     * nome para ele.
     */
    failureOutcomes: [],
    job: 'trip.location.purge',
    /**
     * Um dia. O corte é de noventa, então correr de hora em hora só encurtaria a retenção real em
     * minutos — e a varredura toca a tabela que a execução de campo escreve o dia inteiro.
     */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * O documento é o degrau que casa a pessoa dos dois lados na reconciliação, e ele só passou a
     * ser escrito agora: quem foi convidado antes disso está no realm sem `tax_id`, e nenhum
     * convite futuro alcança essa gente. A rotina é a passada que os alcança.
     *
     * Ela converge e termina: quando todo mundo tiver o atributo, cada ciclo não encontra nada e
     * fecha em zero. Desligar depois é decisão de operação, não condição para estar correta.
     */
    failureOutcomes: ['identity_provider_unreachable'],
    job: 'identity.document.backfill',
    /**
     * Um dia. O atraso não custa nada — o convite e a edição já mantêm o atributo em dia sozinhos,
     * e o que sobra aqui é gente que ninguém toca há meses.
     */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * Vazio, e é consequência do desenho: a rotina **declina o centroide de município** (spec 069),
     * então provedor fora do ar não vira dado ruim gravado — vira endereço que volta na próxima
     * janela. Não há falha própria a nomear porque não há meia passada a lamentar.
     */
    failureOutcomes: [],
    job: 'geocoding.backfill',
    /**
     * Uma hora, e o piso aqui é **cortesia com serviço de terceiro**, não afinação nossa: a
     * BrasilAPI é pública e gratuita, e o piso é a frase "isto nunca deve correr mais rápido que
     * isso".
     *
     * ⚠️ Começou na batida de cinco minutos, e estava errado por uma ordem de grandeza — 6.000
     * requisições por hora no pior caso. Não havia pressa que justificasse: a rotina é adiantamento,
     * e o que ela não alcança a sugestão resolve na hora.
     */
    minimumIntervalSeconds: 3_600,
  },
  {
    /**
     * ⚠️ **`deferred` não é falha, e é a distinção que dá teto ao gasto.** Provedor fora do ar ou
     * chave ausente adiam o endereço com a chance paga dele **intacta**; o que o provedor respondeu
     * — não achou, achou sem coordenada, achou o mesmo município — carimba e não volta.
     *
     * Nada aqui, então, é falha do ciclo: a rotina fecha `succeeded` mesmo sem ter melhorado
     * nenhum endereço. Meia passada não existe — cada endereço é uma decisão independente.
     */
    failureOutcomes: [],
    job: 'geocoding.refine',
    /**
     * Uma hora, e aqui o piso **não** é cortesia com serviço gratuito como em `geocoding.backfill`:
     * é dinheiro (ADR-0062). O teto real é `paid_refined_at` — uma chamada por endereço na vida —,
     * e a cadência só decide em quantas janelas a população se dilui.
     */
    minimumIntervalSeconds: 3_600,
  },
  {
    /**
     * Spec 144 T014: a liquidação dos pedidos de WhatsApp. A rotina só pergunta à API — quem decide
     * e fatura é ela —, então a única falha própria é não conseguir perguntar.
     */
    failureOutcomes: ['settlement_request_failed'],
    job: 'whatsapp.command.settle',
    /** A batida: a NFS-e só muda de estado pelo `nfse.status.pull`, e a liquidação só varre. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 145 D19: a prévia da planta que não virou viagem guarda nome de cliente e endereço no
     * `input`, e some em 24 h. A rotina só toca o próprio banco — vocabulário de falha vazio.
     */
    failureOutcomes: [],
    job: 'trip.cargo-layout.purge',
    /** Um dia: o corte é de 24 h, e correr mais fino só encurtaria a retenção em minutos. */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * Spec 150 T406: a janela vencida do limitador de taxa não conta mais nada e só ocupa espaço.
     * A rotina só toca o próprio banco — vocabulário de falha vazio.
     */
    failureOutcomes: [],
    job: 'rate-limit.window.purge',
    /** Uma hora: a tabela cresce a cada envio de e-mail, e a varredura é barata pelo índice. */
    minimumIntervalSeconds: 3_600,
  },
  {
    /**
     * Spec 161 RF21: a foto de ocorrência de galpão tem cinco anos de vida
     * (`stored_objects.retention_until`), e esta rotina apaga bytes e linha juntos quando o prazo
     * vence. Vocabulário de falha vazio — falha de storage vira contador (`failed`), nunca exceção.
     */
    failureOutcomes: [],
    job: 'trip.occurrence-attachment.purge',
    /** Um dia: o corte é de cinco anos, e correr mais fino não muda a retenção real. */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * Achado [3] da revisão de código de 23/09 (spec 179): o pedido de upload da recusa/foto de
     * ocorrência vive `OCCURRENCE_UPLOAD_EXPIRES_IN_SECONDS` (900s) e, sem esta rotina, o `pending`
     * cujo motorista perdeu sinal antes do `confirm` ficava para sempre — e o objeto que ele chegou a
     * subir não tinha dono no bucket. Vocabulário de falha vazio: o que pode dar errado é o
     * imprevisto, e o invólucro já tem nome para ele.
     */
    failureOutcomes: [],
    job: 'trip.occurrence-upload.expire',
    /** A batida: a janela é de minutos (900s + folga), não dias — correr mais devagar deixaria o
     * objeto sem dono no bucket por mais tempo do que a própria janela de upload. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 183 T702c2: o pedido de upload do anexo da conversa vive 900s
     * (`CONVERSATION_UPLOAD_EXPIRES_IN_SECONDS` da API); o que nunca virou anexo de mensagem fica
     * `pending` com o objeto sem dono no bucket, e esta rotina apaga o objeto e marca `expired`.
     * Vocabulário de falha vazio, como a rotina irmã da spec 179.
     */
    failureOutcomes: [],
    job: 'occurrence-conversation.upload.expire',
    /** A batida, pela mesma razão da rotina irmã: a janela é de minutos, não de dias. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 222 RF-B: o canhoto lido por máquina. A rotina só **reporta** o que leu — o veredito é da
     * API (`resolveAutomaticCanhotoReview`) e máquina nunca recusa —, e por isso o vocabulário de
     * falha é o do que impede a leitura, não o do que a leitura concluiu. Falha de infraestrutura
     * volta à fila no ciclo seguinte; só "tentou e não havia código" grava a tentativa.
     */
    failureOutcomes: [
      'object_unavailable',
      'unsupported_media',
      'too_large',
      'decode_timeout',
      'api_unreachable',
    ],
    job: 'trip.canhoto.read',
    /** A batida: o canhoto chega durante o dia e a fila precisa estar curta quando o escritório abre. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 264 (contract.md §5.8): o ciclo só descobre os áudios novos e entrega a transcrição a um executor em
     * processo, fora do ciclo serial. O vocabulário é o do que o ciclo informa, não o do que a transcrição de uma
     * linha concluiu (isso mora em `occurrence_conversation_audio_transcriptions.failure_code`).
     * Sucesso fecha `succeeded`, como toda rotina. `already_running`: o executor está ocupado (não é falha);
     * `runner_lock_expired`: a trava do executor passou da idade máxima e foi solta.
     */
    failureOutcomes: ['already_running', 'runner_lock_expired'],
    job: 'conversation.audio.transcribe',
    /** A batida de cinco minutos: o piso do agendador, a cadência medida na T0.2. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 237 T4.8 (decisão do usuário, 2026-10-06): 90 dias depois de a prévia da carga ficar sem
     * item em aberto, a rotina apaga do bucket a planilha e o MIME bruto do e-mail encaminhado e
     * anula os quatro campos pessoais dos itens. Só toca o próprio banco e o bucket: o imprevisto já
     * tem nome no invólucro, e falha de storage vira contador, nunca exceção.
     */
    failureOutcomes: [],
    job: 'cargo-preview.retention.apply',
    /** Um dia: o corte é de 90 dias, e correr mais fino não muda a retenção real. */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * Spec 248 T2.3: nota importada antes da coluna `recipient_email` só tem o endereço no XML
     * original guardado. A rotina o relê e preenche onde a coluna é nula, sem nunca trocar valor
     * gravado. Só toca o próprio banco e o bucket: falha por nota vira contador, nunca exceção.
     *
     * Nasce **pausada** (a migration a semeia desligada): só roda por disparo manual, com
     * autorização do usuário em produção.
     */
    failureOutcomes: [],
    job: 'nfe.recipient-email.backfill',
    /** Um dia: depois de pausada e retomada, a nota sem e-mail no XML é relida a cada ciclo. */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * Importação de feriados da FeriadosAPI. Nasce pausada de fábrica: sem token, cada janela seria
     * uma chamada recusada. Falha de fornecedor é código estável, nunca texto solto.
     */
    failureOutcomes: [
      'provider_unreachable',
      'provider_unauthorized',
      'malformed_response',
      'credential_unreadable',
    ],
    job: 'holiday.provider.pull',
    /** Uma hora: a cota mensal é o teto real, e o piso de uma hora é cortesia com o fornecedor. */
    minimumIntervalSeconds: 3_600,
  },
  {
    /**
     * Spec 248 T4.4b: a ocorrência que o aviso automático não alcançou (a API caiu depois do commit, o
     * e-mail ainda não estava pronto) é achada por consulta e enviada pela rota do robô, uma vez só
     * pela chave de idempotência. O worker pede, a API decide e grava.
     *
     * Nasce **pausada** (a migration a semeia desligada): só liga com autorização do usuário em produção.
     */
    failureOutcomes: ['api_unreachable', 'api_unauthorized'],
    job: 'occurrence.automatic-mail.sweep',
    /** A batida: o aviso atrasado precisa sair enquanto a contratante ainda espera por ele. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 248 T4.10: o retorno da contratante que venceu passa a `overdue` e a operação é alertada a cada
     * intervalo, até o teto. O worker faz tudo (transição por `alert_count`, evento e aviso no sino); a
     * falha de entrega do aviso é o único desfecho próprio.
     *
     * Nasce **pausada** (a migration a semeia desligada): só liga com autorização do usuário em produção.
     */
    failureOutcomes: ['notification_failed'],
    job: 'occurrence.contractor-reply.alert',
    /** A batida: o intervalo do tipo é de minutos, e o piso do relógio já é cinco. */
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 299 T1.2: o lembrete ao motorista na hora certa; o worker pede a cada batida, a API decide e envia.
     * Nasce **pausada** (a migration a semeia desligada).
     */
    failureOutcomes: ['api_unreachable'],
    job: 'driver.stop-reminder.dispatch',
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 319 T7: devolve ao bot a conversa do WhatsApp que o atendente deixou vencer. A guarda já trata o prazo
     * vencido como bot na leitura; o ciclo só grava a devolução (`release_reason = 'expired'`) para a caixa e a
     * auditoria. Toca só o próprio banco. Nasce **pausada** (a migration a semeia desligada).
     */
    failureOutcomes: [],
    job: 'whatsapp-inbox.chat.expire',
    minimumIntervalSeconds: JOB_TICK_INTERVAL_SECONDS,
  },
  {
    /**
     * Spec 325 T1.5 (RF4): gera as ocorrências das contas fixas ativas (mês corrente + 3), por empresa, e só toca o
     * próprio banco — idempotente pela chave `(conta, competência, slot)`. Nasce **pausada** (a migration a semeia
     * desligada).
     */
    failureOutcomes: [],
    job: 'company-expense.occurrence.generate',
    /** Um dia: a janela é de quatro meses, e correr mais fino não gera nada que o ciclo anterior não gerou. */
    minimumIntervalSeconds: 86_400,
  },
  {
    /**
     * Spec 325 T7.4 (RF25, RF28): avisa as contas a vencer, no dia e vencidas, por empresa (um aviso por ocorrência,
     * responsável, dia e tipo). Corre de hora em hora porque o aviso só sai a partir da hora configurada da empresa; o
     * registro de enviado a torna idempotente. Nasce **pausada** (a migration a semeia desligada).
     */
    failureOutcomes: [],
    job: 'company-expense.reminder.send',
    minimumIntervalSeconds: 3_600,
  },
  {
    /**
     * Spec 339 T4 (e 340): entrega os avisos do pedido de coleta (e-mail e WhatsApp) a partir da caixa de saída
     * `pickup_request_notifications`, expira o pedido sem decisão e marca o alerta de "sem resposta". Em lote, com
     * tentativas, para que uma rajada de pedidos não prenda a API. Nasce **pausada** (a migration a semeia desligada).
     */
    failureOutcomes: [],
    job: 'pickup-request.notify',
    minimumIntervalSeconds: 300,
  },
  {
    /**
     * Spec 354 T4.8 (A7): a pergunta do portal já tratada (respondida, automática ou descartada) é apagada 180 dias depois
     * de tratada: o texto é conteúdo do cliente. A rotina só toca o próprio banco — vocabulário de falha vazio.
     */
    failureOutcomes: [],
    job: 'contractor-assistant-question.purge',
    /** Um dia: o corte é de 180 dias, e correr mais fino não muda a retenção real. */
    minimumIntervalSeconds: 86_400,
  },
] as const

export type JobCatalogEntry = (typeof JOB_CATALOG)[number]
export type ScheduledJob = JobCatalogEntry['job']
export type JobFailureOutcome = JobCatalogEntry['failureOutcomes'][number]
export type JobOutcome = JobWrapperOutcome | JobFailureOutcome

export const SCHEDULED_JOBS: readonly ScheduledJob[] = JOB_CATALOG.map((entry) => entry.job)

/** Nomeada porque o disparo manual da tela de usuários a endereça por extenso. */
export const IDENTITY_DOCUMENT_BACKFILL_JOB: ScheduledJob = 'identity.document.backfill'

export const SCHEDULED_JOB_MAX_LENGTH = 40

/** Origem da execução: o ciclo que venceu, ou o operador que apertou o botão antes da hora. */
export const JOB_EXECUTION_ORIGINS = ['schedule', 'manual'] as const
export type JobExecutionOrigin = (typeof JOB_EXECUTION_ORIGINS)[number]

export const JOB_EXECUTION_ORIGIN_MAX_LENGTH = 10
export const JOB_OUTCOME_MAX_LENGTH = 40

/**
 * Origem da pausa: `system` é a que a migration grava para a rotina que nasce desligada, sem
 * usuário a quem atribuir — `user` é a que o botão de ligar/desligar grava, com autor. Não é o
 * mesmo vocabulário de `JOB_EXECUTION_ORIGINS` (aquele é de quem *dispara o ciclo*; este é de quem
 * *desligou a rotina*), então não compartilham a constante.
 */
export const JOB_PAUSE_ORIGINS = ['system', 'user'] as const
export type JobPauseOrigin = (typeof JOB_PAUSE_ORIGINS)[number]

export const JOB_PAUSE_ORIGIN_MAX_LENGTH = 6

function indexByJob<TValue>(
  select: (entry: JobCatalogEntry) => TValue,
): Record<ScheduledJob, TValue> {
  const indexed = {} as Record<ScheduledJob, TValue>
  for (const entry of JOB_CATALOG) indexed[entry.job] = select(entry)
  return indexed
}

export const JOB_MINIMUM_INTERVAL_SECONDS: Record<ScheduledJob, number> = indexByJob(
  (entry) => entry.minimumIntervalSeconds,
)

export const JOB_FAILURE_OUTCOMES: Record<ScheduledJob, readonly JobFailureOutcome[]> = indexByJob(
  (entry) => entry.failureOutcomes,
)

export const JOB_OUTCOMES: Record<ScheduledJob, readonly JobOutcome[]> = indexByJob((entry) => [
  ...JOB_WRAPPER_OUTCOMES,
  ...entry.failureOutcomes,
])

export function isScheduledJob(value: unknown): value is ScheduledJob {
  return typeof value === 'string' && value in JOB_MINIMUM_INTERVAL_SECONDS
}

type IsJobOutcomeParams = {
  readonly job: ScheduledJob
  readonly outcome: string
}

/** O código é da rotina: `malformed_response` numa coleta de preço não diria nada ao operador. */
export function isJobOutcome({ job, outcome }: IsJobOutcomeParams): boolean {
  return JOB_OUTCOMES[job].includes(outcome as JobOutcome)
}
