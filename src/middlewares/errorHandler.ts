import type { NextFunction, Request, Response } from 'express'
import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import { env } from '../config/env.js'

export class AppError extends Error {
  statusCode: number
  code?: string
  details?: unknown

  constructor(message: string, statusCode = 400, code?: string, details?: unknown) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({
    error: 'Endpoint tidak ditemukan.',
    code: 'NOT_FOUND',
  })
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details !== undefined ? { details: err.details } : {}),
    })
    return
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Data masukan tidak valid.',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.') || 'general',
        message: issue.message,
      })),
    })
    return
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        error: 'Data duplikat sudah tercatat.',
        code: 'CONFLICT',
      })
      return
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        error: 'Data yang diminta tidak ditemukan.',
        code: 'NOT_FOUND',
      })
      return
    }
  }

  if (env.NODE_ENV !== 'production') {
    console.error('Unhandled error:', err)
  }

  res.status(500).json({
    error: 'Terjadi kesalahan pada server.',
    code: 'INTERNAL_SERVER_ERROR',
  })
}
