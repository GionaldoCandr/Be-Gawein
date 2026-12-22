import rateLimit from 'express-rate-limit'
import { env } from '../config/env.js'

const isTest = env.NODE_ENV === 'test'

export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 5000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
    code: 'RATE_LIMITED',
  },
})

export const authRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: isTest ? 500 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak percobaan verifikasi atau masuk. Coba lagi dalam 10 menit.',
    code: 'AUTH_RATE_LIMITED',
  },
})

/**
 * Perlindungan OWASP terhadap web scraping nomor WhatsApp pemberi kerja.
 */
export const contactClickRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 500 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Batas akses kontak WhatsApp tercapai untuk mencegah scraping otomatis.',
    code: 'CONTACT_RATE_LIMITED',
  },
})

export const reportRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 500 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak laporan dikirim dalam waktu singkat.',
    code: 'REPORT_RATE_LIMITED',
  },
})
