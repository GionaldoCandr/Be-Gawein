import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import type { AuthActorRole, JwtActorPayload } from '../types/api.js'
import { AppError } from './errorHandler.js'

declare global {
  namespace Express {
    interface Request {
      actor?: JwtActorPayload
    }
  }
}

export function signActorToken(payload: JwtActorPayload, expiresIn: string = '12h'): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: expiresIn as jwt.SignOptions['expiresIn'],
    issuer: 'gawein-be',
  })
}

export function verifyActorToken(token: string): JwtActorPayload {
  return jwt.verify(token, env.JWT_SECRET, {
    issuer: 'gawein-be',
  }) as JwtActorPayload
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization
  if (!header) return null
  const [scheme, token] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null
  return token
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req)
  if (!token) {
    next(new AppError('Autentikasi diperlukan untuk mengakses layanan ini.', 401, 'UNAUTHORIZED'))
    return
  }

  try {
    req.actor = verifyActorToken(token)
    next()
  } catch {
    next(new AppError('Sesi tidak valid atau sudah berakhir.', 401, 'INVALID_TOKEN'))
  }
}

export function requireRole(...allowedRoles: AuthActorRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.actor) {
      next(new AppError('Autentikasi diperlukan.', 401, 'UNAUTHORIZED'))
      return
    }
    if (!allowedRoles.includes(req.actor.role)) {
      next(
        new AppError(
          'Anda tidak memiliki izin peran (RBAC) untuk tindakan ini.',
          403,
          'FORBIDDEN_ROLE',
        ),
      )
      return
    }
    next()
  }
}
