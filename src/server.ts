import { createApp } from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { startRetentionScheduler } from './jobs/runRetention.js'
import { runRetentionCleanup } from './services/retention.service.js'

const app = createApp()

const server = app.listen(env.PORT, () => {
  console.log(`GAWEIN API berjalan di http://localhost:${env.PORT}/api (${env.NODE_ENV})`)

  if (env.ENABLE_RETENTION_SCHEDULER) {
    void runRetentionCleanup().catch((err) => {
      console.error('Retention startup check gagal:', err)
    })
    startRetentionScheduler()
  }
})

async function shutdown() {
  console.log('Mematikan server GAWEIN...')
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
