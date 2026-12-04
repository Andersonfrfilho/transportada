/* Copyright (c) 2026 Ada Technology. MIT License. */
import labels from './returnReason.locale.json'

const RETURN_REASON_LABELS: Readonly<Record<string, string>> = labels

/** Código da lista fechada do motorista (spec 057) vira texto em português; texto livre do escritório passa como veio. */
export function returnReasonLabel(reason: string): string {
  return RETURN_REASON_LABELS[reason.trim()] ?? reason
}
