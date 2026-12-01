/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T3 (D3): o modelo do e-mail que leva o XML da NF-e ao cliente de entrega vive no módulo de notificação
 * (Notificações, editável sem deploy), chave `nfe.xml-cliente`, canal e-mail, pt-BR, com lista fechada de variáveis.
 * O arquivo-fonte é `nfe-xml-mail-templates/xml-cliente.html`, publicado por `scripts/occurrence-mail-templates-publish.ts`.
 * Nenhuma variável de HTML do sistema: o cabeçalho é texto (`transportadora`). CPF, telefone do motorista e link de
 * rastreio **nunca** entram (D3).
 */

/** O prefixo das chaves da NF-e no módulo de notificação; a chave é `nfe.<arquivo>`. */
export const NFE_XML_TEMPLATE_KEY_PREFIX = 'nfe.'

export const NFE_XML_CLIENT_TEMPLATE_KEY = 'nfe.xml-cliente'

export type NfeXmlMailVariable = {
  readonly description: string
  readonly name: string
}

/** Todas de texto: entram escapadas no HTML. */
export const NFE_XML_CLIENT_TEMPLATE_VARIABLES: readonly NfeXmlMailVariable[] = [
  { description: 'Número da NF-e, como na nota.', name: 'nota' },
  { description: 'Nome do emitente da nota (participante `emitter`).', name: 'emitente' },
  { description: 'Primeiro nome do motorista que entregou.', name: 'motorista' },
  { description: 'Data da entrega, "01/12/2026".', name: 'data' },
  { description: 'Valor total da nota, "R$ 8.420,00".', name: 'valor' },
  { description: 'Chave de acesso, 44 dígitos.', name: 'chaveAcesso' },
  { description: 'Nome de exibição da transportadora.', name: 'transportadora' },
  { description: 'E-mail ou telefone do escritório para dúvidas.', name: 'contatoEscritorio' },
]

/** Sem HTML do sistema neste modelo. */
export const NFE_XML_CLIENT_SYSTEM_HTML_VARIABLES: readonly string[] = []
