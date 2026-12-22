import { Router } from 'express'
import {
  handleApproveJob,
  handleDismissReport,
  handleGetMvpMetrics,
  handleGetQueue,
  handleGetSummary,
  handleListAuditLogs,
  handleListDataRequests,
  handleListReports,
  handleModerationLogin,
  handleProcessDataRequest,
  handleRejectJob,
  handleRunRetention,
  handleTakedownReport,
} from '../controllers/moderation.controller.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'
import { authRateLimiter } from '../middlewares/rateLimit.js'

const router = Router()

router.post('/login', authRateLimiter, handleModerationLogin)

// Semua rute moderasi membutuhkan sesi moderator
router.use(requireAuth, requireRole('moderator_admin', 'moderator_reviewer'))

router.get('/summary', handleGetSummary)
router.get('/queue', handleGetQueue)
router.post('/queue/:id/approve', handleApproveJob)
router.post('/queue/:id/reject', handleRejectJob)
router.get('/reports', handleListReports)
router.post('/reports/:id/dismiss', handleDismissReport)
router.get('/audit-logs', handleListAuditLogs)
router.get('/metrics', handleGetMvpMetrics)

// Tindakan tata kelola tingkat lanjut dibatasi khusus Moderator Admin (RBAC OWASP A01)
router.post('/reports/:id/takedown', requireRole('moderator_admin'), handleTakedownReport)
router.get('/data-requests', requireRole('moderator_admin'), handleListDataRequests)
router.patch('/data-requests/:id', requireRole('moderator_admin'), handleProcessDataRequest)
router.post('/retention/run', requireRole('moderator_admin'), handleRunRetention)

export default router
