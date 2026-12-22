import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET minimal 16 karakter'),
  PHONE_HASH_PEPPER: z.string().min(16, 'PHONE_HASH_PEPPER minimal 16 karakter'),
  OTP_MODE: z.enum(['mock', 'webhook']).default('mock'),
  OTP_EXPIRES_MINUTES: z.coerce.number().int().positive().default(5),
  WHATSAPP_GATEWAY_URL: z.string().url().optional().or(z.literal('')),
  WHATSAPP_GATEWAY_TOKEN: z.string().optional(),
  ENABLE_RETENTION_SCHEDULER: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  RETENTION_WORKING_DAYS: z.coerce.number().int().positive().default(14),
  JOB_ACTIVE_DAYS: z.coerce.number().int().positive().default(14),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Konfigurasi environment tidak valid:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
