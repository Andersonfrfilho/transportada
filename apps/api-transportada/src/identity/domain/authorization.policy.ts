/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyRole } from '../../database/database.schema'

export const TRANSPORTADA_PERMISSIONS = Object.freeze([
  'companies.manage',
  'users.manage',
  /**
   * Ver o contato e o documento sem máscara é permissão própria, separada de administrar usuários:
   * quem convida, suspende e troca papéis não precisa ler o CPF de todo mundo para fazer isso. Toda
   * revelação grava trilha de auditoria (`security.md` §10) — é acesso a dado pessoal, com nome.
   */
  'users.reveal',
  /**
   * Criar grupo, mexer no que ele concede e atribuí-lo a alguém. Separada de `users.manage` porque
   * administrar pessoas não é o mesmo que redesenhar o que elas alcançam — e porque esta permissão
   * concede permissão: quem a tem pode se auto-promover, e é a trilha de auditoria que responde por
   * isso (decisão registrada, `security.md` §10).
   */
  'groups.manage',
  'invoices.import',
  'invoices.read',
  'batches.create',
  'batches.approve',
  'freight.simulate',
  'cte.manage',
  'cte.submit',
  'cte.issue',
  'cte.cancel',
  'cte.read',
  'billing.create',
  'billing.cancel',
  'billing.read',
  'settings.manage',
  'operations.read',
  /**
   * Spec 072: disparar rotina é **ação**, não leitura — e ela gasta cota de terceiro
   * (`geocoding.backfill` fala com a BrasilAPI, `fuel.price.pull` com a ANP). Só o `admin` a recebe:
   * quem acompanha a operação continua com `operations.read`, que não aperta nada.
   */
  'operations.run',
  'audit.read',
  'view-preferences.manage',
  // Consultar CEP serve três formulários com permissões diferentes, e a política de rota admite
  // uma só — daí a permissão própria, dada a quem já escreve endereço em alguma dessas telas
  'addresses.read',
  'fleet.read',
  'fleet.manage',
  /**
   * Spec 091 D3: abrir o documento do motorista (CNH, RG, comprovante de endereço) é permissão
   * própria, no molde de `users.reveal`. `fleet.manage` anexa e substitui; quem cuida da frota não
   * baixa a CNH de todo motorista só por ter ganhado aquela permissão para outra finalidade.
   * Toda abertura grava trilha de auditoria (`security.md` §10).
   */
  'fleet.reveal',
  'mdfe.read',
  'mdfe.manage',
  'mdfe.issue',
  'mdfe.close',
  'mdfe.cancel',
  'nfse.manage',
  'nfse.issue',
  'nfse.cancel',
  'nfse.read',
  'trip.read',
  'trip.manage',
  'trip.report',
  /**
   * ADR-0067: o escritório dá baixa **em nome do motorista**, com permissão própria. `trip.manage`
   * não serve porque o separador a tem e não reporta entrega; `trip.report` não serve porque abre as
   * rotas `/me` do motorista a quem não dirige.
   */
  'trip.report-on-behalf',
  /**
   * Spec 061 D4: dinheiro tem permissão própria. Quem monta a viagem não precisa saber a margem, e
   * o valor pago ao motorista é dado sensível para o próprio motorista — que tem `trip.read`.
   */
  'trip.financials',
  /**
   * ADR-0081 §6: a coordenada de cada toque é para quem gere a frota. `finance` e `separator` leem a
   * linha do tempo (`fleet.read` ou `trip.report-on-behalf`) mas recebem `location: null`.
   */
  'trip.event-location',
  /**
   * ADR-0047 §4: escopo enumerado, e ele é de **uma rota**. O serviço não recebe `mdfe.manage` —
   * que também descarta manifesto —, e sim a permissão criada para o gatilho automático.
   */
  'mdfe.auto-issue',
  /**
   * Spec 144 T014: a liquidação do pedido de WhatsApp, pela mesma régua da ADR-0047 §4 — uma rota
   * só, do serviço. Quem fatura é a API em nome de quem confirmou, depois de revalidá-lo; o serviço
   * não recebe `billing.create`, senão faturaria qualquer CT-e de qualquer empresa.
   */
  'whatsapp.settle',
  /**
   * Spec 222 / ADR-0092 §2: a leitura automática do canhoto, também do **serviço** e de uma rota só.
   * O robô reporta o que leu e o servidor decide; ele não recebe `trip.manage`, que lhe daria
   * separar, carregar e cancelar viagem. Sufixo `-review` porque `.read` significa ver no catálogo.
   */
  'trip.canhoto-auto-review',
  /**
   * Spec 299: a entrega do lembrete vencido ao motorista, também do **serviço** e de uma rota só. O robô só marca o
   * relógio e a API decide e envia; ele não recebe `trip.manage`, que lhe daria separar, carregar e cancelar viagem.
   */
  'trip.stop-reminder-dispatch',
  /**
   * Spec 248 T4.4b: o aviso automático da ocorrência à contratante, também do **serviço** e de uma rota
   * só. O robô pede o envio e o servidor decide e grava; ele não recebe `trip.manage`.
   */
  'occurrence.automatic-mail',
  /**
   * Spec 295 Fase 4: o rosto extraído da CNH vira foto de perfil, também do **serviço** e de uma rota só.
   * O robô entrega a imagem; a API resolve o usuário pelo anexo e decide se aplica.
   */
  'driver.cnh-picture',
  /**
   * Spec 085 G005: medir a caixa de papelão é trabalho de galpão, e tem permissão própria.
   * `settings.manage` entregaria de carona o preço do combustível, a tabela de frete e a credencial
   * da prefeitura — quem confere caixa não administra nada disso.
   */
  'cargo.measure',
  /** ADR-0050: o contratante acompanha a entrega das notas amarradas à conta dele. */
  'deliveries.track',
  /**
   * Spec 339: pedir coleta/entrega pelo portal. Permissão própria — acompanhar a carga (`deliveries.track`)
   * não dá direito de abrir pedido no nome da transportadora.
   */
  'pickup.request',
  /** Spec 339: decidir o pedido (aceitar, recusar) e encaixar numa viagem é do escritório. */
  'pickup.manage',
  /** ADR-0050 §6: decidir repasse é dinheiro, e não sai de carona com acompanhar entrega. */
  'charges.decide',
  /**
   * Spec 164 T6: tratar a tratativa da ocorrência (revisar, devolver ao galpão, enviar ao
   * contratante, fechar, cancelar) é decisão do escritório — nunca do separador, que só monta a
   * viagem, nem do motorista/agregado, que só reportam campo.
   */
  'occurrences.resolve',
  /**
   * Spec 164 T9: o contratante decide a tratativa que chegou até ele — nunca por consequência de
   * `occurrences.resolve` (interno) nem de `deliveries.track` (só acompanha). Papel único:
   * `contractor`; nenhum papel interno recebe esta permissão.
   */
  'occurrences.decide',
  /**
   * Spec 262 / ADR-0102 D6: a chave da FeriadosAPI e o orçamento mensal são da INSTALAÇÃO, não de uma empresa.
   * `settings.manage` concedido por grupo (para cadastrar feriado, por exemplo) não leva a chave de carona
   * (mesmo raciocínio do `cargo.measure`). Só o `company-admin`, que controla os grupos; ler segue `settings.manage`.
   */
  'holiday-import.configure',
  /**
   * Spec 325 RF7 / ADR-0115: as contas da empresa (aluguel, salário, pagamento de motorista/agregado) são dinheiro da
   * empresa inteira, com permissão própria. Não sai de carona com `trip.financials` (margem da viagem) nem com
   * `billing.read` (o que a empresa cobra): quem fatura não precisa ver o salário de ninguém. Ler e escrever separados,
   * para um grupo poder dar só a consulta. Só o `company-admin` recebe (spec 325, dúvida 4); concedível por grupo.
   */
  'expenses.read',
  'expenses.manage',
  /**
   * O acumulado de resultados da empresa (margem por veículo, cliente e agregado — `GET /financial-results`) é do
   * administrador. `trip.financials` não basta: ela segue com `finance` e `operator` para ver custo e receita de UMA
   * viagem, mas o resultado da empresa inteira não sai de carona com ela. Só o `company-admin` recebe; concedível por grupo.
   */
  'financial-results.read',
  /**
   * Conectar o WhatsApp (ver o estado da sessão, gerar o QR e reconectar) é permissão própria: o pessoal da
   * operação reconecta a sessão sem receber `settings.manage`, que leva junto frete, combustível e credenciais.
   * Desconectar, trocar credencial e provisionar seguem em `settings.manage`. Não cobre o vínculo de grupos
   * (`fleet.manage` no motorista, `settings.manage` na contratante). Concedível por grupo.
   */
  'whatsapp.connect',
  /**
   * Spec 354 A5: responder, marcar como automática e descartar as perguntas que o assistente do portal não soube
   * responder. A pergunta é conteúdo do cliente: não sai de carona com `settings.manage`. Só o `company-admin`
   * recebe; concedível por grupo.
   */
  'portal-questions.answer',
] as const)

