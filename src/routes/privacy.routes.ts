import { Router } from 'express'
import {
  handleGetMyData,
  handleRequestDataDelete,
  handleRequestDataUpdate,
} from '../controllers/privacy.controller.js'
import { requireAuth, requireRole } from '../middlewares/auth.js'

const router = Router()

router.use(requireAuth, requireRole('citizen'))

router.get('/data', handleGetMyData)
router.post('/data/update-request', handleRequestDataUpdate)
router.post('/data/delete-request', handleRequestDataDelete)

export default router
