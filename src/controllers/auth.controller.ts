import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { verifyCitizenOtp } from '../services/auth.service.js'
import { requestOtp } from '../services/otp.service.js'

const requestOtpSchema = z.object({
  whatsappNumber: z.string().min(8, 'Nomor WhatsApp wajib diisi'),
  purpose: z.enum(['employer_post', 'kader_login', 'manage_data']).default('employer_post'),
})

const verifyOtpSchema = z.object({
  whatsappNumber: z.string().min(8, 'Nomor WhatsApp wajib diisi'),
  otpCode: z.string().min(4, 'Kode OTP minimal 4 digit').max(8),
  purpose: z.enum(['employer_post', 'kader_login', 'manage_data']).default('employer_post'),
})

export async function handleRequestOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const body = requestOtpSchema.parse(req.body)
    const result = await requestOtp(body.whatsappNumber, body.purpose)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}

export async function handleVerifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const body = verifyOtpSchema.parse(req.body)
    const result = await verifyCitizenOtp(body.whatsappNumber, body.otpCode, body.purpose)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
}
