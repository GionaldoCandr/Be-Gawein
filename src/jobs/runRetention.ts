import 'dotenv/config'
import { prisma } from '../config/prisma.js'
import { runRetentionCleanup } from '../services/retention.service.js'

export function startRetentionScheduler(intervalMs = 60 * 60 * 1000) {
  const timer = setInterval(() => {
    void runRetentionCleanup().catch((err) => {
      console.error('Retention scheduler error:', err)
    })
  }, intervalMs)

  timer.unref()
  return timer
}

// Eksekusi langsung melalui `npm run retention:run`
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('runRetention.ts') || process.argv[1].endsWith('runRetention.js'))

if (isDirectRun) {
  runRetentionCleanup()
    .then((summary) => {
      console.log('Hasil retensi data GAWEIN:', JSON.stringify(summary))
    })
    .catch((err) => {
      console.error('Gagal menjalankan retensi data:', err)
      process.exitCode = 1
    })
    .finally(async () => {
      await prisma.$disconnect()
    })
}
