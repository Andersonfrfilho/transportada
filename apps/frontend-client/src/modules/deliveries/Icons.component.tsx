/* Copyright (c) 2026 Ada Technology. MIT License. */
const COMMON = {
  'aria-hidden': true,
  fill: 'none',
  focusable: false,
  height: 16,
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  strokeWidth: 2,
  viewBox: '0 0 24 24',
  width: 16,
} as const

export function FilterIcon() {
  return (
    <svg {...COMMON}>
      <path d="M3 5h18l-7 8v6l-4 2v-8z" />
    </svg>
  )
}

export function ColumnsIcon() {
  return (
    <svg {...COMMON}>
      <rect height="16" rx="2" width="18" x="3" y="4" />
      <path d="M9 4v16M15 4v16" />
    </svg>
  )
}

export function DownloadIcon() {
  return (
    <svg {...COMMON}>
      <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
    </svg>
  )
}

export function PinIcon() {
  return (
    <svg {...COMMON}>
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

export function CloseIcon() {
  return (
    <svg {...COMMON} height={12} width={12}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}
