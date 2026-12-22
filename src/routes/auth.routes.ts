import { Router } from 'express'
import { handleRequestOtp, handleVerifyOtp } from '../controllers/auth.controller.js'
import { authRateLimiter } from '../middlewares/rateLimit.js'

const router = Router()

router.post('/otp/request', authRateLimiter, handleRequestOtp)
router.post('/otp/verify', authRateLimiter, handleVerifyOtp)

export default router