export type TransportadaPermission = (typeof TRANSPORTADA_PERMISSIONS)[number]
export type CompanyPermission = Exclude<TransportadaPermission, 'companies.manage'>

export const COMPANY_ROLE_PERMISSIONS = Object.freeze({
  // Instalação dedicada: o company-admin é o dono do ambiente e precisa dar entrada em nota,
  // faturar e emitir a nota de serviço do que faturou — só o finance tinha billing.create, e o
  // finance nem enxerga a lista de CT-e
  'company-admin': Object.freeze([
    // Decisão do dono (03/12/2026), revendo a ADR-0050 só para o admin: ele abre o portal do
    // contratante e, sem vínculo, vê as notas de todos (o que já lê em `invoices.read`).
    'deliveries.track',
    'users.manage',
    'users.reveal',
    'groups.manage',
    'invoices.import',
    'invoices.read',
    'cte.manage',
    'cte.submit',
    'cte.read',
    'billing.create',
    'billing.cancel',
    'billing.read',
    'settings.manage',
    'operations.read',
    'operations.run',
    'audit.read',
    'view-preferences.manage',
    'addresses.read',
    'fleet.read',
    'trip.event-location',
    'fleet.manage',
    'fleet.reveal',
    'mdfe.read',
    'mdfe.manage',
    'nfse.manage',
    'nfse.issue',
    'nfse.cancel',
    'nfse.read',
    'trip.manage',
    'trip.report-on-behalf',
    'trip.financials',
    'cargo.measure',
    'pickup.manage',
    'occurrences.resolve',
    'holiday-import.configure',
    'expenses.read',
    'expenses.manage',
    'financial-results.read',
    'whatsapp.connect',
    'portal-questions.answer',
  ]),
  finance: Object.freeze([
    'cte.read',
    // ADR-0067: o canhoto às vezes chega junto da cobrança, e quem cobra dá a baixa
    'trip.report-on-behalf',
    'trip.financials',
    'billing.create',
    'billing.cancel',
    'billing.read',
    'operations.read',
    'view-preferences.manage',
    'nfse.read',
    'occurrences.resolve',
  ]),
  fiscal: Object.freeze([
    'invoices.import',
    'invoices.read',
    'batches.create',
    'batches.approve',
    'freight.simulate',
    'cte.manage',
    'cte.submit',
    'cte.issue',
    'cte.cancel',
    'cte.read',
    'operations.read',
    'view-preferences.manage',
    'addresses.read',
    'fleet.read',
    'trip.event-location',
    'mdfe.read',
    'mdfe.manage',
    'mdfe.issue',
    'mdfe.close',
    'mdfe.cancel',
    'nfse.manage',
    'nfse.issue',
    'nfse.cancel',
    'nfse.read',
  ]),
  operator: Object.freeze([
    'invoices.import',
    'invoices.read',
    'batches.create',
    'freight.simulate',
    'cte.manage',
    'cte.submit',
    'cte.read',
    'operations.read',
    'view-preferences.manage',
    'addresses.read',
    'fleet.read',
    'trip.event-location',
    'fleet.manage',
    'mdfe.read',
    'mdfe.manage',
    'nfse.manage',
    'nfse.read',
    'trip.manage',
    'trip.report-on-behalf',
    /**
     * ADR-0049 §6, **emendada**: `trip.financials` voltou para o `operator`.
     *
     * A exclusão original protegia o pagamento do agregado de quem monta a viagem. A operação real
     * desfez a premissa: quem monta o roteiro é o **atendente**, e ele decide se a viagem vale a
     * pena — decisão que precisa do custo e da receita lado a lado, não só da receita. Sem o número
     * ele montava no escuro e o custo só aparecia para quem não escolhe a carga.
     *
     * ⚠️ O `separator` **continua fora**, e é ele que a exclusão original realmente descrevia: o
     * separador trabalha no barracão, ao lado dos motoristas, e não escolhe carga nenhuma.
     */
    'trip.financials',
    'cargo.measure',
    'pickup.manage',
    'occurrences.resolve',
    'whatsapp.connect',
  ]),
  viewer: Object.freeze([
    'invoices.read',
    'cte.read',
    'operations.read',
    'view-preferences.manage',
    'fleet.read',
    'trip.event-location',
    'mdfe.read',
    'nfse.read',
  ]),
  // O motorista é papel de campo: só a própria viagem, nada de nota, CT-e, faturamento ou frota
  driver: Object.freeze(['trip.read', 'trip.report']),
  // O agregado dirige o veículo dele; o motorista, o dele ou o da empresa. Na tela isso muda
  // que campo o cadastro exige, não o que a conta pode ler — daí o mesmo par de permissões.
  aggregate: Object.freeze(['trip.read', 'trip.report']),
  // O separador monta a viagem do celular: lê a nota que bipa, lê a frota para escolher veículo e
  // motorista, e escreve a viagem. Ele não cadastra frota, não fatura e não emite documento fiscal
  // — e não reporta entrega, que é do campo, nem em nome do motorista (ADR-0067).
  separator: Object.freeze([
    'invoices.read',
    'fleet.read',
    'trip.read',
    'trip.manage',
    'cargo.measure',
  ]),
  // Spec 235 D7: o ajudante acompanha a viagem; não reporta entrega nem comprovante (`trip.report`).
  helper: Object.freeze(['trip.read']),
  /**
   * ADR-0050: o contratante lê **a entrega**, e só a das notas dos documentos dele — o recorte não
   * vem do papel, vem do vínculo, e é o repositório que o aplica. Nada de frota, faturamento ou
   * documento fiscal: quem paga o frete acompanha a carga, não administra a transportadora.
   */
  contractor: Object.freeze([
    'deliveries.track',
    'charges.decide',
    'occurrences.decide',
    'pickup.request',
  ]),
  /**
   * ADR-0047 §4: **uma permissão, e só ela.** O token do serviço é cross-tenant — ele alcança toda
   * empresa onde exista a membership sintética —, e é por isso que o escopo não pode ser generoso.
   * Nada de leitura de nota, de frota ou de faturamento: o worker só precisa pedir o manifesto que
   * a viagem já está pronta para ter.
   */
  automation: Object.freeze([
    'mdfe.auto-issue',
    'whatsapp.settle',
    'trip.canhoto-auto-review',
    'trip.stop-reminder-dispatch',
    'occurrence.automatic-mail',
  ]),
  /** Spec 295: a credencial da foto da CNH alcança só esta rota; ela não herda nada do `automation`. */
  'cnh-picture-service': Object.freeze(['driver.cnh-picture']),
} satisfies Readonly<Record<CompanyRole, readonly CompanyPermission[]>>)

