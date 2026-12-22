import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js'
import { globalRateLimiter } from './middlewares/rateLimit.js'
import apiRoutes from './routes/index.js'

export function createApp() {
  const app = express()

  app.set('trust proxy', 1)

  // Security headers (OWASP A02)
  app.use(helmet())

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true)
          return
        }
        callback(new Error('Asal permintaan (CORS) tidak diizinkan.'))
      },
      credentials: false,
    }),
  )

  app.use(express.json({ limit: '64kb' }))
  app.use(globalRateLimiter)

  app.get('/', (_req, res) => {
    res.status(200).json({
      name: 'GAWEIN API',
      description:
        'Papan Informasi Lowongan Kerja Lokal & Informal Kota Cilegon (Privacy by Design, Kader Mode, Pre-Moderasi)',
      docs: '/api/meta/options',
      health: '/api/health',
    })
  })

  app.use('/api', apiRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
