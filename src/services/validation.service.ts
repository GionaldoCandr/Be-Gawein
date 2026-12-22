import {
  DISTRICTS_CILEGON,
  JOB_CATEGORIES,
  WAGE_PERIODS,
  type DistrictCilegonApi,
  type JobCategoryApi,
  type WagePeriodApi,
} from '../types/api.js'
import { isValidIndonesianPhone } from '../utils/phone.js'
import { sanitizePlainText } from '../utils/sanitize.js'

export const MAX_JOB_TITLE_LENGTH = 60

export interface CreateJobInput {
  title: string
  category: JobCategoryApi
  employerName?: string
  district: DistrictCilegonApi
  wageAmount?: number | null
  wagePeriod: WagePeriodApi
  scheduleText: string
  breakText?: string
  tasksDescription: string
  whatsappNumber: string
  consentAccepted: boolean
  kaderId?: string
  residentConsentConfirmed?: boolean
}

export interface ValidationIssue {
  field: keyof CreateJobInput | 'general'
  severity: 'error' | 'warning'
  message: string
  matchedPhrases?: string[]
}

export interface JobValidationResult {
  canSubmit: boolean
  requiresHighRiskReview: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  flaggedReason?: string
  flaggedPhrases: string[]
}

const FEE_KEYWORDS = [
  'biaya pendaftaran',
  'biaya admin',
  'biaya administrasi',
  'biaya seragam',
  'uang jaminan',
  'deposit',
  'transfer dulu',
  'biaya transfer',
  'pungutan',
  'bayar di muka',
]

const DISCRIMINATORY_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /\b(maks(?:imal)?|max)\s*(usia|umur)?\s*\d{2}\s*(th|thn|tahun)\b/i,
    label: 'Memuat batas usia calon pelamar',
  },
  {
    pattern: /\b(usia|umur)\s*(maks(?:imal)?|min(?:imal)?|di bawah)\s*\d{2}\b/i,
    label: 'Memuat syarat usia calon pelamar',
  },
  {
    pattern: /\bberpenampilan\s+menarik\b/i,
    label: 'Memuat syarat penampilan fisik',
  },
  {
    pattern: /\b(khusus\s+)?(pria|wanita|laki-laki|perempuan)\s+saja\b/i,
    label: 'Memuat syarat jenis kelamin',
  },
  {
    pattern: /\btinggi\s+badan\s+min/i,
    label: 'Memuat syarat tinggi badan',
  },
]

export function detectFeePhrases(text: string): string[] {
  const normalized = text.toLowerCase()
  return FEE_KEYWORDS.filter((kw) => normalized.includes(kw))
}

export function detectDiscriminatoryPhrases(text: string): {
  matches: string[]
  reasons: string[]
} {
  const matches: string[] = []
  const reasons = new Set<string>()
  for (const item of DISCRIMINATORY_PATTERNS) {
    const found = text.match(item.pattern)
    if (found) {
      matches.push(found[0])
      reasons.add(item.label)
    }
  }
  return { matches, reasons: [...reasons] }
}

/**
 * Memecah deskripsi tugas menjadi bullet points bersih untuk tampilan detail lowongan.
 */
export function parseTasksList(tasksDescription: string): string[] {
  const clean = sanitizePlainText(tasksDescription)
  const lines = clean
    .split(/\r?\n|;|•|·/)
    .map((line) => line.replace(/^[-*\d.)\s]+/, '').trim())
    .filter((line) => line.length > 0)

  if (lines.length > 0) {
    return lines
  }
  return clean ? [clean] : []
}

/**
 * Validasi aturan bisnis GAWEIN di sisi server (03a–03d, BR-01..BR-04, SE Menaker M/6/HK.04/V/2025).
 */
export function validateJobSubmission(input: CreateJobInput): JobValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  const title = sanitizePlainText(input.title ?? '')
  if (!title) {
    errors.push({
      field: 'title',
      severity: 'error',
      message: 'Isi judul lowongan, misalnya “Penjaga Toko Harian”.',
    })
  } else if (title.length > MAX_JOB_TITLE_LENGTH) {
    errors.push({
      field: 'title',
      severity: 'error',
      message: `Judul lowongan maksimal ${MAX_JOB_TITLE_LENGTH} karakter.`,
    })
  }

  if (!JOB_CATEGORIES.includes(input.category)) {
    errors.push({
      field: 'category',
      severity: 'error',
      message: 'Pilih kategori pekerjaan agar mudah ditemukan.',
    })
  }

  if (!DISTRICTS_CILEGON.includes(input.district)) {
    errors.push({
      field: 'district',
      severity: 'error',
      message: 'Pilih kecamatan di wilayah Kota Cilegon.',
    })
  }

  if (
    input.wageAmount === null ||
    input.wageAmount === undefined ||
    Number.isNaN(input.wageAmount) ||
    !Number.isFinite(input.wageAmount) ||
    input.wageAmount <= 0
  ) {
    errors.push({
      field: 'wageAmount',
      severity: 'error',
      message: 'Isi nominal upah utuh. Lowongan tanpa upah tidak bisa dikirim.',
    })
  }

  if (!WAGE_PERIODS.includes(input.wagePeriod)) {
    errors.push({
      field: 'wagePeriod',
      severity: 'error',
      message: 'Pilih periode pembayaran upah yang valid.',
    })
  }

  if (!sanitizePlainText(input.scheduleText ?? '')) {
    errors.push({
      field: 'scheduleText',
      severity: 'error',
      message: 'Isi jadwal atau jam kerja lowongan.',
    })
  }

  const tasksDescription = sanitizePlainText(input.tasksDescription ?? '')
  if (!tasksDescription) {
    errors.push({
      field: 'tasksDescription',
      severity: 'error',
      message: 'Isi rincian tugas pekerjaan secara jelas.',
    })
  }

  if (!isValidIndonesianPhone(input.whatsappNumber ?? '')) {
    errors.push({
      field: 'whatsappNumber',
      severity: 'error',
      message: 'Masukkan nomor WhatsApp Indonesia yang valid (diawali 08 atau +628).',
    })
  }

  const combinedText = `${title} ${tasksDescription}`
  const feeMatches = detectFeePhrases(combinedText)
  if (feeMatches.length > 0) {
    errors.push({
      field: 'tasksDescription',
      severity: 'error',
      message:
        'GAWEIN melarang pungutan biaya apa pun dari pelamar. Hapus frasa yang ditandai untuk melanjutkan.',
      matchedPhrases: feeMatches,
    })
  }

  const disc = detectDiscriminatoryPhrases(combinedText)
  if (disc.matches.length > 0) {
    warnings.push({
      field: 'tasksDescription',
      severity: 'warning',
      message:
        'Syarat usia, jenis kelamin, atau penampilan dilarang kecuali benar-benar terkait pekerjaan (SE Menaker M/6/HK.04/V/2025). Lowongan akan masuk antrean peninjauan ketat.',
      matchedPhrases: disc.matches,
    })
  }

  if (!input.consentAccepted) {
    errors.push({
      field: 'consentAccepted',
      severity: 'error',
      message: 'Setujui pernyataan kebenaran informasi dan penayangan nomor WhatsApp.',
    })
  }

  return {
    canSubmit: errors.length === 0,
    requiresHighRiskReview: warnings.length > 0,
    errors,
    warnings,
    flaggedReason: disc.reasons.join('; ') || undefined,
    flaggedPhrases: disc.matches,
  }
}
