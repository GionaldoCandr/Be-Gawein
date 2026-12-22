import { JobStatus, ModerationRiskLevel, Prisma } from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import type {
  DistrictCilegonApi,
  JobCategoryApi,
  JwtActorPayload,
} from '../types/api.js'
import {
  addHours,
  addWorkingDays,
  formatWibTimestampLabel,
} from '../utils/date.js'
import {
  toApiCategory,
  toDbCategory,
  toPublicJobCardDto,
  toPublicJobDetailDto,
} from '../utils/mappers.js'
import {
  buildWhatsappLink,
  formatDisplayPhone,
  hashPhone,
  normalizePhone,
} from '../utils/phone.js'
import { sanitizePlainText } from '../utils/sanitize.js'
import {
  parseTasksList,
  validateJobSubmission,
  type CreateJobInput,
} from './validation.service.js'

export interface ListPublicJobsParams {
  district?: string
  category?: string
  q?: string
  page?: number
  limit?: number
}

async function nextJobCode(tx: Prisma.TransactionClient): Promise<string> {
  const existing = await tx.jobListing.findMany({
    select: { code: true },
  })
  let maxNum = 100
  for (const row of existing) {
    const match = row.code.match(/(\d+)$/)
    if (match) {
      const n = Number.parseInt(match[1], 10)
      if (n > maxNum) maxNum = n
    }
  }
  return `#LKR-${maxNum + 1}`
}

async function nextKaderRecordCode(tx: Prisma.TransactionClient): Promise<string> {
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

/**
 * Daftar lowongan publik (kronologis murni tanpa scoring usia atau popularitas - Audit Etika AI 4.1).
 */
export async function listPublicJobs(params: ListPublicJobsParams) {
  const now = new Date()
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(50, Math.max(1, params.limit ?? 6))
  const skip = (page - 1) * limit

  const where: Prisma.JobListingWhereInput = {
    status: JobStatus.active,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  }

  if (params.district && params.district !== 'Semua kecamatan' && params.district !== 'Semua') {
    where.district = params.district as DistrictCilegonApi
  }

  if (params.category && params.category !== 'Semua') {
    where.category = toDbCategory(params.category as JobCategoryApi)
  }

  const query = params.q ? sanitizePlainText(params.q) : ''
  if (query) {
    where.AND = [
      {
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { employerName: { contains: query, mode: 'insensitive' } },
          { tasksDescription: { contains: query, mode: 'insensitive' } },
        ],
      },
    ]
  }

  const [total, rows] = await Promise.all([
    prisma.jobListing.count({ where }),
    prisma.jobListing.findMany({
      where,
      orderBy: [{ approvedAt: 'desc' }, { submittedAt: 'desc' }],
      skip,
      take: limit,
    }),
  ])

  return {
    items: rows.map((job) => toPublicJobCardDto(job, now)),
    total,
    page,
    limit,
    hasMore: skip + rows.length < total,
    updatedAtLabel: formatWibTimestampLabel(now, now),
  }
}

