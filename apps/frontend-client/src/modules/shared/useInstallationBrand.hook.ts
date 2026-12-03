/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'

import { getClientEnvironment } from './environment.config'
import { readInstallationBrand, type InstallationBrand } from './installationBrand.service'
import {
  mergeInstallationBrand,
  readCachedInstallationBrand,
  writeCachedInstallationBrand,
} from './installationBrandCache.service'

/** A marca da transportadora no topo do portal: a da última visita no primeiro quadro, a da API em seguida. */
export function useInstallationBrand(): InstallationBrand | undefined {
  const [brand, setBrand] = useState<InstallationBrand | undefined>(readCachedInstallationBrand)

  useEffect(() => {
    let active = true
    void readInstallationBrand({
      apiUrl: getClientEnvironment().apiBaseUrl,
      fetch: globalThis.fetch.bind(globalThis),
    }).then((fetched) => {
      const resolved = mergeInstallationBrand({ cached: readCachedInstallationBrand(), fetched })
      writeCachedInstallationBrand(resolved)
      if (active) setBrand(resolved)
    })
    return () => {
      active = false
    }
  }, [])

  return brand
}
