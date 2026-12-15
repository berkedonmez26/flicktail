// Number formatting without relying on Intl (Hermes on older Android has partial support).

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function fixed(n: number, digits: number): string {
  const [i, f] = Math.abs(n).toFixed(digits).split('.')
  return group(i) + (f ? '.' + f : '')
}

export function usd(n: number | null | undefined, opts: { tiny?: boolean; whole?: boolean } = {}): string {
  if (n == null || !Number.isFinite(n)) return '–'
  if (Math.abs(n) < 0.000005) n = 0
  const abs = Math.abs(n)
  // tiny: extra decimals only for sub-cent amounts ($0.0042), otherwise cents ($0.89).
  const digits = opts.whole ? 0 : opts.tiny && abs > 0 && abs < 0.01 ? 5 : 2
  return (n < 0 ? '−$' : '$') + fixed(abs, digits)
}

export function compactUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–'
  const abs = Math.abs(n)
  if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B'
  if (abs >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M'
  if (abs >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k'
  return '$' + n.toFixed(2)
}

export function price(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–'
  if (n >= 1) return '$' + fixed(n, 4)
  if (n === 0) return '$0'
  const digits = Math.min(12, Math.max(4, Math.ceil(-Math.log10(n)) + 3))
  return '$' + n.toFixed(digits)
}

export function pct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '–'
  const s = Math.abs(n).toFixed(digits)
  // No sign on a change that rounds to zero ("0.0%", not "−0.0%").
  if (Number(s) === 0) return s + '%'
  return (n > 0 ? '+' : '−') + s + '%'
}

// Rounds down to whole cents, so a shown balance is never more than the real one.
export function floorCents(n: number): number {
  return Math.floor(n * 100 + 1e-7) / 100
}

export function amount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–'
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
  if (n >= 1e3) return fixed(n, 0)
  if (n >= 1) return n.toFixed(2)
  return n.toPrecision(3)
}

export const CURRENCY_SYMBOL: Record<string, string> = {
  usd: '$',
  try: '₺',
  eur: '€',
  gbp: '£',
  inr: '₹',
  ngn: '₦',
  brl: 'R$',
  idr: 'Rp',
  php: '₱',
  vnd: '₫',
}

export function money(n: number | null | undefined, currency: string): string {
  if (n == null || !Number.isFinite(n)) return '–'
  const sym = CURRENCY_SYMBOL[currency] ?? currency.toUpperCase() + ' '
  const digits = Math.abs(n) >= 1000 ? 0 : 2
  return (n < 0 ? '−' : '') + sym + fixed(Math.abs(n), digits)
}

export function shortAddress(a: string | null | undefined): string {
  if (!a) return ''
  return a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a
}

export function daysLabel(days: number): string {
  if (!Number.isFinite(days)) return 'never at this rate'
  if (days < 1) return 'within a day'
  if (days < 60) return `in about ${Math.ceil(days)} days`
  return `in about ${Math.round(days / 30)} months`
}

// "Mar 3". The year is added only when it is not this year ("Mar 3, 2028"), so a far date is not misread.
export function dateIn(days: number): string {
  if (!Number.isFinite(days)) return '–'
  const now = new Date()
  const d = new Date(now.getTime() + days * 86_400_000)
  if (Number.isNaN(d.getTime())) return '–'
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const year = d.getUTCFullYear()
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}${year !== now.getUTCFullYear() ? `, ${year}` : ''}`
}
