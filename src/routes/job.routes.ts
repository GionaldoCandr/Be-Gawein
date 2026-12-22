import { Router } from 'express'
import {
  handleCloseOwnedJob,
  handleCreateJob,
  handleGetPublicJob,
  handleListPublicJobs,
  handleReportJob,
  handleRequestWhatsappContact,
  handleUpdateOwnedJob,
} from '../controllers/job.controller.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'
import { contactClickRateLimiter, reportRateLimiter } from '../middlewares/rateLimit.js'

const router = Router()

// Publik (tanpa login, kronologis murni, tanpa ekspos nomor mentah)
router.get('/', handleListPublicJobs)
router.get('/:id', handleGetPublicJob)
router.post('/:id/contact', contactClickRateLimiter, handleRequestWhatsappContact)
router.post('/:id/report', reportRateLimiter, handleReportJob)

// Terproteksi OTP WhatsApp / Mode Kader
router.post('/', requireAuth, requireRole('citizen', 'kader'), handleCreateJob)
router.patch('/:id', requireAuth, requireRole('citizen'), handleUpdateOwnedJob)
router.post('/:id/close', requireAuth, requireRole('citizen'), handleCloseOwnedJob)
router.delete('/:id', requireAuth, requireRole('citizen'), handleCloseOwnedJob)

export default router
