import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import {
  closeOwnedJob,
  createJobListing,
  getPublicJobById,
  listPublicJobs,
  requestWhatsappContact,
  updateOwnedJob,
} from '../services/job.service.js'
import { createAnonymousReport } from '../services/report.service.js'
import {
  DISTRICTS_CILEGON,
  JOB_CATEGORIES,
  REPORT_REASONS,
  WAGE_PERIODS,
} from '../types/api.js'

const listQuerySchema = z.object({
  district: z.string().optional(),
  category: z.string().optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(50).optional(),
})

const createJobSchema = z.object({
  title: z.string(),
  category: z.enum(JOB_CATEGORIES),
  employerName: z.string().optional(),
  district: z.enum(DISTRICTS_CILEGON),
  wageAmount: z.union([z.number(), z.null()]).optional(),
  wagePeriod: z.enum(WAGE_PERIODS),
  scheduleText: z.string(),
  breakText: z.string().optional(),
  tasksDescription: z.string(),
  whatsappNumber: z.string(),
  consentAccepted: z.boolean(),
  residentConsentConfirmed: z.boolean().optional(),
})

const updateJobSchema = createJobSchema.partial()

const contactIntentSchema = z.object({
  confirmed18Plus: z.boolean(),
})

const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  evidenceSummary: z.string().max(1000).optional(),
})

export async function handleListPublicJobs(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listQuerySchema.parse(req.query)
    const result = await listPublicJobs(query)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleGetPublicJob(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getPublicJobById(String(req.params.id))
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleRequestWhatsappContact(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const body = contactIntentSchema.parse(req.body)
    const result = await requestWhatsappContact(String(req.params.id), body.confirmed18Plus)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleCreateJob(req: Request, res: Response, next: NextFunction) {
  try {
    const body = createJobSchema.parse(req.body)
    const result = await createJobListing(body, req.actor!)
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleUpdateOwnedJob(req: Request, res: Response, next: NextFunction) {
  try {
    const body = updateJobSchema.parse(req.body)
    const result = await updateOwnedJob(String(req.params.id), body, req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleCloseOwnedJob(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await closeOwnedJob(String(req.params.id), req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleReportJob(req: Request, res: Response, next: NextFunction) {
  try {
    const body = reportSchema.parse(req.body)
    const result = await createAnonymousReport({
      jobId: String(req.params.id),
      reason: body.reason,
      evidenceSummary: body.evidenceSummary,
    })
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
}
