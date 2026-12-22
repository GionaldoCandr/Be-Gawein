import { describe, expect, it } from 'vitest'
import { sanitizePlainText } from '../../utils/sanitize.js'
import {
  detectDiscriminatoryPhrases,
  detectFeePhrases,
  parseTasksList,
  validateJobSubmission,
  type CreateJobInput,
} from '../validation.service.js'

const validInput: CreateJobInput = {
  title: 'Penjaga Toko Sembako',
  category: 'Penjaga Toko',
  employerName: 'Ibu Hani',
  district: 'Citangkil',
  wageAmount: 95000,
  wagePeriod: 'hari',
  scheduleText: '08.00–16.00 WIB',
  breakText: '1 jam',
  tasksDescription: 'Melayani pembeli; Menata stok toko.',
  whatsappNumber: '0812-3456-7890',
  consentAccepted: true,
}

describe('validation.service (aturan moderasi, anti-pungutan, SE Menaker, dan sanitasi)', () => {
  it('meloloskan lowongan valid tanpa pungutan dan tanpa frasa diskriminatif', () => {
    const res = validateJobSubmission(validInput)
    expect(res.canSubmit).toBe(true)
    expect(res.requiresHighRiskReview).toBe(false)
    expect(res.errors).toHaveLength(0)
  })

  it('menolak lowongan jika nominal upah kosong atau <= 0 (03a / BR-01)', () => {
    const resNull = validateJobSubmission({ ...validInput, wageAmount: null })
    expect(resNull.canSubmit).toBe(false)
    expect(resNull.errors.some((e) => e.field === 'wageAmount')).toBe(true)

    const resZero = validateJobSubmission({ ...validInput, wageAmount: 0 })
    expect(resZero.canSubmit).toBe(false)
  })

  it('memblokir keras lowongan yang memuat frasa pungutan biaya (03c / BR-02)', () => {
    const res = validateJobSubmission({
      ...validInput,
      tasksDescription: 'Wajib bayar biaya seragam dan transfer dulu Rp 100.000.',
    })
    expect(res.canSubmit).toBe(false)
    expect(detectFeePhrases('biaya seragam')).toContain('biaya seragam')
  })

  it('menandai high_risk untuk frasa diskriminatif SE Menaker M/6/HK.04/V/2025 (03b / BR-03)', () => {
    const res = validateJobSubmission({
      ...validInput,
      tasksDescription: 'Dicari penjaga toko, maks 25 tahun dan berpenampilan menarik.',
    })
    expect(res.canSubmit).toBe(true)
    expect(res.requiresHighRiskReview).toBe(true)
    expect(res.flaggedPhrases.length).toBeGreaterThanOrEqual(2)
    expect(detectDiscriminatoryPhrases('maks 25 tahun').matches).toHaveLength(1)
  })

  it('menolak judul lebih dari 60 karakter dan persetujuan kosong', () => {
    const res = validateJobSubmission({
      ...validInput,
      title: 'A'.repeat(61),
      consentAccepted: false,
    })
    expect(res.canSubmit).toBe(false)
    expect(res.errors.some((e) => e.field === 'title')).toBe(true)
    expect(res.errors.some((e) => e.field === 'consentAccepted')).toBe(true)
  })

  it('menolak nomor WhatsApp yang tidak valid', () => {
    const res = validateJobSubmission({
      ...validInput,
      whatsappNumber: '12345',
    })
    expect(res.canSubmit).toBe(false)
    expect(res.errors.some((e) => e.field === 'whatsappNumber')).toBe(true)
  })

  it('membersihkan tag HTML (anti-XSS) dan memecah daftar tugas', () => {
    const clean = sanitizePlainText('<script>alert(1)</script>Menjaga kasir toko')
    expect(clean).toBe('alert(1)Menjaga kasir toko')
    expect(parseTasksList('- Menyapu lantai\n- Merapikan rak')).toEqual([
      'Menyapu lantai',
      'Merapikan rak',
    ])
  })
})
