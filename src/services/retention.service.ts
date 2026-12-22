import { JobStatus } from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { addWorkingDays } from '../utils/date.js'

export interface RetentionSummary {
  expiredJobsCount: number
  scrubbedJobContactsCount: number
  scrubbedCitizenContactsCount: number
  executedAt: string
}

/**
 * Menjalankan kebijakan retensi data otomatis (UU PDP & BR-06):
 * 1. Mengubah lowongan aktif yang melewati 14 hari kalender menjadi status `expired`,
 *    menyembunyikan kontak dari publik, dan menjadwalkan penghapusan permanen 14 hari kerja kemudian.
 * 2. Menghapus permanen nomor WhatsApp (`whatsappNumber = null`, `whatsappHash = null`)
 *    pada lowongan dan pendaftaran warga yang sudah melewati 14 hari kerja setelah selesai/kedaluwarsa.
 */
export async function runRetentionCleanup(now = new Date()): Promise<RetentionSummary> {
  const activeToExpire = await prisma.jobListing.findMany({
    where: {
      status: JobStatus.active,
      expiresAt: { lte: now },
    },
    select: { id: true, code: true, title: true },
  })

  if (activeToExpire.length > 0) {
    const deleteAfter = addWorkingDays(now, env.RETENTION_WORKING_DAYS)
    await prisma.$transaction(async (tx) => {
      await tx.jobListing.updateMany({
        where: { id: { in: activeToExpire.map((j) => j.id) } },
        data: {
          status: JobStatus.expired,
          isVerified: false,
          contactHiddenAt: now,
          contactDeleteAfter: deleteAfter,
        },
      })

      await tx.auditLog.create({
        data: {
          action: 'Lowongan kedaluwarsa otomatis',
          detail: `${activeToExpire.length} lowongan melewati masa tayang ${env.JOB_ACTIVE_DAYS} hari`,
          actorId: 'SYSTEM',
          actorRole: 'system',
          targetType: 'system',
        },
      })
    })
  }

  const jobsToScrub = await prisma.jobListing.findMany({
    where: {
      contactDeletedAt: null,
      contactDeleteAfter: { lte: now },
      OR: [{ whatsappNumber: { not: null } }, { whatsappHash: { not: null } }],
    },
    select: { id: true, code: true },
  })

  const citizensToScrub = await prisma.kaderCitizenRegistration.findMany({
    where: {
      contactDeletedAt: null,
      contactDeleteAfter: { lte: now },
      OR: [{ whatsappNumber: { not: null } }, { whatsappHash: { not: null } }],
    },
    select: { id: true },
  })

  if (jobsToScrub.length > 0 || citizensToScrub.length > 0) {
    await prisma.$transaction(async (tx) => {
      if (jobsToScrub.length > 0) {
        await tx.jobListing.updateMany({
          where: { id: { in: jobsToScrub.map((j) => j.id) } },
          data: {
            whatsappNumber: null,
            whatsappHash: null,
            contactDeletedAt: now,
          },
        })
      }

      if (citizensToScrub.length > 0) {
        await tx.kaderCitizenRegistration.updateMany({
          where: { id: { in: citizensToScrub.map((c) => c.id) } },
          data: {
            whatsappNumber: null,
            whatsappHash: null,
            contactDeletedAt: now,
          },
        })
      }

      const totalScrubbed = jobsToScrub.length + citizensToScrub.length
      const codesPreview = jobsToScrub
        .slice(0, 3)
        .map((j) => j.code)
        .join(', ')

      await tx.auditLog.create({
        data: {
          action: 'Kontak dihapus otomatis',
          detail: `${totalScrubbed} kontak kedaluwarsa dihapus setelah retensi ${env.RETENTION_WORKING_DAYS} hari kerja${codesPreview ? ` (${codesPreview})` : ''}`,
          actorId: 'SYSTEM',
          actorRole: 'system',
          targetType: 'system',
        },
      })
    })
  }

  return {
    expiredJobsCount: activeToExpire.length,
    scrubbedJobContactsCount: jobsToScrub.length,
    scrubbedCitizenContactsCount: citizensToScrub.length,
    executedAt: now.toISOString(),
  }
}
