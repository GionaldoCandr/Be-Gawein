import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { recordTelemetryEvent } from '../services/telemetry.service.js'
import { DISTRICTS_CILEGON, JOB_CATEGORIES } from '../types/api.js'

const telemetrySchema = z.object({
  eventName: z.enum(['view_list', 'open_detail', 'click_contact', 'apply_filter', 'no_results']),
  jobId: z.string().optional(),
  district: z.enum(DISTRICTS_CILEGON).optional(),
  category: z.enum(JOB_CATEGORIES).optional(),
})

export async function handleRecordTelemetry(req: Request, res: Response, next: NextFunction) {
  try {
    const body = telemetrySchema.parse(req.body)
    await recordTelemetryEvent(body)
    res.status(202).json({ recorded: true })
  } catch (err) {
    next(err)
  }
}