export type CompanyAuthorizationPolicy = {
  readonly permission: CompanyPermission
  readonly scope: 'company'
}

export type PlatformAuthorizationPolicy = {
  readonly permission: 'companies.manage'
  readonly scope: 'platform'
}

/**
 * Rota da própria pessoa que serve a qualquer papel (spec 144: o número de WhatsApp). A membership
 * ativa já foi exigida pelo tenant-context antes de a política ser lida; aqui só se recusa o escopo
 * de plataforma. Não é carona: a rota só alcança dado do próprio usuário.
 */
export type MembershipAuthorizationPolicy = {
  readonly membership: 'active'
  /** Nenhuma permissão: quem lê `policy.permission` numa lista de rotas recebe `undefined`. */
  readonly permission?: never
  readonly scope: 'company'
}

/**
 * Spec 156 D11 (ADR-0067): "qualquer uma de". Só em leitura — o roteador recusa no boot em outro
 * método — e só onde a decisão está escrita. Pelo menos duas: com uma, é `CompanyAuthorizationPolicy`.
 */
export type CompanyAnyPermissionPolicy = {
  readonly anyPermission: readonly [CompanyPermission, CompanyPermission, ...CompanyPermission[]]
  /** Sem permissão única: quem lê `policy.permission` numa lista de rotas recebe `undefined`. */
  readonly permission?: never
  readonly scope: 'company'
}

