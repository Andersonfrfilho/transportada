/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { JSX } from 'react'

import { cn } from '@/lib/utils'

import styles from './icon.module.css'

export type IconName =
  | 'add'
  | 'alert'
  | 'arrow-down'
  | 'arrow-up'
  | 'calendar'
  | 'camera'
  | 'speed-camera'
  | 'contrast'
  | 'minus'
  | 'target'
  | 'check'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-up'
  | 'clipboard-list'
  | 'clock'
  | 'close'
  | 'columns'
  | 'copy'
  | 'cost-down'
  | 'document'
  | 'download'
  | 'edit'
  | 'export'
  | 'eye'
  | 'eyeOff'
  | 'eye-off'
  | 'filter'
  | 'filter-clear'
  | 'grip'
  | 'image'
  | 'info'
  | 'invoice'
  | 'link'
  | 'logout'
  | 'menu'
  | 'message'
  | 'microphone'
  | 'money'
  | 'package'
  | 'page-first'
  | 'page-last'
  | 'page-next'
  | 'page-previous'
  | 'power'
  | 'refresh'
  | 'remove'
  | 'save'
  | 'search'
  | 'send'
  | 'shield'
  | 'speed'
  | 'sort'
  | 'spinner'
  | 'stop'
  | 'sun'
  | 'moon'
  | 'trash'
  | 'truck'
  | 'map-pin'
  | 'map-pin-off'
  | 'organization'
  | 'vehicle-motorcycle'
  | 'vehicle-car'
  | 'vehicle-utility'
  | 'vehicle-van'
  | 'vehicle-vuc'
  | 'vehicle-three-quarter'
  | 'vehicle-toco'
  | 'vehicle-truck'
  | 'vehicle-tractor-unit'
  | 'vehicle-other'
  | 'upload'
  | 'workspace-billing'
  | 'workspace-cargo-receiving'
  | 'workspace-company-settings'
  | 'workspace-cte-batch'
  | 'workspace-cte-profiles'
  | 'workspace-delivery-clients'
  | 'workspace-driver-trip'
  | 'workspace-extra-charges'
  | 'workspace-reimbursements'
  | 'workspace-expenses'
  | 'workspace-trip-financials'
  | 'workspace-fleet'
  | 'workspace-freight'
  | 'workspace-freight-quote'
  | 'workspace-pickup-requests'
  | 'workspace-portal-questions'
  | 'workspace-mdfe-manifest'
  | 'workspace-nfe'
  | 'workspace-nfse-invoice'
  | 'workspace-notification'
  | 'workspace-operations'
  | 'workspace-pendencias'
  | 'workspace-trip'
  | 'workspace-trip-occurrences'
  | 'workspace-access-profiles'
  | 'workspace-users'

export type IconSize = 'md' | 'sm'

export type IconProps = {
  readonly className?: string
  readonly name: IconName
  readonly size?: IconSize
}