export async function getPublicJobById(id: string) {
  const now = new Date()
  const job = await prisma.jobListing.findFirst({
    where: {
      OR: [{ id }, { code: id.startsWith('#') ? id : `#${id.toUpperCase()}` }],
    },
  })

  if (!job) {
    throw new AppError('Lowongan tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }

  // AC-05: Lowongan menunggu moderasi / ditolak tidak tampil ke publik
  if (
    job.status !== JobStatus.active &&
    job.status !== JobStatus.expired &&
    job.status !== JobStatus.closed
  ) {
    throw new AppError('Lowongan tidak tersedia untuk publik.', 404, 'JOB_NOT_FOUND')
  }

  return toPublicJobDetailDto(job, now)
}

export async function requestWhatsappContact(jobId: string, confirmed18Plus: boolean) {
  if (!confirmed18Plus) {
    throw new AppError(
      'GAWEIN hanya untuk pengguna berusia minimal 18 tahun. Untuk info kerja dan magang yang aman, datangi Bursa Kerja Khusus (BKK) di SMK/SMA Anda.',
      400,
      'UNDERAGE_BKK_REDIRECT',
    )
  }

  const now = new Date()
  const job = await prisma.jobListing.findUnique({ where: { id: jobId } })
  if (!job) {
    throw new AppError('Lowongan tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }

  if (job.status !== JobStatus.active || (job.expiresAt && job.expiresAt <= now)) {
    throw new AppError(
      'Lowongan sudah tidak aktif sehingga nomor kontak disembunyikan.',
      410,
      'JOB_INACTIVE',
    )
  }

  if (!job.whatsappNumber) {
    throw new AppError('Nomor kontak tidak tersedia.', 404, 'CONTACT_UNAVAILABLE')
  }

  await prisma.telemetryEvent.create({
    data: {
      eventName: 'click_contact',
      jobId: job.id,
      district: job.district,
      category: job.category,
    },
  })

  return {
    jobId: job.id,
    whatsappNumber: formatDisplayPhone(job.whatsappNumber),
    whatsappLink: buildWhatsappLink(job.whatsappNumber, job.title),
    externalNotice: 'Pesan dikirim langsung melalui WhatsApp, di luar GAWEIN. Percakapan tidak disimpan.',
  }
}

export async function createJobListing(input: CreateJobInput, actor: JwtActorPayload) {
  const validation = validateJobSubmission(input)
  if (!validation.canSubmit) {
    throw new AppError(
      validation.errors[0]?.message ?? 'Pengajuan lowongan belum valid.',
      400,
      'JOB_VALIDATION_FAILED',
      { errors: validation.errors, warnings: validation.warnings },
    )
  }

  const normalizedPhone = normalizePhone(input.whatsappNumber)
  const phoneHash = hashPhone(normalizedPhone)

  if (actor.role === 'citizen' && actor.phoneHash && actor.phoneHash !== phoneHash) {
    throw new AppError(
      'Nomor WhatsApp pada lowongan harus sama dengan nomor yang telah diverifikasi OTP.',
      403,
      'PHONE_MISMATCH',
    )
  }

  if (actor.role === 'kader' && !input.residentConsentConfirmed) {
    throw new AppError(
      'Persetujuan warga wajib dicatat oleh kader sebelum memasang lowongan atas nama warga.',
      400,
      'RESIDENT_CONSENT_REQUIRED',
    )
  }

  const blocked = await prisma.blockedPhone.findUnique({ where: { phoneHash } })
  if (blocked) {
    throw new AppError(
      'Nomor WhatsApp ini diblokir karena pelanggaran kebijakan bebas biaya atau penipuan.',
      403,
      'PHONE_BLOCKED',
    )
  }

  const now = new Date()
  const cleanTitle = sanitizePlainText(input.title)
  const cleanEmployer = sanitizePlainText(input.employerName || '') || 'Pemberi Kerja'
  const cleanSchedule = sanitizePlainText(input.scheduleText)
  const cleanBreak = input.breakText ? sanitizePlainText(input.breakText) : undefined
  const cleanTasksDesc = sanitizePlainText(input.tasksDescription)
  const parsedTasks = parseTasksList(cleanTasksDesc)
  const isHighRisk = validation.requiresHighRiskReview

  const created = await prisma.$transaction(async (tx) => {
    const code = await nextJobCode(tx)
    const job = await tx.jobListing.create({
      data: {
        code,
        title: cleanTitle,
        category: toDbCategory(input.category),
        employerName: cleanEmployer,
        district: input.district,
        wageAmount: Math.round(input.wageAmount!),
        wagePeriod: input.wagePeriod,
        scheduleText: cleanSchedule,
        breakText: cleanBreak,
        tasks: parsedTasks,
        tasksDescription: cleanTasksDesc,
        whatsappNumber: normalizedPhone,
        whatsappHash: phoneHash,
        consentAccepted: true,
        consentRecordedAt: now,
        isVerified: false,
        status: isHighRisk ? JobStatus.high_risk : JobStatus.pending,
        riskLevel: isHighRisk ? ModerationRiskLevel.high_risk : ModerationRiskLevel.normal,
        flaggedReason: validation.flaggedReason ?? null,
        flaggedPhrases: validation.flaggedPhrases,
        assistedByKaderId: actor.role === 'kader' ? actor.kaderId : null,
        residentConsentConfirmed: actor.role === 'kader' ? Boolean(input.residentConsentConfirmed) : false,
        submittedAt: now,
        moderationSlaDueAt: addHours(now, 24),
      },
    })

    if (actor.role === 'kader' && actor.kaderId) {
      const recordCode = await nextKaderRecordCode(tx)
      await tx.kaderAssistanceRecord.create({
        data: {
          recordCode,
          kaderId: actor.kaderId,
          residentName: cleanEmployer,
          activityType: 'Pasang lowongan untuk warga',
          district: input.district,
          jobId: job.id,
          recordedAt: now,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        action: isHighRisk ? 'Lowongan masuk antrean risiko tinggi' : 'Lowongan masuk antrean moderasi',
        detail: `${job.code} · ${job.title}`,
        actorId: actor.role === 'kader' ? (actor.kaderId ?? 'KADER') : 'OWNER',
        actorRole: actor.role,
        targetType: 'job',
        targetId: job.id,
      },
    })

    await tx.telemetryEvent.create({
      data: {
        eventName: 'submit_listing',
        jobId: job.id,
        district: job.district,
        category: job.category,
      },
    })

    return job
  })

  return {
    id: created.id,
    code: created.code,
    status: created.status,
    riskLevel: created.riskLevel,
    requiresHighRiskReview: isHighRisk,
    warnings: validation.warnings,
    moderationSlaHours: 24,
    message: isHighRisk
      ? 'Lowongan memuat syarat yang perlu ditinjau (usia, jenis kelamin, atau penampilan). Moderator meninjaunya lebih dulu, paling lambat 24 jam.'
      : 'Lowongan dikirim untuk pra-moderasi dan ditinjau paling lambat 24 jam.',
  }
}

/**
 * BR-04: Pembaruan lowongan oleh pemilik memicu peninjauan ulang jika mengubah upah, tugas, atau lokasi.
 */
export async function updateOwnedJob(
  jobId: string,
  input: Partial<CreateJobInput>,
  actor: JwtActorPayload,
) {
  const existing = await prisma.jobListing.findUnique({ where: { id: jobId } })
  if (!existing) {
    throw new AppError('Lowongan tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }

  if (!actor.phoneHash || existing.whatsappHash !== actor.phoneHash) {
    throw new AppError('Anda tidak berhak mengubah lowongan ini.', 403, 'FORBIDDEN_OWNER')
  }

  const merged: CreateJobInput = {
    title: input.title ?? existing.title,
    category: input.category ?? toApiCategory(existing.category),
    employerName: input.employerName ?? existing.employerName,
    district: input.district ?? existing.district,
    wageAmount: input.wageAmount ?? existing.wageAmount,
    wagePeriod: input.wagePeriod ?? existing.wagePeriod,
    scheduleText: input.scheduleText ?? existing.scheduleText,
    breakText: input.breakText ?? existing.breakText ?? undefined,
    tasksDescription: input.tasksDescription ?? existing.tasksDescription,
    whatsappNumber: existing.whatsappNumber ?? actor.whatsappNumber ?? '',
    consentAccepted: true,
  }

  const validation = validateJobSubmission(merged)
  if (!validation.canSubmit) {
    throw new AppError(
      validation.errors[0]?.message ?? 'Perubahan lowongan tidak valid.',
      400,
      'JOB_VALIDATION_FAILED',
      { errors: validation.errors, warnings: validation.warnings },
    )
  }

  const now = new Date()
  const isHighRisk = validation.requiresHighRiskReview
  const cleanTitle = sanitizePlainText(merged.title)
  const cleanTasksDesc = sanitizePlainText(merged.tasksDescription)

  const updated = await prisma.$transaction(async (tx) => {
    const job = await tx.jobListing.update({
      where: { id: jobId },
      data: {
        title: cleanTitle,
        category: toDbCategory(merged.category),
        employerName: sanitizePlainText(merged.employerName || existing.employerName),
        district: merged.district,
        wageAmount: Math.round(merged.wageAmount!),
        wagePeriod: merged.wagePeriod,
        scheduleText: sanitizePlainText(merged.scheduleText),
        breakText: merged.breakText ? sanitizePlainText(merged.breakText) : null,
        tasks: parseTasksList(cleanTasksDesc),
        tasksDescription: cleanTasksDesc,
        isVerified: false,
        status: isHighRisk ? JobStatus.high_risk : JobStatus.pending,
        riskLevel: isHighRisk ? ModerationRiskLevel.high_risk : ModerationRiskLevel.normal,
        flaggedReason: validation.flaggedReason ?? null,
        flaggedPhrases: validation.flaggedPhrases,
        rejectionReason: null,
        moderationSlaDueAt: addHours(now, 24),
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Lowongan diperbarui dan masuk moderasi ulang',
        detail: `${job.code} · ${job.title}`,
        actorId: 'OWNER',
        actorRole: actor.role,
        targetType: 'job',
        targetId: job.id,
      },
    })

    return job
  })

  return {
    id: updated.id,
    code: updated.code,
    status: updated.status,
    requiresHighRiskReview: isHighRisk,
    message: 'Perubahan lowongan dicatat dan masuk antrean peninjauan ulang (maksimal 24 jam).',
  }
}

export async function closeOwnedJob(jobId: string, actor: JwtActorPayload) {
  const existing = await prisma.jobListing.findUnique({ where: { id: jobId } })
  if (!existing) {
    throw new AppError('Lowongan tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }

  if (!actor.phoneHash || existing.whatsappHash !== actor.phoneHash) {
    throw new AppError('Anda tidak berhak menutup lowongan ini.', 403, 'FORBIDDEN_OWNER')
  }

  const now = new Date()
  const deleteAfter = addWorkingDays(now, env.RETENTION_WORKING_DAYS)

  await prisma.$transaction(async (tx) => {
    await tx.jobListing.update({
      where: { id: jobId },
      data: {
        status: JobStatus.closed,
        isVerified: false,
        closedAt: now,
        contactHiddenAt: now,
        contactDeleteAfter: deleteAfter,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Lowongan ditutup pemberi kerja',
        detail: `${existing.code} · ${existing.title}`,
        actorId: 'OWNER',
        actorRole: actor.role,
        targetType: 'job',
        targetId: existing.id,
      },
    })
  })

  return {
    id: existing.id,
    code: existing.code,
    status: 'closed',
    contactHiddenAt: now.toISOString(),
    contactDeleteAfter: deleteAfter.toISOString(),
    message:
      'Lowongan telah ditutup. Nomor kontak disembunyikan dari publik dan dijadwalkan terhapus permanen dalam 14 hari kerja.',
  }
}
