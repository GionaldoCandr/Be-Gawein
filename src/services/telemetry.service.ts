import { prisma } from '../config/prisma.js'
import type { DistrictCilegonApi, JobCategoryApi } from '../types/api.js'
import { toDbCategory } from '../utils/mappers.js'

export async function recordTelemetryEvent(params: {
  eventName: 'view_list' | 'open_detail' | 'click_contact' | 'apply_filter' | 'no_results'
  jobId?: string
  district?: DistrictCilegonApi
  category?: JobCategoryApi
}) {
  await prisma.telemetryEvent.create({
    data: {
      eventName: params.eventName,
      jobId: params.jobId ?? null,
      district: params.district ?? null,
      category: params.category ? toDbCategory(params.category) : null,
    },
  })
}
