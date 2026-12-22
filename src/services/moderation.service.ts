import {
  DataRequestStatus,
  DataRequestType,
  JobStatus,
  ModerationRiskLevel,
  ReportStatus,
} from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import type { JwtActorPayload } from '../types/api.js'
import {
  addCalendarDays,
  addWorkingDays,
  computeHoursRemaining,
  formatWage,
  formatWibTimestampLabel,
} from '../utils/date.js'
import { toApiReportReason } from '../utils/mappers.js'
import { maskPhone } from '../utils/phone.js'
import { sanitizePlainText } from '../utils/sanitize.js'

export async function getModerationSummary() {
  const now = new Date()
  const [pendingCount, highRiskCount, openReports, activeJobsCount] = await Promise.all([
    prisma.jobListing.count({
      where: { status: { in: [JobStatus.pending, JobStatus.high_risk] } },
    }),
    prisma.jobListing.count({
      where: { status: JobStatus.high_risk },
    }),
    prisma.citizenReport.findMany({
      where: { status: ReportStatus.open },
      orderBy: { slaDueAt: 'asc' },
      select: { slaDueAt: true },
    }),
    prisma.jobListing.count({
      where: { status: JobStatus.active },
    }),
  ])

  const oldestReportRemainingHours =
    openReports.length > 0 ? computeHoursRemaining(openReports[0].slaDueAt, now) : 0

  return {
    pendingCount,
    highRiskCount,
    openReportsCount: openReports.length,
    oldestReportRemainingHours,
    activeJobsCount,
    moderationTargetHours: 24,
    reportTargetHours: 48,
  }
}

export async function getModerationQueue() {
  const now = new Date()
  const rows = await prisma.jobListing.findMany({
    where: {
      status: { in: [JobStatus.pending, JobStatus.high_risk] },
    },
    orderBy: [{ riskLevel: 'desc' }, { submittedAt: 'asc' }],
  })

  return {
    items: rows.map((job) => ({
      id: job.id,
      code: job.code,
      title: job.title,
      employerName: job.employerName,
      district: job.district,
      wageDisplay: formatWage(job.wageAmount, job.wagePeriod),
      riskLevel: job.riskLevel === ModerationRiskLevel.high_risk ? 'high_risk' : 'normal',
      ...(job.flaggedReason ? { flaggedReason: job.flaggedReason } : {}),
      flaggedPhrases: job.flaggedPhrases,
      excerpt: `“${job.tasksDescription.slice(0, 120)}${job.tasksDescription.length > 120 ? ' …' : ''}”`,
      submittedAt: formatWibTimestampLabel(job.submittedAt, now),
      remainingSlaHours: computeHoursRemaining(job.moderationSlaDueAt, now),
    })),
  }
}