/** Traçados de 24×24, sem preenchimento: a cor vem do botão que hospeda o ícone. */
export const ICON_PATHS: Readonly<Record<IconName, readonly string[]>> = {
  add: ['M12 5v14', 'M5 12h14'],
  /** Afastar o mapa. É o "menos" do par com `add`, e por isso tem o mesmo traço horizontal. */
  minus: ['M5 12h14'],
  /** Meio círculo cheio: o símbolo de contraste, para alternar a leitura do mapa. */
  contrast: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 3v18a9 9 0 0 0 0-18z'],
  alert: ['M12 3.5 2.7 19.5h18.6L12 3.5z', 'M12 10v4', 'M12 17h.01'],
  'arrow-down': ['M12 4v14', 'M6 12l6 6 6-6'],
  'arrow-up': ['M12 20V6', 'M6 12l6-6 6 6'],
  /** Recentrar o mapa: a mira que devolve o enquadramento de quem se perdeu arrastando. */
  target: ['M12 3v3', 'M12 18v3', 'M3 12h3', 'M18 12h3', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
  calendar: ['M8 3v4', 'M16 3v4', 'M4 7h16v14H4z', 'M4 11h16'],
  camera: ['M4 8h4l2-3h4l2 3h4v11H4z', 'M12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'],
  /** Radar de velocidade: a frente do carro e as ondas que o medem. */
  'speed-camera': [
    'M10.9 9.5a7 7 0 0 0 0 7',
    'M7.9 7.75a10.5 10.5 0 0 0 0 10.5',
    'M4.9 6a14 14 0 0 0 0 14',
    'M13 17.5V13l1.6-4h5.8l1.6 4v4.5Z',
    'M13 13h9',
    'M14.6 17.5v1.5',
    'M20.4 17.5v1.5',
  ],
  check: ['M5 13l4 4L19 7'],
  /** Círculo com o i: a ajuda do campo, que abre num tooltip ao lado do rótulo. */
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v6', 'M12 7.5h.01'],
  'chevron-down': ['M6 9l6 6 6-6'],
  'chevron-left': ['M15 18l-6-6 6-6'],
  'chevron-right': ['M9 18l6-6-6-6'],
  'chevron-up': ['M6 15l6-6 6 6'],
  /** Prancheta com a lista: a contagem de notas do romaneio, ao lado do número. */
  'clipboard-list': ['M6 4h12v17H6z', 'M9 3h6v3H9z', 'M9 10h6', 'M9 14h4'],
  /** Relógio: o tempo que o roteiro leva, ao lado do número que o diz. */
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  columns: ['M4 5h16v14H4z', 'M10 5v14', 'M15 5v14'],
  copy: ['M9 9h11v11H9z', 'M15 9V4H4v11h5'],
  /** Moeda com seta para baixo: o objetivo "gastar menos", não um valor (esse é o `workspace-billing`). */
  'cost-down': [
    'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
    'M10 5.5v9',
    'M12.3 7.5c-.5-.6-1.3-1-2.3-1-1.2 0-2.1.6-2.1 1.5s.9 1.3 2.1 1.6c1.2.3 2.1.7 2.1 1.7s-.9 1.6-2.1 1.6c-1 0-1.9-.4-2.4-1.1',
    'M19 13v8',
    'M16 18l3 3 3-3',
  ],
  document: ['M13 3H6v18h12V8z', 'M13 3v5h5', 'M9 13h6', 'M9 17h6'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  edit: ['M4 20h4L20 8l-4-4L4 16z', 'M14 6l4 4'],
  export: ['M12 15V4', 'M8 8l4-4 4 4', 'M5 20h14'],
  eye: ['M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  eyeOff: ['M2 12s3.6-6 10-6c1.6 0 3 .4 4.2 1M22 12s-3.6 6-10 6c-1.6 0-3-.4-4.2-1', 'M3 3l18 18'],
  'eye-off': [
    'M3 3l18 18',
    'M10.6 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.8',
    'M6.4 7.5A16.8 16.8 0 0 0 2 11s3.6 6 10 6a9.5 9.5 0 0 0 3.6-.7',
  ],
  filter: ['M4 5h16l-6 7v6l-4 2v-8L4 5z'],
  'filter-clear': ['M4 5h16l-6 7v6l-4 2v-8L4 5z', 'M15 15l5 5', 'M20 15l-5 5'],
  grip: ['M9 6h.01', 'M9 12h.01', 'M9 18h.01', 'M15 6h.01', 'M15 12h.01', 'M15 18h.01'],
  image: ['M4 5h16v14H4z', 'M4 16l4.5-4.5 3 3L15 11l5 5', 'M9.4 9.4a1 1 0 1 1-2 0 1 1 0 0 1 2 0z'],
  invoice: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6'],
  link: [
    'M9 15l6-6',
    'M13 5.5 15 3.5a3.5 3.5 0 0 1 5 5L18 10.5',
    'M11 18.5 9 20.5a3.5 3.5 0 0 1-5-5L6 13.5',
  ],
  logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 16l4-4-4-4', 'M14 12H4'],
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
  /** Balão de conversa, com a ponta que aponta para quem fala: o vínculo de WhatsApp do perfil. */
  message: ['M4 5h16v11H9l-4 4v-4H4V5z'],
  money: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    'M12 7v10',
    'M15 9.5c-.7-1-1.7-1.5-3-1.5-1.7 0-3 1-.8 3 1.7 0 3 .8 3 2.5s-1.3 3-3 3c-1.3 0-2.3-.5-3-1.5',
  ],
  package: ['M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z', 'M3 7.5l9 4.5 9-4.5', 'M12 12v9'],
  'page-first': ['M17 6l-6 6 6 6', 'M7 6v12'],
  'page-last': ['M7 6l6 6-6 6', 'M17 6v12'],
  'page-next': ['M10 6l6 6-6 6'],
  'page-previous': ['M14 6l-6 6 6 6'],
  power: ['M12 4v8', 'M7.5 7a7 7 0 1 0 9 0'],
  refresh: ['M20 12a8 8 0 1 1-2.6-5.9', 'M20 4v5h-5'],
  remove: ['M5 12h14'],
  save: ['M5 4h11l3 3v13H5z', 'M8 4v5h7', 'M8 14h8v6H8z'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
  send: ['M4 12l16-8-6 16-2.5-6.5L4 12z'],
  /** Spec 183 T705: gravar e parar o áudio da conversa. */
  microphone: [
    'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z',
    'M5 11a7 7 0 0 0 14 0',
    'M12 18v3',
  ],
  stop: ['M7 7h10v10H7z'],
  shield: ['M12 3l7 3v6c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6l7-3z'],
  sort: ['M8 9l4-4 4 4', 'M8 15l4 4 4-4'],
  /** Velocímetro: o objetivo "chegar antes". O relógio (`clock`) fica para hora marcada. */
  speed: [
    'M3.3 19a10 10 0 1 1 17.4 0',
    'M12 14l4.5-4.5',
    'M12 15.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  ],
  spinner: ['M12 3a9 9 0 1 0 9 9'],
  sun: [
    'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
    'M12 2v2.5',
    'M12 19.5V22',
    'M4.2 4.2l1.8 1.8',
    'M18 18l1.8 1.8',
    'M2 12h2.5',
    'M19.5 12H22',
    'M4.2 19.8 6 18',
    'M18 6l1.8-1.8',
  ],
  moon: ['M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z'],
  /**
   * O alfinete de mapa: a gota com o furo, apoiada no ponto que ela marca.
   *
   * ⚠️ Ele existe porque o emoji 📍 **não pode** entrar em produto (`web.md` §9): renderiza
   * diferente em cada sistema, não herda `currentColor` e não escala com o token de tipografia. A
   * forma é a mesma; o desenho é nosso, e acompanha cor e tamanho como todo ícone daqui.
   */
  'map-pin': [
    'M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11z',
    'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  ],
  /** O pino cortado por uma diagonal: o aparelho tocou e a posição não veio. */
  'map-pin-off': [
    'M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11z',
    'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    'M3 3l18 18',
  ],
  /**
   * A organização: o prédio da empresa, com anexo, janelas e portão, assentado na linha do chão.
   *
   * ⚠️ Ele nomeia um **lugar**, e por isso não repete o glifo de `truck`, que já nomeia a perna
   * rodada — o mesmo desenho para a origem e para o percurso apagaria a diferença entre os dois na
   * única linha em que ela importa.
   */
  organization: [
    'M4 21V5.6a.6.6 0 0 1 .6-.6h8.8a.6.6 0 0 1 .6.6V21',
    'M14 21V11h5.4a.6.6 0 0 1 .6.6V21',
    'M7.4 8.6h3.2',
    'M7.4 12.4h3.2',
    'M7.6 21v-4.4h2.8V21',
    'M3 21h18',
  ],
  truck: [
    'M3 17V7a1 1 0 0 1 1-1h9v11H3z',
    'M13 10h4l3 3v4h-7z',
    'M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    'M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  ],
  'vehicle-motorcycle': [
    'M5.8 16.6l3.4-4.2h5.2l3 4.2',
    'M9.2 12.4L8 9.4h3.2',
    'M11.4 12.4h4',
    'M5.8 19a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
    'M18.2 19a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z',
  ],
  'vehicle-car': [
    'M2.6 15.6v-2.3l2.2-3.1h11.2l3.4 3.1v2.3Z',
    'M7 10.2l1.3-2.4h5.6l1.7 2.4',
    'M6.8 19a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z',
    'M15.6 19a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z',
  ],
  'vehicle-utility': [
    'M2.6 15.8V11.4L5.2 8.2h5.1v3.2h9.2v4.4Z',
    'M10.3 11.4h9.2',
    'M6.2 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M16 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-van': [
    'M2.6 15.8V9.9c0-1.5 1.1-2.5 2.7-2.5h8.3l5.4 4.3v4.1Z',
    'M13.6 7.4v4.3h5.4',
    'M6.4 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M16.4 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-vuc': [
    'M2.6 15.8V11.8L4.8 9.4h2.4V7h10.6v8.8Z',
    'M5.9 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M14.6 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-three-quarter': [
    'M2.6 15.8V11.5L4.9 9h2.5V6.2h12.4v9.6Z',
    'M6 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M16.2 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-toco': [
    'M2.6 15.8V11.3L5 8.6h2.6V5.2h13.8v10.6Z',
    'M6.1 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M17.4 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-truck': [
    'M2.6 15.8V11.3L5 8.6h2.6V5.2h13.8v10.6Z',
    'M6.1 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M15.7 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M19.3 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-tractor-unit': [
    'M2.6 15.8V10.6L5.6 7.2h5.2v8.6Z',
    'M10.8 12.6h7.8',
    'M18.6 12.6v3.2',
    'M6.2 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M14.6 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M18 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  'vehicle-other': [
    'M3.4 15.8V6.6h17.2v9.2Z',
    'M3.4 10.4h17.2',
    'M7.2 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
    'M16.8 19.6a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8z',
  ],
  trash: ['M5 7h14', 'M10 7V4h4v3', 'M7 7l1 13h8l1-13'],
  upload: ['M12 20V9', 'M7 13l5-5 5 5', 'M5 4h14'],
  'workspace-billing': [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    'M12 7v10',
    'M15 9.5c-.7-1-1.7-1.5-3-1.5-1.7 0-3 1-.8 3 1.7 0 3 .8 3 2.5s-1.3 3-3 3c-1.3 0-2.3-.5-3-1.5',
  ],
  /** Spec 237: a carga que chega à doca — a seta desce sobre o volume que ainda vai ser separado. */
  'workspace-cargo-receiving': [
    'M12 3v7',
    'M8.5 7 12 10.5 15.5 7',
    'M4 13h16v8H4z',
    'M9 13v3h6v-3',
  ],
  'workspace-company-settings': [
    'M12 3 5 6v5c0 4.5 2.8 8.4 7 10 4.2-1.6 7-5.5 7-10V6l-7-3z',
    'M9 12l2 2 4-5',
  ],
  'workspace-cte-batch': ['M7 4h10v3h3v13H4V7h3z', 'M9 4h6', 'M8 11h8', 'M8 15h5'],
  'workspace-cte-profiles': ['M5 4h9l5 5v11H5z', 'M14 4v5h5', 'M8 13h8', 'M8 17h5', 'M9 9h2'],
  /** Spec 060: a porta do cliente com hora marcada — prédio e relógio, que é o que o cadastro guarda. */
  'workspace-delivery-clients': [
    'M5 20V6l7-3 7 3v14',
    'M5 20h14',
    'M9 20v-5h6v5',
    'M12 8.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    'M12 10v1.5l1 .7',
  ],
  /** Spec 060: a taxa que o cliente cobrou e volta como repasse — recibo e seta de volta. */
  'workspace-extra-charges': [
    'M6 3h9l3 3v15H6z',
    'M15 3v3h3',
    'M9 11h6',
    'M9 15h4',
    'M9 18.5l-1.5-1.5L9 15.5',
  ],
  /** Spec 061: a conta da viagem — colunas de barra, que é como a margem se lê. */
  'workspace-trip-financials': ['M4 20h16', 'M7 20V11', 'M12 20V5', 'M17 20v-6'],
  /** Spec 325: as contas que a empresa paga — carteira com a aba de fechamento. */
  'workspace-expenses': ['M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4z', 'M4 7l12-3v3', 'M16 13.5h.01'],
  /** Spec 164: o demonstrativo que volta para o contratante — recibo com o cifrão de devolução. */
  'workspace-reimbursements': [
    'M6 3h12v18H6z',
    'M9 3v18',
    'M13 9.5c-.6-.8-1.4-1.2-2.4-1.2-1.4 0-2.4.8-.6 2.4 1.4 0 2.4.6 2.4 2s-1 2-2.4 2c-1 0-1.8-.4-2.4-1.2',
  ],
  'workspace-fleet': [
    'M4 8h9v7H4z',
    'M13 10h4l3 3v2h-7z',
    'M8 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
    'M17 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
    'M12 5.5a2 2 0 1 0-4 0',
  ],
  'workspace-freight': [
    'M3 7h11v10H3z',
    'M14 10h4l3 3v4h-7z',
    'M7 20a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
    'M17 20a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  ],
  /* Caixa com seta para cima: o pedido de coleta chega do cliente e espera o encaixe. */
  'workspace-pickup-requests': [
    'M4 9h16v11H4z',
    'M9 9V5h6v4',
    'M12 17v-5',
    'M9.5 14.5 12 12l2.5 2.5',
  ],
  /* Balão de fala com interrogação: a pergunta do portal que espera resposta da equipe. */
  'workspace-portal-questions': [
    'M4 5h16v11H9l-5 4z',
    'M10 9.5a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6',
    'M12 14.5v.01',
  ],
  /* Prancheta com cifrão: o orçamento é o preço antes de haver viagem, não o veículo do frete. */
  'workspace-freight-quote': [
    'M6 3h12v18H6z',
    'M9 7h6',
    'M9 11h6',
    'M12 14v5',
    'M14 15h-3a1 1 0 0 0 0 2h2a1 1 0 0 1 0 2h-3',
  ],
  'workspace-mdfe-manifest': [
    'M4 6h11v9H4z',
    'M15 9h3l2 3v3h-5z',
    'M8 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
    'M17 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
    'M7 9h5',
    'M7 12h5',
  ],
  'workspace-nfe': ['M6 3h9l3 3v15H6z', 'M15 3v4h4', 'M9 11h6', 'M9 15h6'],
  'workspace-nfse-invoice': [
    'M6 3h9l3 3v15H6z',
    'M15 3v4h4',
    'M12 9v8',
    'M14 11h-3a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3h-3',
  ],
  /** O volante: a tela de quem está com as mãos nele, e não a de quem monta a viagem. */
  'workspace-driver-trip': [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M12 3v6',
    'M4.5 16.5 9.9 13.5',
    'M19.5 16.5 14.1 13.5',
  ],
  'workspace-notification': ['M18 16V11a6 6 0 1 0-12 0v5l-2 3h16z', 'M10 22h4'],
  'workspace-operations': ['M4 18V6', 'M4 18h16', 'M8 15v-3', 'M12 15V8', 'M16 15v-6'],
  /** O mesmo triângulo de `alert`: pendência é aviso, e reusar a geometria evita um segundo alerta. */
  'workspace-pendencias': ['M12 3.5 2.7 19.5h18.6L12 3.5z', 'M12 10v4', 'M12 17h.01'],
  'workspace-trip': ['M4 17l4-10h8l4 10', 'M4 17h16v3H4z', 'M8 20v-3', 'M16 20v-3', 'M9 12h6'],
  /** Alerta sobre a prancheta: o relato do que houve na rua e no galpão. */
  'workspace-trip-occurrences': ['M5 4h14v16H5z', 'M12 8v5', 'M12 16v.5'],
  /** Crachá: o papel que a pessoa veste, ao lado do desenho de gente que marca os acessos. */
  'workspace-access-profiles': [
    'M6 4h12v16H6z',
    'M9 8h6',
    'M12 12.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5z',
    'M9 17c0-1.5 1.3-2.5 3-2.5s3 1 3 2.5',
  ],
  'workspace-users': [
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    'M3 20v-1.5C3 15.9 5.7 14 9 14s6 1.9 6 4.5V20',
    'M16 5.5a3 3 0 0 1 0 6',
    'M17.5 14c2 .6 3.5 2 3.5 4v2',
  ],
}

/** O tipo gerado para CSS Module devolve `string | undefined`; `cn` já lida com a ausência. */
const SIZE_CLASS: Readonly<Record<IconSize, string | undefined>> = {
  md: styles.sizeMd,
  sm: styles.sizeSm,
}

const SPINNING_ICONS: ReadonlySet<IconName> = new Set<IconName>(['spinner'])

export function Icon({ className, name, size = 'md' }: IconProps): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        styles.icon,
        SIZE_CLASS[size],
        SPINNING_ICONS.has(name) ? styles.spinning : undefined,
        className,
      )}
      viewBox="0 0 24 24"
    >
      {ICON_PATHS[name].map((path) => (
        <path d={path} key={path} />
      ))}
    </svg>
  )
}
