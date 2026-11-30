/* Copyright (c) 2026 Ada Technology. MIT License. */
/**
 * Fronteira única com o SDK do Sentry, carregada por `import()` (ver `errorTracking.service.ts`).
 * O arquivo existe para o chunk ter nome estável (`sentrySdk-*.js`): o motorista o deixa fora do
 * precache pelo `globIgnores` do `vite.config.ts`.
 */
export { init } from '@sentry/react'