export async function approveJob(jobId: string, actor: JwtActorPayload) {
  const modId = actor.moderatorId ?? 'MOD-01'
  const existing = await prisma.jobListing.findUnique({ where: { id: jobId } })
  if (!existing) {
    throw new AppError('Lowongan di antrean tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }
  if (existing.status !== JobStatus.pending && existing.status !== JobStatus.high_risk) {
    throw new AppError('Lowongan ini tidak sedang menunggu moderasi.', 400, 'INVALID_JOB_STATUS')
  }

  const now = new Date()
  const expiresAt = addCalendarDays(now, env.JOB_ACTIVE_DAYS)

  const updated = await prisma.$transaction(async (tx) => {
    const job = await tx.jobListing.update({
      where: { id: jobId },
      data: {
        status: JobStatus.active,
        isVerified: true,
        approvedAt: now,
        expiresAt,
        rejectionReason: null,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Lowongan disetujui',
        detail: `${job.code} · ${job.title}`,
        actorId: modId,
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
    expiresAt: expiresAt.toISOString(),
    message: `Lowongan lolos moderasi dan ditayangkan selama ${env.JOB_ACTIVE_DAYS} hari. Tindakan dicatat di log audit.`,
  }
}

export async function rejectJob(jobId: string, reasonInput: string, actor: JwtActorPayload) {
  const modId = actor.moderatorId ?? 'MOD-01'
  const reason = sanitizePlainText(reasonInput)
  if (!reason) {
    throw new AppError('Alasan penolakan wajib diisi.', 400, 'REASON_REQUIRED')
  }

  const existing = await prisma.jobListing.findUnique({ where: { id: jobId } })
  if (!existing) {
    throw new AppError('Lowongan di antrean tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }
  if (existing.status !== JobStatus.pending && existing.status !== JobStatus.high_risk) {
    throw new AppError('Lowongan ini tidak sedang menunggu moderasi.', 400, 'INVALID_JOB_STATUS')
  }

  const now = new Date()
  const deleteAfter = addWorkingDays(now, env.RETENTION_WORKING_DAYS)

  const updated = await prisma.$transaction(async (tx) => {
    const job = await tx.jobListing.update({
      where: { id: jobId },
      data: {
        status: JobStatus.rejected,
        isVerified: false,
        rejectionReason: reason,
        contactHiddenAt: now,
        contactDeleteAfter: deleteAfter,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Lowongan ditolak',
        detail: `${job.code} · Alasan privat dikirim ke pemberi kerja`,
        actorId: modId,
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
    message: 'Alasan penolakan dicatat dan dikirim secara privat kepada pemberi kerja (tidak tampil ke publik).',
  }
}

export async function listCitizenReports(statusFilter?: 'open' | 'all') {
  const now = new Date()
  const rows = await prisma.citizenReport.findMany({
    where: statusFilter === 'all' ? {} : { status: ReportStatus.open },
    include: {
      job: {
        select: {
          id: true,
          code: true,
          title: true,
          status: true,
          district: true,
        },
      },
    },
    orderBy: [{ status: 'asc' }, { slaDueAt: 'asc' }],
  })

  return {
    items: rows.map((rep) => ({
      id: rep.id,
      code: rep.code,
      jobId: rep.jobId,
      jobCode: rep.job.code,
      title: rep.job.title,
      reason: toApiReportReason(rep.reason),
      evidenceSummary: rep.evidenceSummary,
      status: rep.status,
      remainingHours: computeHoursRemaining(rep.slaDueAt, now),
      createdAt: formatWibTimestampLabel(rep.createdAt, now),
    })),
  }
}

/**
 * RBAC: hanya Moderator Admin yang dapat menurunkan iklan dan memblokir nomor pemasang secara permanen (BR-02).
 */
export async function takedownAndBlockReport(
  reportId: string,
  noteInput: string | undefined,
  actor: JwtActorPayload,
) {
  const modId = actor.moderatorId ?? 'MOD-01'
  const report = await prisma.citizenReport.findUnique({
    where: { id: reportId },
    include: { job: true },
  })
  if (!report) {
    throw new AppError('Laporan masyarakat tidak ditemukan.', 404, 'REPORT_NOT_FOUND')
  }

  const now = new Date()
  const deleteAfter = addWorkingDays(now, env.RETENTION_WORKING_DAYS)
  const note = sanitizePlainText(noteInput ?? '') || 'Iklan diturunkan & nomor diblokir sesuai laporan warga.'

  await prisma.$transaction(async (tx) => {
    await tx.jobListing.update({
      where: { id: report.jobId },
      data: {
        status: JobStatus.closed,
        isVerified: false,
        closedAt: now,
        contactHiddenAt: now,
        contactDeleteAfter: deleteAfter,
      },
    })

    if (report.job.whatsappHash) {
      await tx.blockedPhone.upsert({
        where: { phoneHash: report.job.whatsappHash },
        update: {
          reason: note,
          blockedByModId: modId,
          reportId: report.id,
        },
        create: {
          phoneHash: report.job.whatsappHash,
          phoneMasked: maskPhone(report.job.whatsappNumber),
          reason: note,
          blockedByModId: modId,
          reportId: report.id,
        },
      })

      // Tutup lowongan aktif/pending lain yang memakai nomor terblokir tersebut
      await tx.jobListing.updateMany({
        where: {
          whatsappHash: report.job.whatsappHash,
          id: { not: report.jobId },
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
    }

    await tx.citizenReport.update({
      where: { id: report.id },
      data: {
        status: ReportStatus.resolved_takedown,
        resolutionNote: note,
        resolvedByModId: modId,
        resolvedAt: now,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Iklan diturunkan & nomor diblokir',
        detail: `${report.code} · ${report.job.code} (${report.job.title})`,
        actorId: modId,
        actorRole: actor.role,
        targetType: 'report',
        targetId: report.id,
      },
    })
  })

  return {
    reportId: report.id,
    code: report.code,
    jobId: report.jobId,
    status: 'resolved_takedown',
    message: 'Iklan diturunkan dan nomor pemasang diblokir. Tindakan dicatat di log audit.',
  }
}

export async function dismissReport(
  reportId: string,
  noteInput: string | undefined,
  actor: JwtActorPayload,
) {
  const modId = actor.moderatorId ?? 'MOD-01'
  const report = await prisma.citizenReport.findUnique({ where: { id: reportId } })
  if (!report) {
    throw new AppError('Laporan masyarakat tidak ditemukan.', 404, 'REPORT_NOT_FOUND')
  }

  const now = new Date()
  const note = sanitizePlainText(noteInput ?? '') || 'Tidak ditemukan pelanggaran setelah peninjauan.'

  await prisma.$transaction(async (tx) => {
    await tx.citizenReport.update({
      where: { id: reportId },
      data: {
        status: ReportStatus.dismissed,
        resolutionNote: note,
        resolvedByModId: modId,
        resolvedAt: now,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Laporan warga ditutup tanpa pelanggaran',
        detail: `${report.code} · ${note}`,
        actorId: modId,
        actorRole: actor.role,
        targetType: 'report',
        targetId: report.id,
      },
    })
  })

  return {
    reportId: report.id,
    status: 'dismissed',
    message: 'Laporan ditandai selesai tanpa penurunan iklan.',
  }
}

export async function listAuditLogs(limit = 20) {
  const now = new Date()
  const safeLimit = Math.min(100, Math.max(1, limit))
  const rows = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: safeLimit,
  })

  return {
    items: rows.map((log) => ({
      id: log.id,
      action: log.action,
      detail: log.detail,
      timestampLabel: formatWibTimestampLabel(log.createdAt, now),
      actorId: log.actorId,
      actorRole: log.actorRole,
      createdAt: log.createdAt.toISOString(),
    })),
  }
}

export async function listDataRequests() {
  const now = new Date()
  const rows = await prisma.dataRequest.findMany({
    orderBy: [{ status: 'asc' }, { slaDueAt: 'asc' }],
    take: 50,
  })

  return {
    items: rows.map((req) => ({
      id: req.id,
      phoneMasked: req.phoneMasked,
      requestType: req.requestType,
      requestedDistrict: req.requestedDistrict,
      note: req.note,
      status: req.status,
      remainingSlaHours: computeHoursRemaining(req.slaDueAt, now),
      createdAt: formatWibTimestampLabel(req.createdAt, now),
    })),
  }
}

export async function processDataRequest(
  requestId: string,
  status: 'completed' | 'rejected',
  actor: JwtActorPayload,
) {
  const modId = actor.moderatorId ?? 'MOD-01'
  const existing = await prisma.dataRequest.findUnique({ where: { id: requestId } })
  if (!existing) {
    throw new AppError('Permintaan data tidak ditemukan.', 404, 'DATA_REQUEST_NOT_FOUND')
  }

  const now = new Date()
  const updated = await prisma.$transaction(async (tx) => {
    const req = await tx.dataRequest.update({
      where: { id: requestId },
      data: {
        status: status === 'completed' ? DataRequestStatus.completed : DataRequestStatus.rejected,
        processedByModId: modId,
        processedAt: now,
      },
    })

    if (status === 'completed' && existing.requestType === DataRequestType.delete_and_close) {
      await tx.jobListing.updateMany({
        where: { whatsappHash: existing.phoneHash },
        data: {
          status: JobStatus.closed,
          isVerified: false,
          whatsappNumber: null,
          whatsappHash: null,
          contactHiddenAt: now,
          contactDeletedAt: now,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        action: `Permintaan subjek data (${existing.requestType}) ${status === 'completed' ? 'dipenuhi' : 'ditolak'}`,
        detail: `${existing.phoneMasked} · SLA 3×24 jam`,
        actorId: modId,
        actorRole: actor.role,
        targetType: 'data_request',
        targetId: existing.id,
      },
    })

    return req
  })

  return {
    id: updated.id,
    status: updated.status,
    processedAt: now.toISOString(),
  }
}

/**
 * Metrik KPI MVP agregat tanpa PII (Bagian 12 Google Doc).
 */
export async function getMvpMetrics() {
  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

  const [
    activeVerifiedCount,
    openDetailCount,
    contactClickCount,
    moderatedJobs,
    resolvedReports,
    totalReports,
  ] = await Promise.all([
    prisma.jobListing.count({ where: { status: JobStatus.active, isVerified: true } }),
    prisma.telemetryEvent.count({ where: { eventName: 'open_detail', createdAt: { gte: sevenDaysAgo } } }),
    prisma.telemetryEvent.count({ where: { eventName: 'click_contact', createdAt: { gte: sevenDaysAgo } } }),
    prisma.jobListing.findMany({
      where: { approvedAt: { not: null } },
      select: { submittedAt: true, approvedAt: true },
      take: 100,
    }),
    prisma.citizenReport.count({
      where: { status: { in: [ReportStatus.resolved_takedown, ReportStatus.dismissed] } },
    }),
    prisma.citizenReport.count(),
  ])

  const avgModerationHours =
    moderatedJobs.length > 0
      ? Number(
          (
            moderatedJobs.reduce(
              (acc, j) => acc + (j.approvedAt!.getTime() - j.submittedAt.getTime()) / (1000 * 60 * 60),
              0,
            ) / moderatedJobs.length
          ).toFixed(2),
        )
      : 0

  const detailToContactRatioPercent =
    openDetailCount > 0 ? Number(((contactClickCount / openDetailCount) * 100).toFixed(1)) : 0

  return {
    activeVerifiedJobs: activeVerifiedCount,
    avgModerationHours,
    detailToContactRatioPercent,
    openDetailEvents7d: openDetailCount,
    contactClickEvents7d: contactClickCount,
    reportsHandledCount: resolvedReports,
    reportsTotalCount: totalReports,
  }
}
