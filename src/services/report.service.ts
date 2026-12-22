import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import type { ReportReasonApi } from '../types/api.js'
import { addHours } from '../utils/date.js'
import { toDbReportReason } from '../utils/mappers.js'
import { sanitizePlainText } from '../utils/sanitize.js'

async function nextReportCode(tx: Prisma.TransactionClient): Promise<string> {
  const existing = await tx.citizenReport.findMany({
    select: { code: true },
  })
  let maxNum = 20
  for (const row of existing) {
    const match = row.code.match(/(\d+)$/)
    if (match) {
      const n = Number.parseInt(match[1], 10)
      if (n > maxNum) maxNum = n
    }
  }
  return `#ADU-${String(maxNum + 1).padStart(3, '0')}`
}

/**
 * Laporan anonim warga (FR-07, US-06, S5):
 * Tidak menyimpan IP, nama, atau nomor WA pelapor (100% anonim).
 */
export async function createAnonymousReport(params: {
  jobId: string
  reason: ReportReasonApi
  evidenceSummary?: string
}) {
  const job = await prisma.jobListing.findUnique({ where: { id: params.jobId } })
  if (!job) {
    throw new AppError('Lowongan yang dilaporkan tidak ditemukan.', 404, 'JOB_NOT_FOUND')
  }

  const now = new Date()
  const slaDueAt = addHours(now, 48)
  const cleanEvidence =
    sanitizePlainText(params.evidenceSummary ?? '') ||
    `Pengaduan terkait: ${params.reason} pada lowongan ${job.title}.`

  const report = await prisma.$transaction(async (tx) => {
    const code = await nextReportCode(tx)
    const created = await tx.citizenReport.create({
      data: {
        code,
        jobId: job.id,
        reason: toDbReportReason(params.reason),
        evidenceSummary: cleanEvidence,
        jobStatusAtReport: job.status,
        slaDueAt,
      },
    })

    await tx.auditLog.create({
      data: {
        action: 'Laporan warga diterima (anonim)',
        detail: `${created.code} · ${job.code} (${params.reason})`,
        actorId: 'ANONIM',
        actorRole: 'citizen',
        targetType: 'report',
        targetId: created.id,
      },
    })

    await tx.telemetryEvent.create({
      data: {
        eventName: 'submit_report',
        jobId: job.id,
        district: job.district,
        category: job.category,
      },
    })

    return created
  })

  return {
    id: report.id,
    code: report.code,
    reason: params.reason,
    jobStatusAtReport: job.status,
    slaHours: 48,
    message:
      'Moderator akan meninjau laporan Anda dalam waktu maksimal 48 jam. Identitas Anda tidak ditampilkan.',
  }
}
