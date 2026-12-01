/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'

import { cn } from '@/lib/utils'

export type InputProps = InputHTMLAttributes<HTMLInputElement>
export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>

/**
 * Campo de texto, data ou arquivo do portal: fundo, borda, cor e altura padrão do painel (spec 348 T2c).
 * Existe como componente para nenhuma tela declarar `<input>` com estilo próprio.
 */
export function Input({ className, ...props }: InputProps) {
  return <input className={cn('ui-input', className)} {...props} />
}

export function Textarea({ className, ...props }: TextareaProps) {
  return <textarea className={cn('ui-input', className)} {...props} />
}
