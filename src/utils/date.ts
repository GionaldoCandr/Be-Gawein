const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export function addCalendarDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * HOUR_MS)
}

/**
 * Menambahkan N hari kerja (Senin–Jumat) untuk retensi penghapusan nomor WhatsApp 14 hari kerja (UU PDP).
 */
export function addWorkingDays(startDate: Date, workingDays: number): Date {
  const result = new Date(startDate.getTime())
  let added = 0
  while (added < workingDays) {
    result.setUTCDate(result.getUTCDate() + 1)
    const day = result.getUTCDay()
    if (day !== 0 && day !== 6) {
      added += 1
    }
  }
  return result
}

export function computeDaysRemaining(expiresAt: Date | null, now = new Date()): number {
  if (!expiresAt) return 0
  const diff = expiresAt.getTime() - now.getTime()
  if (diff <= 0) return 0
  return Math.ceil(diff / DAY_MS)
}

export function computeHoursRemaining(slaDueAt: Date, now = new Date()): number {
  const diff = slaDueAt.getTime() - now.getTime()
  if (diff <= 0) return 0
  return Math.ceil(diff / HOUR_MS)
}

export function formatRelativePublishedLabel(
  approvedAt: Date | null,
  expiresAt: Date | null,
  status: string,
  now = new Date(),
): string {
  if (status === 'expired') {
    return 'Masa tayang 14 hari selesai'
  }
  if (status === 'closed') {
    return 'Lowongan ditutup pemberi kerja'
  }
  if (!approvedAt) {
    return 'Menunggu moderasi'
  }

  const daysAgo = Math.max(0, Math.floor((now.getTime() - approvedAt.getTime()) / DAY_MS))
  const daysRemaining = computeDaysRemaining(expiresAt, now)

  if (daysAgo === 0) {
    return `Tayang hari ini · Aktif ${daysRemaining} hari`
  }
  if (daysAgo === 1) {
    return `Tayang kemarin · Sisa ${daysRemaining} hari`
  }
  return `Tayang ${daysAgo} hari lalu · Sisa ${daysRemaining} hari`
}

export function formatWibTimestampLabel(date: Date, now = new Date()): string {
  const timeStr = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  })
    .format(date)
    .replace(':', '.')

  const dateFmt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  })

  const dStr = dateFmt.format(date)
  const todayStr = dateFmt.format(now)
  const yesterdayStr = dateFmt.format(new Date(now.getTime() - DAY_MS))

  if (dStr === todayStr) {
    return `Hari ini · ${timeStr} WIB`
  }
  if (dStr === yesterdayStr) {
    return `Kemarin · ${timeStr} WIB`
  }
  return `${dStr} · ${timeStr} WIB`
}

export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`
}

export function formatWage(amount: number, period: string): string {
  return `${formatRupiah(amount)} / ${period}`
}
