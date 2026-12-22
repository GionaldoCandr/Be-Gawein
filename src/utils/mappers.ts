import {
  JobCategory,
  ReportReason,
  type JobListing,
} from '@prisma/client'
import type { JobCategoryApi, ReportReasonApi } from '../types/api.js'
import { computeDaysRemaining, formatRelativePublishedLabel } from './date.js'
import { maskPhone } from './phone.js'

const CATEGORY_TO_API: Record<JobCategory, JobCategoryApi> = {
  ART: 'ART',
  Pertukangan: 'Pertukangan',
  Penjaga_Toko: 'Penjaga Toko',
  Bongkar_Muat: 'Bongkar Muat',
  Perkebunan: 'Perkebunan',
  Lainnya: 'Lainnya',
}

const API_TO_CATEGORY: Record<JobCategoryApi, JobCategory> = {
  ART: JobCategory.ART,
  Pertukangan: JobCategory.Pertukangan,
  'Penjaga Toko': JobCategory.Penjaga_Toko,
  'Bongkar Muat': JobCategory.Bongkar_Muat,
  Perkebunan: JobCategory.Perkebunan,
  Lainnya: JobCategory.Lainnya,
}

const REPORT_REASON_TO_API: Record<ReportReason, ReportReasonApi> = {
  FEE_DEMAND: 'Meminta uang atau biaya',
  SCAM_FAKE: 'Lowongan fiktif atau penipuan',
  DISCRIMINATION: 'Diskriminasi usia atau fisik',
}

const API_TO_REPORT_REASON: Record<ReportReasonApi, ReportReason> = {
  'Meminta uang atau biaya': ReportReason.FEE_DEMAND,
  'Lowongan fiktif atau penipuan': ReportReason.SCAM_FAKE,
  'Diskriminasi usia atau fisik': ReportReason.DISCRIMINATION,
}

export function toApiCategory(cat: JobCategory): JobCategoryApi {
  return CATEGORY_TO_API[cat]
}

export function toDbCategory(cat: JobCategoryApi): JobCategory {
  return API_TO_CATEGORY[cat]
}

export function toApiReportReason(reason: ReportReason): ReportReasonApi {
  return REPORT_REASON_TO_API[reason]
}

export function toDbReportReason(reason: ReportReasonApi): ReportReason {
  return API_TO_REPORT_REASON[reason]
}

export interface PublicJobCardDto {
  id: string
  code: string
  title: string
  category: JobCategoryApi
  employerName: string
  district: string
  wageAmount: number
  wagePeriod: string
  scheduleText: string
  breakText?: string
  tasks: string[]
  publishedLabel: string
  daysRemaining: number
  isVerified: boolean
  status: string
  assistedByKaderId?: string
}

export interface PublicJobDetailDto extends PublicJobCardDto {
  whatsappMasked?: string
  canContact: boolean
  disclaimer: string
}

/**
 * Serializer daftar publik: TIDAK PERNAH mengekspose nomor WhatsApp mentah (OWASP A01 anti-scraping).
 */
export function toPublicJobCardDto(job: JobListing, now = new Date()): PublicJobCardDto {
  return {
    id: job.id,
    code: job.code,
    title: job.title,
    category: toApiCategory(job.category),
    employerName: job.employerName,
    district: job.district,
    wageAmount: job.wageAmount,
    wagePeriod: job.wagePeriod,
    scheduleText: job.scheduleText,
    ...(job.breakText ? { breakText: job.breakText } : {}),
    tasks: job.tasks,
    publishedLabel: formatRelativePublishedLabel(job.approvedAt, job.expiresAt, job.status, now),
    daysRemaining: computeDaysRemaining(job.expiresAt, now),
    isVerified: job.isVerified,
    status: job.status,
    ...(job.assistedByKaderId ? { assistedByKaderId: job.assistedByKaderId } : {}),
  }
}

/**
 * Serializer halaman detail: menampilkan kontak tersamar untuk iklan aktif;
 * kontak lengkap hanya diberikan melalui endpoint POST /api/jobs/:id/contact setelah konfirmasi usia 18+.
 */
export function toPublicJobDetailDto(job: JobListing, now = new Date()): PublicJobDetailDto {
  const isActive = job.status === 'active'
  return {
    ...toPublicJobCardDto(job, now),
    ...(isActive && job.whatsappNumber ? { whatsappMasked: maskPhone(job.whatsappNumber) } : {}),
    canContact: isActive && Boolean(job.whatsappNumber),
    disclaimer:
      'GAWEIN bukan lembaga penempatan kerja (LPTKS). Jangan bagikan foto KTP atau KK dan jangan membayar biaya pendaftaran apa pun.',
  }
}
