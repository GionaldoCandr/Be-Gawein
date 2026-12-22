import { DataRequestStatus, DataRequestType, JobStatus } from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import type { DistrictCilegonApi, JwtActorPayload } from '../types/api.js'
import { addHours, addWorkingDays, formatWibTimestampLabel } from '../utils/date.js'
import { formatDisplayPhone, maskPhone } from '../utils/phone.js'
import { sanitizePlainText } from '../utils/sanitize.js'

/**
 * Layanan Hak Subjek Data UU PDP (06 · Kelola data saya):
 * - Memperlihatkan data minimal yang tersimpan atas nomor WhatsApp terverifikasi
 * - Mengonfirmasi ketiadaan penyimpanan dokumen KTP/KK/CV
 * - Mencatat permintaan pembaruan & penghapusan data dengan SLA maksimal 3×24 jam
 */
export async function getMyStoredData(actor: JwtActorPayload) {
  if (!actor.phoneHash) {
    throw new AppError('Verifikasi OTP WhatsApp diperlukan untuk melihat data Anda.', 401, 'UNAUTHORIZED')
  }

  const now = new Date()
  const [jobs, requests] = await Promise.all([
    prisma.jobListing.findMany({
      where: { whatsappHash: actor.phoneHash },
      orderBy: { submittedAt: 'desc' },
    }),
    prisma.dataRequest.findMany({
      where: { phoneHash: actor.phoneHash },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ])

  const activeJobs = jobs.filter((j) => j.status === JobStatus.active)
  const latestDistrict = jobs[0]?.district ?? actor.district ?? 'Citangkil'

  return {
    whatsappNumber: actor.whatsappNumber
      ? formatDisplayPhone(actor.whatsappNumber)
      : maskPhone(null),
    verified: true,
    district: latestDistrict,
    activeJobsCount: activeJobs.length,
    activeJobsSummary:
      activeJobs.length > 0
        ? `${activeJobs.length} · ${activeJobs[0].title}`
        : '0 · Tidak ada lowongan aktif',
    identityDocumentsAndCv: 'Tidak disimpan',
    retentionPolicy: {
      activeCalendarDays: env.JOB_ACTIVE_DAYS,
      autoDeleteWorkingDays: env.RETENTION_WORKING_DAYS,
      processingSlaHours: 72,
      description: `Nomor WhatsApp dihapus otomatis ${env.RETENTION_WORKING_DAYS} hari kerja setelah lowongan ditutup atau kedaluwarsa. Permintaan perubahan atau penghapusan diproses maksimal 3×24 jam.`,
    },
    listings: jobs.map((j) => ({
      id: j.id,
      code: j.code,
      title: j.title,
      district: j.district,
      status: j.status,
      // AC-06: alasan penolakan hanya terlihat oleh pemilik iklan
      ...(j.status === JobStatus.rejected && j.rejectionReason
        ? { rejectionReason: j.rejectionReason }
        : {}),
      submittedAt: formatWibTimestampLabel(j.submittedAt, now),
    })),
    dataRequests: requests.map((r) => ({
      id: r.id,
      requestType: r.requestType,
      status: r.status,
      note: r.note,
      createdAt: formatWibTimestampLabel(r.createdAt, now),
    })),
  }
}

export async function createUpdateDataRequest(
  params: { district?: DistrictCilegonApi; note?: string },
  actor: JwtActorPayload,
) {
  if (!actor.phoneHash) {
    throw new AppError('Verifikasi OTP WhatsApp diperlukan.', 401, 'UNAUTHORIZED')
  }

  const now = new Date()
  const slaDueAt = addHours(now, 72)
  const cleanNote = sanitizePlainText(params.note ?? '') || 'Permintaan pembaruan data oleh pemilik nomor'

  const created = await prisma.$transaction(async (tx) => {
    const req = await tx.dataRequest.create({
      data: {
        phoneHash: actor.phoneHash!,
        phoneMasked: maskPhone(actor.whatsappNumber),
        requestType: DataRequestType.update_data,
        requestedDistrict: params.district ?? null,
        note: cleanNote,
        status: DataRequestStatus.pending,
        slaDueAt,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Permintaan perbarui data dicatat',
        detail: `${maskPhone(actor.whatsappNumber)} · Target maks 3×24 jam`,
        actorId: 'OWNER',
        actorRole: actor.role,
        targetType: 'data_request',
        targetId: req.id,
      },
    })

    return req
  })

  return {
    id: created.id,
    status: created.status,
    slaHours: 72,
    slaDueAt: slaDueAt.toISOString(),
    message: 'Permintaan untuk memperbarui data diproses maksimal 3×24 jam.',
  }
}

export async function createDeleteAndCloseRequest(
  params: { note?: string },
  actor: JwtActorPayload,
) {
  if (!actor.phoneHash) {
    throw new AppError('Verifikasi OTP WhatsApp diperlukan.', 401, 'UNAUTHORIZED')
  }

  const now = new Date()
  const slaDueAt = addHours(now, 72)
  const deleteAfter = addWorkingDays(now, env.RETENTION_WORKING_DAYS)
  const cleanNote =
    sanitizePlainText(params.note ?? '') ||
    'Permintaan penutupan lowongan dan penghapusan nomor WhatsApp oleh pemilik data'

  const result = await prisma.$transaction(async (tx) => {
    const closedResult = await tx.jobListing.updateMany({
      where: {
        whatsappHash: actor.phoneHash,
        status: { in: [JobStatus.active, JobStatus.pending, JobStatus.high_risk] },
      },
      data: {
        status: JobStatus.closed,
        isVerified: false,
        closedAt: now,
        contactHiddenAt: now,
        contactDeleteAfter: deleteAfter,
      },
    })

    const req = await tx.dataRequest.create({
      data: {
        phoneHash: actor.phoneHash!,
        phoneMasked: maskPhone(actor.whatsappNumber),
        requestType: DataRequestType.delete_and_close,
        note: cleanNote,
        status: DataRequestStatus.pending,
        slaDueAt,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Permintaan tutup lowongan & hapus nomor dicatat',
        detail: `${maskPhone(actor.whatsappNumber)} · ${closedResult.count} lowongan ditutup · SLA 3×24 jam`,
        actorId: 'OWNER',
        actorRole: actor.role,
        targetType: 'data_request',
        targetId: req.id,
      },
    })

    return { req, closedCount: closedResult.count }
  })

  return {
    id: result.req.id,
    closedListingsCount: result.closedCount,
    status: result.req.status,
    slaHours: 72,
    slaDueAt: slaDueAt.toISOString(),
    message:
      'Permintaan penutupan lowongan dan penghapusan nomor diproses maksimal 3×24 jam.',
  }
}