export type RouteAuthorizationPolicy =
  | CompanyAuthorizationPolicy
  | CompanyAnyPermissionPolicy
  | MembershipAuthorizationPolicy
  | PlatformAuthorizationPolicy

export type GrantsAnyPermissionParams = {
  readonly granted: ReadonlySet<CompanyPermission>
  readonly required: readonly CompanyPermission[]
}

export function grantsAnyPermission({ granted, required }: GrantsAnyPermissionParams): boolean {
  return required.some((permission) => granted.has(permission))
}

export type CompanyPermissionSources = {
  /** Concedidas por grupo da empresa ou direto à pessoa. Nome fora do catálogo é ignorado. */
  readonly granted?: readonly string[]
  readonly roles: readonly CompanyRole[]
}

/**
 * O efetivo de alguém é a **união** de três origens: os papéis do catálogo, os grupos que a empresa
 * criou, e a permissão concedida direto à pessoa. Nenhuma tira o que a outra deu — somar é o que
 * torna o grupo uma camada a mais em vez de um segundo modelo de autorização.
 *
 * Nome que não está no catálogo é ignorado, não recusado: a coluna de permissão não tem CHECK, e uma
 * linha antiga com nome de permissão removida derrubaria o login de quem a tivesse. Ignorar mantém a
 * pessoa entrando com o que ainda existe.
 *
 * `companies.manage` nunca entra, venha de onde vier: ela é de plataforma, e conceder por grupo
 * seria o caminho mais silencioso para alguém alcançar o que a instalação dedicada não tem. Pela
 * mesma razão a permissão de serviço só chega pelo papel, nunca por `granted`.
 */
