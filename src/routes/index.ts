import { Router } from 'express'
import { prisma } from '../config/prisma.js'
import { env } from '../config/env.js'
import {
  DISTRICTS_CILEGON,
  JOB_CATEGORIES,
  REPORT_REASONS,
  WAGE_PERIODS,
} from '../types/api.js'
import authRoutes from './auth.routes.js'
import jobRoutes from './job.routes.js'
import kaderRoutes from './kader.routes.js'
import moderationRoutes from './moderation.routes.js'
import privacyRoutes from './privacy.routes.js'
import telemetryRoutes from './telemetry.routes.js'

const router = Router()

router.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.status(200).json({
      status: 'ok',
      service: 'gawein-be',
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch {
    res.status(503).json({
      status: 'degraded',
      service: 'gawein-be',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    })
  }
})

router.get('/meta/options', (_req, res) => {
  res.status(200).json({
    districts: DISTRICTS_CILEGON,
    categories: JOB_CATEGORIES,
    wagePeriods: WAGE_PERIODS,
    reportReasons: REPORT_REASONS,
    policy: {
      jobActiveCalendarDays: env.JOB_ACTIVE_DAYS,
      contactDeleteWorkingDays: env.RETENTION_WORKING_DAYS,
      dataRequestSlaHours: 72,
      moderationSlaHours: 24,
      reportSlaHours: 48,
      minimumAgeYears: 18,
      identityDocumentsCollected: false,
    },
  })
})

router.use('/auth', authRoutes)
router.use('/jobs', jobRoutes)
router.use('/kader', kaderRoutes)
router.use('/moderation', moderationRoutes)
router.use('/me', privacyRoutes)
router.use('/telemetry', telemetryRoutes)

export default router
