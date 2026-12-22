import { JobStatus, Prisma } from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import type { DistrictCilegonApi, JwtActorPayload } from '../types/api.js'
import { addWorkingDays, formatWibTimestampLabel, formatWage } from '../utils/date.js'
import { toPublicJobCardDto } from '../utils/mappers.js'
import {
  buildKaderShareLink,
  formatDisplayPhone,
  hashPhone,
  isValidIndonesianPhone,
  normalizePhone,
} from '../utils/phone.js'
import { sanitizePlainText } from '../utils/sanitize.js'

async function nextRecordCode(tx: Prisma.TransactionClient): Promise<string> {
  const existing = await tx.kaderAssistanceRecord.findMany({
    select: { recordCode: true },
  })
  let maxNum = 0
  for (const row of existing) {
    const match = row.recordCode.match(/(\d+)$/)
    if (match) {
      const n = Number.parseInt(match[1], 10)
      if (n > maxNum) maxNum = n
    }
  }
  return `REC-${String(maxNum + 1).padStart(2, '0')}`
}

export async function registerCitizenByKader(
  input: {
    residentName: string
    district: DistrictCilegonApi
    jobInterest: string
    whatsappNumber: string
    isAdultConfirmed: boolean
    consentRecorded: boolean
  },
  actor: JwtActorPayload,
) {
  if (!actor.kaderId) {
    throw new AppError('Sesi kader tidak valid.', 401, 'UNAUTHORIZED')
  }

  // 04A -> 04B: Pembatasan usia minimal 18 tahun (BR-05)
  if (!input.isAdultConfirmed) {
    throw new AppError(
      'Pendaftaran belum bisa dilanjutkan. Warga dapat didaftarkan setelah berusia 18 tahun. Arahkan ke Bursa Kerja Khusus (BKK) di SMK/SMA setempat.',
      400,
      'UNDERAGE_BKK_REDIRECT',
    )
  }

  // UU PDP Pasal 22: persetujuan eksplisit wajib direkam beserta waktu & ID kader
  if (!input.consentRecorded) {
    throw new AppError(
      'Kader wajib membacakan tujuan penggunaan data dan mencatat persetujuan warga.',
      400,
      'CONSENT_REQUIRED',
    )
  }

  if (!isValidIndonesianPhone(input.whatsappNumber)) {
    throw new AppError('Nomor WhatsApp warga tidak valid.', 400, 'INVALID_PHONE')
  }

  const cleanName = sanitizePlainText(input.residentName)
  const cleanInterest = sanitizePlainText(input.jobInterest)
  if (!cleanName || !cleanInterest) {
    throw new AppError('Nama warga dan minat kerja wajib diisi.', 400, 'VALIDATION_ERROR')
  }

  const normalized = normalizePhone(input.whatsappNumber)
  const phoneHash = hashPhone(normalized)
  const now = new Date()
  const deleteAfter = addWorkingDays(now, env.RETENTION_WORKING_DAYS * 2)

  const result = await prisma.$transaction(async (tx) => {
    const registration = await tx.kaderCitizenRegistration.create({
      data: {
        kaderId: actor.kaderId!,
        residentName: cleanName,
        district: input.district,
        jobInterest: cleanInterest,
        whatsappNumber: normalized,
        whatsappHash: phoneHash,
        isAdultConfirmed: true,
        consentRecorded: true,
        consentRecordedAt: now,
        contactDeleteAfter: deleteAfter,
      },
    })

    const recordCode = await nextRecordCode(tx)
    const history = await tx.kaderAssistanceRecord.create({
      data: {
        recordCode,
        kaderId: actor.kaderId!,
        residentName: cleanName,
        activityType: 'Pendampingan pendaftaran',
        district: input.district,
        recordedAt: now,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Pendampingan warga dicatat',
        detail: `${history.recordCode} · ${cleanName} (Kec. ${input.district})`,
        actorId: actor.kaderId!,
        actorRole: 'kader',
        targetType: 'citizen',
        targetId: registration.id,
      },
    })

    return { registration, history }
  })

  return {
    registrationId: result.registration.id,
    recordCode: result.history.recordCode,
    residentName: cleanName,
    kaderId: actor.kaderId,
    district: input.district,
    consentRecordedAt: now.toISOString(),
    identityDocumentsCollected: false,
    message: `Pendaftaran ${cleanName} dicatat atas ID kader ${actor.kaderId} tanpa penyimpanan KTP/KK.`,
  }
}

export async function getKaderRecommendations(district?: DistrictCilegonApi) {
  const now = new Date()
  const where: Prisma.JobListingWhereInput = {
    status: JobStatus.active,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    ...(district ? { district } : {}),
  }

  const jobs = await prisma.jobListing.findMany({
    where,
    orderBy: [{ approvedAt: 'desc' }, { submittedAt: 'desc' }],
    take: 6,
  })

  return {
    items: jobs.map((j) => toPublicJobCardDto(j, now)),
  }
}

export async function buildShareRecommendation(
  params: { jobId: string; residentWhatsapp: string },
  actor: JwtActorPayload,
) {
  if (!actor.kaderId) {
    throw new AppError('Sesi kader tidak valid.', 401, 'UNAUTHORIZED')
  }
  if (!isValidIndonesianPhone(params.residentWhatsapp)) {
    throw new AppError('Nomor WhatsApp warga tidak valid.', 400, 'INVALID_PHONE')
  }

  const job = await prisma.jobListing.findUnique({ where: { id: params.jobId } })
  if (!job || job.status !== JobStatus.active) {
    throw new AppError('Lowongan aktif tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }

  const wageDisplay = formatWage(job.wageAmount, job.wagePeriod)
  const shareLink = buildKaderShareLink(
    params.residentWhatsapp,
    job.title,
    job.district,
    wageDisplay,
  )

  await prisma.telemetryEvent.create({
    data: {
      eventName: 'kader_share',
      jobId: job.id,
      district: job.district,
      category: job.category,
    },
  })

  return {
    jobId: job.id,
    jobTitle: job.title,
    residentWhatsapp: formatDisplayPhone(params.residentWhatsapp),
    whatsappShareLink: shareLink,
    message: `Rekomendasi ${job.title} siap diteruskan ke WhatsApp warga.`,
  }
}

export async function getKaderHistory(kaderId: string) {
  const now = new Date()
  const rows = await prisma.kaderAssistanceRecord.findMany({
    where: { kaderId },
    orderBy: { recordedAt: 'desc' },
  })

  return {
    items: rows.map((row) => ({
      id: row.recordCode,
      resident: row.residentName,
      kaderId: row.kaderId,
      activity: `${row.activityType} · Kec. ${row.district}`,
      activityType: row.activityType,
      district: row.district,
      jobId: row.jobId,
      time: formatWibTimestampLabel(row.recordedAt, now),
      recordedAt: row.recordedAt.toISOString(),
    })),
  }
}
