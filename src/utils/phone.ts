import crypto from 'node:crypto'
import { env } from '../config/env.js'

/**
 * Normalisasi nomor WhatsApp Indonesia ke format digit lokal standar (08xxxxxxxx).
 * Contoh: "+62 812-3456-7890" -> "081234567890"
 */
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('62')) {
    digits = `0${digits.slice(2)}`
  }
  return digits
}

export function isValidIndonesianPhone(raw: string): boolean {
  const normalized = normalizePhone(raw)
  return /^08\d{8,12}$/.test(normalized)
}

export function formatDisplayPhone(raw: string): string {
  const digits = normalizePhone(raw)
  if (digits.length === 12) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`
  }
  return digits
}

export function maskPhone(raw: string | null | undefined): string {
  if (!raw) return 'Dihapus (retensi UU PDP)'
  const digits = normalizePhone(raw)
  if (digits.length < 8) return '****'
  return `${digits.slice(0, 4)}-****-${digits.slice(-4)}`
}

export function hashPhone(raw: string): string {
  const normalized = normalizePhone(raw)
  return crypto
    .createHmac('sha256', env.PHONE_HASH_PEPPER)
    .update(normalized)
    .digest('hex')
}

export function buildWhatsappLink(phoneNumber: string, jobTitle: string): string {
  const digits = normalizePhone(phoneNumber)
  const intl = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
  const message = encodeURIComponent(
    `Halo, saya melihat lowongan "${jobTitle}" di GAWEIN Cilegon. Apakah masih tersedia?`,
  )
  return `https://wa.me/${intl}?text=${message}`
}

export function buildKaderShareLink(
  residentPhone: string,
  jobTitle: string,
  district: string,
  wageDisplay: string,
): string {
  const digits = normalizePhone(residentPhone)
  const intl = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
  const message = encodeURIComponent(
    `Rekomendasi lowongan GAWEIN (Kec. ${district}): ${jobTitle} (${wageDisplay}). Bebas biaya pendaftaran & tanpa potongan upah.`,
  )
  return `https://wa.me/${intl}?text=${message}`
}
