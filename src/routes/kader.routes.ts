import { Router } from 'express'
import {
  handleGetKaderHistory,
  handleGetRecommendations,
  handleKaderLogin,
  handleKaderPostJob,
  handleRegisterCitizen,
  handleShareRecommendation,
} from '../controllers/kader.controller.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'
import { authRateLimiter } from '../middlewares/rateLimit.js'

const router = Router()

router.post('/login', authRateLimiter, handleKaderLogin)

router.use(requireAuth, requireRole('kader'))
router.post('/citizens', handleRegisterCitizen)
router.get('/recommendations', handleGetRecommendations)
router.post('/share-recommendation', handleShareRecommendation)
router.post('/jobs', handleKaderPostJob)
router.get('/history', handleGetKaderHistory)

export default router
