import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import {
  createDeleteAndCloseRequest,
  createUpdateDataRequest,
  getMyStoredData,
} from '../services/privacy.service.js'
import { DISTRICTS_CILEGON } from '../types/api.js'

const updateRequestSchema = z.object({
  district: z.enum(DISTRICTS_CILEGON).optional(),
  note: z.string().max(500).optional(),
})

const deleteRequestSchema = z.object({
  note: z.string().max(500).optional(),
})

export async function handleGetMyData(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getMyStoredData(req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleRequestDataUpdate(req: Request, res: Response, next: NextFunction) {
  try {
    const body = updateRequestSchema.parse(req.body ?? {})
    const result = await createUpdateDataRequest(body, req.actor!)
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleRequestDataDelete(req: Request, res: Response, next: NextFunction) {
  try {
    const body = deleteRequestSchema.parse(req.body ?? {})
    const result = await createDeleteAndCloseRequest(body, req.actor!)
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
}
