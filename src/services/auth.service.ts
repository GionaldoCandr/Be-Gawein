import bcrypt from 'bcryptjs'
import { prisma } from '../config/prisma.js'
import { AppError } from '../middlewares/errorHandler.js'
import { signActorToken } from '../middlewares/auth.js'
import { formatDisplayPhone } from '../utils/phone.js'
import { verifyOtpCode, type OtpPurpose } from './otp.service.js'

export async function verifyCitizenOtp(whatsappNumber: string, code: string, purpose: OtpPurpose = 'employer_post') {
  const { normalizedPhone, phoneHash } = await verifyOtpCode(whatsappNumber, purpose, code)

  const token = signActorToken({
    sub: phoneHash,
    role: 'citizen',
    phoneHash,
    whatsappNumber: normalizedPhone,
  })

  return {
    token,
    role: 'citizen' as const,
    whatsappNumber: normalizedPhone,
    whatsappDisplay: formatDisplayPhone(normalizedPhone),
    verifiedAt: new Date().toISOString(),
  }
}

export async function loginKader(params: {
  kaderId: string
  whatsappNumber: string
  otpCode: string
}) {
  const kaderIdClean = params.kaderId.trim().toUpperCase()
  const { normalizedPhone, phoneHash } = await verifyOtpCode(
    params.whatsappNumber,
    'kader_login',
    params.otpCode,
  )

  const kader = await prisma.kaderProfile.findUnique({
    where: { kaderId: kaderIdClean },
  })

  if (!kader || !kader.isActive) {
    throw new AppError('ID Kader tidak terdaftar atau tidak aktif.', 401, 'KADER_NOT_FOUND')
  }

  if (kader.whatsappHash !== phoneHash) {
    throw new AppError('Nomor WhatsApp tidak sesuai dengan ID Kader yang terdaftar.', 401, 'KADER_PHONE_MISMATCH')
  }

  const token = signActorToken({
    sub: kader.kaderId,
    role: 'kader',
    kaderId: kader.kaderId,
    phoneHash,
    whatsappNumber: normalizedPhone,
    district: kader.district,
  })

  await prisma.auditLog.create({
    data: {
      action: 'Kader masuk ke Mode Kader',
      detail: `${kader.kaderId} · Kec. ${kader.district}`,
      actorId: kader.kaderId,
      actorRole: 'kader',
      targetType: 'kader',
      targetId: kader.kaderId,
    },
  })

  return {
    token,
    session: {
      kaderId: kader.kaderId,
      displayName: kader.displayName,
      whatsappNumber: formatDisplayPhone(normalizedPhone),
      district: kader.district,
      verifiedAt: new Date().toISOString(),
    },
  }
}

export async function loginModerator(params: {
  moderatorId: string
  password: string
  requestedRole?: 'Moderator Admin' | 'Moderator Kurasi'
}) {
  const modIdClean = params.moderatorId.trim().toUpperCase()
  const account = await prisma.moderatorAccount.findUnique({
    where: { moderatorId: modIdClean },
  })

  if (!account || !account.isActive) {
    throw new AppError('ID moderator atau kata sandi salah.', 401, 'INVALID_CREDENTIALS')
  }

  const validPassword = await bcrypt.compare(params.password, account.passwordHash)
  if (!validPassword) {
    throw new AppError('ID moderator atau kata sandi salah.', 401, 'INVALID_CREDENTIALS')
  }

  const actualLabel =
    account.role === 'moderator_admin' ? 'Moderator Admin' : 'Moderator Kurasi'

  if (params.requestedRole && params.requestedRole !== actualLabel) {
    throw new AppError(
      `Akun ${account.moderatorId} tidak memiliki hak peran "${params.requestedRole}".`,
      403,
      'ROLE_MISMATCH',
    )
  }

  const token = signActorToken({
    sub: account.moderatorId,
    role: account.role,
    moderatorId: account.moderatorId,
    moderatorRoleLabel: actualLabel,
  })

  await prisma.auditLog.create({
    data: {
      action: 'Moderator masuk',
      detail: `${account.moderatorId} (${actualLabel})`,
      actorId: account.moderatorId,
      actorRole: account.role,
      targetType: 'moderator',
      targetId: account.moderatorId,
    },
  })

  return {
    token,
    session: {
      moderatorId: account.moderatorId,
      displayName: account.displayName,
      role: actualLabel,
      permissions:
        account.role === 'moderator_admin'
          ? ['queue:read', 'queue:approve', 'queue:reject', 'reports:read', 'reports:takedown', 'reports:dismiss', 'retention:run', 'data_requests:manage']
          : ['queue:read', 'queue:approve', 'queue:reject', 'reports:read'],
      loggedInAt: new Date().toISOString(),
    },
  }
}
