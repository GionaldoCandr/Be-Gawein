import { Router } from 'express'
import { handleRecordTelemetry } from '../controllers/telemetry.controller.js'

const router = Router()

router.post('/events', handleRecordTelemetry)

export default router
