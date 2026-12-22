import crypto from 'node:crypto'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import { addMinutes } from '../utils/otpDate.js'
import { hashPhone, isValidIndonesianPhone, normalizePhone } from '../utils/phone.js'

export type OtpPurpose = 'employer_post' | 'kader_login' | 'manage_data'

const MAX_OTP_ATTEMPTS = 5
const MOCK_FALLBACK_CODES: Record<OtpPurpose, string> = {
  employer_post: '4821',
  manage_data: '4821',
  kader_login: '7391',
}

function hashOtpCode(phoneHash: string, purpose: OtpPurpose, code: string): string {
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${phoneHash}:${purpose}:${code}`)
    .digest('hex')
}

function generateFourDigitOtp(): string {
  const num = crypto.randomInt(1000, 10000)
  return String(num)
}

export async function requestOtp(rawPhone: string, purpose: OtpPurpose) {
  if (!isValidIndonesianPhone(rawPhone)) {
    throw new AppError(
      'Nomor WhatsApp tidak valid. Gunakan format Indonesia (contoh: 0812-3456-7890).',
      400,
      'INVALID_PHONE',
    )
  }

  const normalized = normalizePhone(rawPhone)
  const phoneHash = hashPhone(normalized)

  const blocked = await prisma.blockedPhone.findUnique({ where: { phoneHash } })
  if (blocked) {
    throw new AppError(
      'Nomor WhatsApp ini diblokir karena pelanggaran kebijakan bebas biaya atau penipuan.',
      403,
      'PHONE_BLOCKED',
    )
  }

  const code = generateFourDigitOtp()
  const codeHash = hashOtpCode(phoneHash, purpose, code)
  const now = new Date()
  const expiresAt = addMinutes(now, env.OTP_EXPIRES_MINUTES)

  await prisma.otpVerification.create({
    data: {
      phoneHash,
      purpose,
      codeHash,
      expiresAt,
    },
  })

  if (env.OTP_MODE === 'webhook') {
    if (!env.WHATSAPP_GATEWAY_URL) {
      throw new AppError('Konfigurasi WhatsApp Gateway belum diatur.', 500, 'OTP_GATEWAY_UNCONFIGURED')
    }
    const resp = await fetch(env.WHATSAPP_GATEWAY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.WHATSAPP_GATEWAY_TOKEN ? { Authorization: `Bearer ${env.WHATSAPP_GATEWAY_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        to: normalized,
        message: `Kode OTP GAWEIN Anda: ${code}. Berlaku ${env.OTP_EXPIRES_MINUTES} menit. Jangan bagikan kode ini kepada siapa pun.`,
      }),
    })
    if (!resp.ok) {
      throw new AppError('Gagal mengirim OTP ke layanan WhatsApp.', 502, 'OTP_DELIVERY_FAILED')
    }
  }

  return {
    delivered: true,
    mode: env.OTP_MODE,
    expiresInMinutes: env.OTP_EXPIRES_MINUTES,
    ...(env.OTP_MODE === 'mock' && env.NODE_ENV !== 'production' ? { devOtpPreview: code } : {}),
  }
}

export async function verifyOtpCode(rawPhone: string, purpose: OtpPurpose, rawCode: string) {
  if (!isValidIndonesianPhone(rawPhone)) {
    throw new AppError('Nomor WhatsApp tidak valid.', 400, 'INVALID_PHONE')
  }

  const normalized = normalizePhone(rawPhone)
  const phoneHash = hashPhone(normalized)
  const code = rawCode.trim()

  const blocked = await prisma.blockedPhone.findUnique({ where: { phoneHash } })
  if (blocked) {
    throw new AppError(
      'Nomor WhatsApp ini diblokir karena pelanggaran kebijakan bebas biaya atau penipuan.',
      403,
      'PHONE_BLOCKED',
    )
  }

  const latest = await prisma.otpVerification.findFirst({
    where: { phoneHash, purpose, verifiedAt: null },
    orderBy: { createdAt: 'desc' },
  })

  if (!latest) {
    // Mendukung alur simulasi akademik/prototipe UI apabila OTP_MODE=mock di luar production
    if (
      env.OTP_MODE === 'mock' &&
      env.NODE_ENV !== 'production' &&
      code === MOCK_FALLBACK_CODES[purpose]
    ) {
      return { normalizedPhone: normalized, phoneHash, simulated: true }
    }
    throw new AppError('Kode OTP belum diminta atau sudah kedaluwarsa.', 400, 'OTP_NOT_FOUND')
  }

  if (latest.expiresAt.getTime() < Date.now()) {
    throw new AppError('Kode OTP sudah kedaluwarsa. Minta kode baru.', 400, 'OTP_EXPIRED')
  }

  if (latest.attempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError(
      'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.',
      429,
      'OTP_MAX_ATTEMPTS',
    )
  }

  const expectedHash = hashOtpCode(phoneHash, purpose, code)
  const isMatch = crypto.timingSafeEqual(
    Buffer.from(latest.codeHash, 'utf8'),
    Buffer.from(expectedHash, 'utf8'),
  )

  if (!isMatch) {
    await prisma.otpVerification.update({
      where: { id: latest.id },
      data: { attempts: { increment: 1 } },
    })
    throw new AppError('Kode OTP tidak cocok.', 400, 'INVALID_OTP')
  }

  await prisma.otpVerification.update({
    where: { id: latest.id },
    data: { verifiedAt: new Date() },
  })

  return { normalizedPhone: normalized, phoneHash, simulated: false }
}
