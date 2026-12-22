import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { loginKader } from '../services/auth.service.js'
import { createJobListing } from '../services/job.service.js'
import {
  buildShareRecommendation,
  getKaderHistory,
  getKaderRecommendations,
  registerCitizenByKader,
} from '../services/kader.service.js'
import { DISTRICTS_CILEGON, JOB_CATEGORIES, WAGE_PERIODS } from '../types/api.js'

const kaderLoginSchema = z.object({
  kaderId: z.string().min(3),
  whatsappNumber: z.string().min(8),
  otpCode: z.string().min(4).max(8),
})

const registerCitizenSchema = z.object({
  residentName: z.string().min(2, 'Nama warga wajib diisi'),
  district: z.enum(DISTRICTS_CILEGON),
  jobInterest: z.string().min(2, 'Minat kerja wajib diisi'),
  whatsappNumber: z.string().min(8),
  isAdultConfirmed: z.boolean(),
  consentRecorded: z.boolean(),
})

const shareSchema = z.object({
  jobId: z.string().min(1),
  residentWhatsapp: z.string().min(8),
})

const kaderPostJobSchema = z.object({
  title: z.string(),
  category: z.enum(JOB_CATEGORIES).default('Lainnya'),
  employerName: z.string().optional(),
  district: z.enum(DISTRICTS_CILEGON),
  wageAmount: z.union([z.number(), z.null()]).optional(),
  wagePeriod: z.enum(WAGE_PERIODS).default('hari'),
  scheduleText: z.string().default('Sesuai kesepakatan harian'),
  breakText: z.string().optional(),
  tasksDescription: z.string(),
  whatsappNumber: z.string(),
  consentAccepted: z.boolean(),
  residentConsentConfirmed: z.boolean(),
})

export async function handleKaderLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const body = kaderLoginSchema.parse(req.body)
    const result = await loginKader(body)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleRegisterCitizen(req: Request, res: Response, next: NextFunction) {
  try {
    const body = registerCitizenSchema.parse(req.body)
    const result = await registerCitizenByKader(body, req.actor!)
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleGetRecommendations(req: Request, res: Response, next: NextFunction) {
  try {
    const districtParam = req.query.district as string | undefined
    const district = DISTRICTS_CILEGON.includes(districtParam as (typeof DISTRICTS_CILEGON)[number])
      ? (districtParam as (typeof DISTRICTS_CILEGON)[number])
      : req.actor?.district
    const result = await getKaderRecommendations(district)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleShareRecommendation(req: Request, res: Response, next: NextFunction) {
  try {
    const body = shareSchema.parse(req.body)
    const result = await buildShareRecommendation(body, req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleKaderPostJob(req: Request, res: Response, next: NextFunction) {
  try {
    const body = kaderPostJobSchema.parse(req.body)
    const result = await createJobListing(body, req.actor!)
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleGetKaderHistory(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getKaderHistory(req.actor!.kaderId!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}
