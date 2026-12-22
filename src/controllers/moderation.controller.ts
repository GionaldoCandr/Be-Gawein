import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { loginModerator } from '../services/auth.service.js'
import {
  approveJob,
  dismissReport,
  getModerationQueue,
  getModerationSummary,
  getMvpMetrics,
  listAuditLogs,
  listCitizenReports,
  listDataRequests,
  processDataRequest,
  rejectJob,
  takedownAndBlockReport,
} from '../services/moderation.service.js'
import { runRetentionCleanup } from '../services/retention.service.js'

const modLoginSchema = z.object({
  moderatorId: z.string().min(2),
  password: z.string().min(1),
  role: z.enum(['Moderator Admin', 'Moderator Kurasi']).optional(),
})

const rejectSchema = z.object({
  reason: z.string().min(5, 'Alasan penolakan minimal 5 karakter'),
})

const noteSchema = z.object({
  note: z.string().max(500).optional(),
})

const processDataReqSchema = z.object({
  status: z.enum(['completed', 'rejected']),
})

export async function handleModerationLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const body = modLoginSchema.parse(req.body)
    const result = await loginModerator({
      moderatorId: body.moderatorId,
      password: body.password,
      requestedRole: body.role,
    })
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleGetSummary(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getModerationSummary()
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleGetQueue(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getModerationQueue()
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleApproveJob(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await approveJob(String(req.params.id), req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleRejectJob(req: Request, res: Response, next: NextFunction) {
  try {
    const body = rejectSchema.parse(req.body)
    const result = await rejectJob(String(req.params.id), body.reason, req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleListReports(req: Request, res: Response, next: NextFunction) {
  try {
    const status = req.query.status === 'all' ? 'all' : 'open'
    const result = await listCitizenReports(status)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleTakedownReport(req: Request, res: Response, next: NextFunction) {
  try {
    const body = noteSchema.parse(req.body ?? {})
    const result = await takedownAndBlockReport(String(req.params.id), body.note, req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleDismissReport(req: Request, res: Response, next: NextFunction) {
  try {
    const body = noteSchema.parse(req.body ?? {})
    const result = await dismissReport(String(req.params.id), body.note, req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleListAuditLogs(req: Request, res: Response, next: NextFunction) {
  try {
    const limit = Number(req.query.limit ?? 20)
    const result = await listAuditLogs(Number.isFinite(limit) ? limit : 20)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleListDataRequests(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listDataRequests()
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleProcessDataRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const body = processDataReqSchema.parse(req.body)
    const result = await processDataRequest(String(req.params.id), body.status, req.actor!)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleGetMvpMetrics(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getMvpMetrics()
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleRunRetention(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await runRetentionCleanup()
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}
