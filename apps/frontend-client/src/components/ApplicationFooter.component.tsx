/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { ReactNode } from 'react'

import styles from './applicationFooter.module.css'

const COPYRIGHT_HOLDER = 'Ada Technology'
const COPYRIGHT_HOLDER_URL = 'https://adatechnology.com.br'
const PRODUCT_NAME = 'TransportAdA'
const ADA_MARK_SOURCE = '/icons/ada-technology.png'

/** Cópia por valor do rodapé do painel: quem assina o software é o mesmo antes e depois do login. */
export function ApplicationFooter(): ReactNode {
  const year = new Date().getFullYear()

  return (
    <footer className={styles.footer}>
      <img alt="" aria-hidden="true" src={ADA_MARK_SOURCE} />
      <span>
        © {year}{' '}
        <a href={COPYRIGHT_HOLDER_URL} rel="noreferrer" target="_blank">
          {COPYRIGHT_HOLDER}
        </a>{' '}
        — {PRODUCT_NAME}
      </span>
    </footer>
  )
}