export function resolveCompanyPermissions(
  input: CompanyPermissionSources | readonly CompanyRole[],
): ReadonlySet<CompanyPermission> {
  const sources: CompanyPermissionSources = Array.isArray(input)
    ? { roles: input as readonly CompanyRole[] }
    : (input as CompanyPermissionSources)
  const granted = new Set<CompanyPermission>()
  for (const role of sources.roles) {
    for (const permission of COMPANY_ROLE_PERMISSIONS[role]) {
      granted.add(permission)
    }
  }
  for (const permission of sources.granted ?? []) {
    if (isGrantablePermission(permission)) granted.add(permission)
  }

  const ordered = TRANSPORTADA_PERMISSIONS.filter(
    (permission): permission is CompanyPermission =>
      permission !== 'companies.manage' && granted.has(permission),
  )
  return createReadonlySet(ordered)
}

export function isCompanyPermission(value: string): value is CompanyPermission {
  return value !== 'companies.manage' && TRANSPORTADA_PERMISSIONS.some((entry) => entry === value)
}

/**
 * Spec 144 T014b: permissão de **máquina** — só o papel de serviço (`automation`) a recebe. Grupo e
 * concessão avulsa a recusam na escrita, e a linha já gravada é ignorada na resolução: quem tem
 * `groups.manage` não concede a si mesmo a liquidação de pedido alheio nem a emissão de MDF-e.
 */
export const SERVICE_ONLY_PERMISSIONS = [
  'mdfe.auto-issue',
  'whatsapp.settle',
  'trip.canhoto-auto-review',
  'trip.stop-reminder-dispatch',
  'occurrence.automatic-mail',
  'driver.cnh-picture',
] as const

/** O que grupo e concessão avulsa podem dar: permissão da empresa, e não de serviço. */
export function isGrantablePermission(value: string): value is CompanyPermission {
  return isCompanyPermission(value) && !SERVICE_ONLY_PERMISSIONS.some((entry) => entry === value)
}

function createReadonlySet<TValue>(values: readonly TValue[]): ReadonlySet<TValue> {
  const internal = new Set(values)
  const methods = new Set<PropertyKey>([
    'difference',
    'entries',
    'has',
    'intersection',
    'isDisjointFrom',
    'isSubsetOf',
    'isSupersetOf',
    'keys',
    'symmetricDifference',
    'union',
    'values',
    Symbol.iterator,
  ])
  const view = new Proxy(internal, {
    get(target, property) {
      if (property === 'forEach') {
        return (
          callback: (value: TValue, value2: TValue, set: ReadonlySet<TValue>) => void,
          thisArg?: unknown,
        ): void => {
          internal.forEach((value) =>
            callback.call(thisArg, value, value, view as ReadonlySet<TValue>),
          )
        }
      }
      if (property === 'size') {
        return internal.size
      }
      if (!methods.has(property)) {
        return undefined
      }

      const value: unknown = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
    has(_target, property) {
      return property === 'forEach' || property === 'size' || methods.has(property)
    },
  })

  return Object.freeze(view) as ReadonlySet<TValue>
}
