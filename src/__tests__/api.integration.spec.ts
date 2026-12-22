import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { DistrictCilegon, JobCategory, JobStatus, WagePeriod } from '@prisma/client'
import { createApp } from '../app.js'
import { prisma } from '../config/prisma.js'
import { runRetentionCleanup } from '../services/retention.service.js'
import { hashPhone } from '../utils/phone.js'

const app = createApp()

const createdJobIds: string[] = []
const createdRegistrationIds: string[] = []
const createdRecordCodes: string[] = []
const createdReportIds: string[] = []
const createdDataRequestIds: string[] = []
const testPhone = '0812-8899-0011'
const testBlockedPhone = '0813-7766-5544'

afterAll(async () => {
  // Bersihkan hanya data sintetis yang dibuat oleh test suite ini
  if (createdReportIds.length > 0) {
    await prisma.citizenReport.deleteMany({ where: { id: { in: createdReportIds } } })
  }
  if (createdRecordCodes.length > 0) {
    await prisma.kaderAssistanceRecord.deleteMany({
      where: { recordCode: { in: createdRecordCodes } },
    })
  }
  if (createdRegistrationIds.length > 0) {
    await prisma.kaderCitizenRegistration.deleteMany({
      where: { id: { in: createdRegistrationIds } },
    })
  }
  if (createdDataRequestIds.length > 0) {
    await prisma.dataRequest.deleteMany({
      where: { id: { in: createdDataRequestIds } },
    })
  }
  await prisma.blockedPhone.deleteMany({
    where: { phoneHash: { in: [hashPhone(testPhone), hashPhone(testBlockedPhone)] } },
  })
  if (createdJobIds.length > 0) {
    await prisma.jobListing.deleteMany({ where: { id: { in: createdJobIds } } })
  }
  await prisma.otpVerification.deleteMany({
    where: { phoneHash: { in: [hashPhone(testPhone), hashPhone(testBlockedPhone)] } },
  })
  await prisma.$disconnect()
})

describe('GAWEIN API Integration (Express + Prisma + Neon PostgreSQL)', () => {
  let citizenToken = ''
  let kaderToken = ''
  let modAdminToken = ''
  let modReviewerToken = ''
  let cleanJobId = ''
  let highRiskJobId = ''
  let reportedJobId = ''
  let reportId = ''

  it('GET /api/health dan /api/meta/options mengembalikan status sehat & kebijakan UU PDP', async () => {
    const health = await request(app).get('/api/health')
    expect(health.status).toBe(200)
    expect(health.body.database).toBe('connected')

    const meta = await request(app).get('/api/meta/options')
    expect(meta.status).toBe(200)
    expect(meta.body.policy.identityDocumentsCollected).toBe(false)
    expect(meta.body.districts).toContain('Citangkil')
  })

  it('S1 & S2: Publik dapat melihat daftar lowongan aktif kronologis tanpa ekspos nomor mentah', async () => {
    const listRes = await request(app).get('/api/jobs?district=Citangkil&limit=6')
    expect(listRes.status).toBe(200)
    expect(listRes.body.items.length).toBeGreaterThan(0)
    for (const item of listRes.body.items) {
      expect(item.district).toBe('Citangkil')
      expect(item.status).toBe('active')
      expect(item.whatsappNumber).toBeUndefined()
    }

    // Lowongan menunggu moderasi (AC-05) tidak boleh terlihat publik
    const pendingPublic = await request(app).get('/api/jobs/q-110')
    expect(pendingPublic.status).toBe(404)
  })

  it('S1 & AC-09: Konfirmasi usia 18+ sebelum membuka tautan WhatsApp', async () => {
    const detail = await request(app).get('/api/jobs/lkr-101')
    expect(detail.status).toBe(200)
    expect(detail.body.canContact).toBe(true)
    expect(detail.body.whatsappMasked).toContain('****')

    // Belum 18 tahun diarahkan ke BKK sekolah
    const underage = await request(app)
      .post('/api/jobs/lkr-101/contact')
      .send({ confirmed18Plus: false })
    expect(underage.status).toBe(400)
    expect(underage.body.code).toBe('UNDERAGE_BKK_REDIRECT')

    // Usia 18+ mendapatkan tautan wa.me
    const okContact = await request(app)
      .post('/api/jobs/lkr-101/contact')
      .send({ confirmed18Plus: true })
    expect(okContact.status).toBe(200)
    expect(okContact.body.whatsappLink).toContain('https://wa.me/6281234567890')

    // Lowongan kedaluwarsa menyembunyikan kontak (AC-08)
    const expiredDetail = await request(app).get('/api/jobs/lkr-109')
    expect(expiredDetail.status).toBe(200)
    expect(expiredDetail.body.canContact).toBe(false)
    expect(expiredDetail.body.whatsappMasked).toBeUndefined()
  })

  it('S3: Pemberi kerja verifikasi OTP, ditolak bila ada pungutan, masuk high_risk bila batas usia', async () => {
    const reqOtp = await request(app).post('/api/auth/otp/request').send({
      whatsappNumber: testPhone,
      purpose: 'employer_post',
    })
    expect(reqOtp.status).toBe(200)
    expect(reqOtp.body.devOtpPreview).toMatch(/^\d{4}$/)

    const verifyRes = await request(app).post('/api/auth/otp/verify').send({
      whatsappNumber: testPhone,
      otpCode: reqOtp.body.devOtpPreview,
      purpose: 'employer_post',
    })
    expect(verifyRes.status).toBe(200)
    citizenToken = verifyRes.body.token
    expect(citizenToken).toBeTruthy()

    // 03c: Pungutan biaya ditolak keras
    const feeRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        title: 'Penjaga Toko',
        category: 'Penjaga Toko',
        district: 'Citangkil',
        wageAmount: 95000,
        wagePeriod: 'hari',
        scheduleText: '08.00–16.00 WIB',
        tasksDescription: 'Wajib bayar biaya pendaftaran Rp 50.000.',
        whatsappNumber: testPhone,
        consentAccepted: true,
      })
    expect(feeRes.status).toBe(400)
    expect(feeRes.body.code).toBe('JOB_VALIDATION_FAILED')

    // 03b: Batas usia masuk antrean high_risk
    const highRiskRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        title: 'Penjaga Warung Harian',
        category: 'Penjaga Toko',
        employerName: 'Warung Uji',
        district: 'Citangkil',
        wageAmount: 90000,
        wagePeriod: 'hari',
        scheduleText: '08.00–16.00 WIB',
        tasksDescription: 'Dicari penjaga warung maks 25 tahun.',
        whatsappNumber: testPhone,
        consentAccepted: true,
      })
    expect(highRiskRes.status).toBe(201)
    expect(highRiskRes.body.status).toBe('high_risk')
    expect(highRiskRes.body.requiresHighRiskReview).toBe(true)
    highRiskJobId = highRiskRes.body.id
    createdJobIds.push(highRiskJobId)

    // Lowongan bersih masuk antrean pending normal
    const cleanRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        title: 'Asisten Kebun Harian',
        category: 'Perkebunan',
        employerName: 'Kebun Uji',
        district: 'Jombang',
        wageAmount: 105000,
        wagePeriod: 'hari',
        scheduleText: '07.00–14.00 WIB',
        tasksDescription: 'Menyiram tanaman dan membersihkan rumput halaman.',
        whatsappNumber: testPhone,
        consentAccepted: true,
      })
    expect(cleanRes.status).toBe(201)
    expect(cleanRes.body.status).toBe('pending')
    cleanJobId = cleanRes.body.id
    createdJobIds.push(cleanJobId)
  })

  it('S4: Mode Kader login, tolak warga <18 tahun, catat pendampingan warga 18+, dan lihat histori', async () => {
    const loginRes = await request(app).post('/api/kader/login').send({
      kaderId: 'KDR-CTK-04',
      whatsappNumber: '0812-9876-5432',
      otpCode: '7391',
    })
    expect(loginRes.status).toBe(200)
    kaderToken = loginRes.body.token

    const underageRes = await request(app)
      .post('/api/kader/citizens')
      .set('Authorization', `Bearer ${kaderToken}`)
      .send({
        residentName: 'Adik Budi',
        district: 'Citangkil',
        jobInterest: 'Penjaga Toko',
        whatsappNumber: '085712340000',
        isAdultConfirmed: false,
        consentRecorded: true,
      })
    expect(underageRes.status).toBe(400)
    expect(underageRes.body.code).toBe('UNDERAGE_BKK_REDIRECT')

    const regRes = await request(app)
      .post('/api/kader/citizens')
      .set('Authorization', `Bearer ${kaderToken}`)
      .send({
        residentName: 'Pak Slamet Uji',
        district: 'Citangkil',
        jobInterest: 'Pertukangan',
        whatsappNumber: '085711223344',
        isAdultConfirmed: true,
        consentRecorded: true,
      })
    expect(regRes.status).toBe(201)
    expect(regRes.body.identityDocumentsCollected).toBe(false)
    createdRegistrationIds.push(regRes.body.registrationId)
    createdRecordCodes.push(regRes.body.recordCode)

    const histRes = await request(app)
      .get('/api/kader/history')
      .set('Authorization', `Bearer ${kaderToken}`)
    expect(histRes.status).toBe(200)
    expect(histRes.body.items.some((i: { id: string }) => i.id === regRes.body.recordCode)).toBe(true)

    const recRes = await request(app)
      .get('/api/kader/recommendations?district=Citangkil')
      .set('Authorization', `Bearer ${kaderToken}`)
    expect(recRes.status).toBe(200)
    expect(recRes.body.items.length).toBeGreaterThan(0)
  })

  it('OWASP RBAC, Moderasi (Setujui & Tolak Privat), serta Laporan Anonim + Takedown Blokir', async () => {
    // Non-admin ditolak akses ruang moderasi (A01)
    const forbiddenMod = await request(app)
      .get('/api/moderation/queue')
      .set('Authorization', `Bearer ${citizenToken}`)
    expect(forbiddenMod.status).toBe(403)

    // Login Moderator Admin & Moderator Kurasi
    const adminLogin = await request(app).post('/api/moderation/login').send({
      moderatorId: 'MOD-01',
      password: process.env.SEED_MOD_ADMIN_PASSWORD || 'gawein-mod-2026',
      role: 'Moderator Admin',
    })
    expect(adminLogin.status).toBe(200)
    modAdminToken = adminLogin.body.token

    const reviewerLogin = await request(app).post('/api/moderation/login').send({
      moderatorId: 'MOD-02',
      password: process.env.SEED_MOD_REVIEWER_PASSWORD || 'gawein-kurasi-2026',
      role: 'Moderator Kurasi',
    })
    expect(reviewerLogin.status).toBe(200)
    modReviewerToken = reviewerLogin.body.token

    // Setujui lowongan bersih
    const approveRes = await request(app)
      .post(`/api/moderation/queue/${cleanJobId}/approve`)
      .set('Authorization', `Bearer ${modAdminToken}`)
    expect(approveRes.status).toBe(200)
    expect(approveRes.body.status).toBe('active')

    // Tolak lowongan high_risk dengan alasan privat (AC-06)
    const rejectRes = await request(app)
      .post(`/api/moderation/queue/${highRiskJobId}/reject`)
      .set('Authorization', `Bearer ${modReviewerToken}`)
      .send({ reason: 'Memuat syarat batas usia pelamar. Hapus batas usia lalu kirim ulang.' })
    expect(rejectRes.status).toBe(200)
    expect(rejectRes.body.status).toBe('rejected')

    // Laporan anonim & takedown
    const otpBlockedReq = await request(app).post('/api/auth/otp/request').send({
      whatsappNumber: testBlockedPhone,
      purpose: 'employer_post',
    })
    const otpBlockedVerify = await request(app).post('/api/auth/otp/verify').send({
      whatsappNumber: testBlockedPhone,
      otpCode: otpBlockedReq.body.devOtpPreview,
      purpose: 'employer_post',
    })
    const scammerToken = otpBlockedVerify.body.token

    const scamJobCreate = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${scammerToken}`)
      .send({
        title: 'Helper Toko Uji Laporan',
        category: 'Penjaga Toko',
        employerName: 'Toko Uji Laporan',
        district: 'Cibeber',
        wageAmount: 95000,
        wagePeriod: 'hari',
        scheduleText: '08.00–16.00 WIB',
        tasksDescription: 'Menjaga toko sembako harian.',
        whatsappNumber: testBlockedPhone,
        consentAccepted: true,
      })
    reportedJobId = scamJobCreate.body.id
    createdJobIds.push(reportedJobId)

    await request(app)
      .post(`/api/moderation/queue/${reportedJobId}/approve`)
      .set('Authorization', `Bearer ${modAdminToken}`)

    const repRes = await request(app)
      .post(`/api/jobs/${reportedJobId}/report`)
      .send({
        reason: 'Meminta uang atau biaya',
        evidenceSummary: 'Meminta transfer uang seragam lewat chat WA.',
      })
    expect(repRes.status).toBe(201)
    reportId = repRes.body.id
    createdReportIds.push(reportId)

    // Moderator Kurasi tidak boleh takedown & blokir permanen (RBAC A01)
    const forbiddenTakedown = await request(app)
      .post(`/api/moderation/reports/${reportId}/takedown`)
      .set('Authorization', `Bearer ${modReviewerToken}`)
    expect(forbiddenTakedown.status).toBe(403)

    // Moderator Admin menurunkan iklan & memblokir nomor
    const takedownRes = await request(app)
      .post(`/api/moderation/reports/${reportId}/takedown`)
      .set('Authorization', `Bearer ${modAdminToken}`)
      .send({ note: 'Terbukti meminta uang transfer seragam' })
    expect(takedownRes.status).toBe(200)

    // Nomor yang sudah diblokir tidak bisa pasang lowongan baru
    const blockedAttempt = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${scammerToken}`)
      .send({
        title: 'Coba Pasang Lagi',
        category: 'Lainnya',
        district: 'Cibeber',
        wageAmount: 80000,
        wagePeriod: 'hari',
        scheduleText: '08.00–16.00 WIB',
        tasksDescription: 'Kerja harian biasa.',
        whatsappNumber: testBlockedPhone,
        consentAccepted: true,
      })
    expect(blockedAttempt.status).toBe(403)
    expect(blockedAttempt.body.code).toBe('PHONE_BLOCKED')
  })

  it('UU PDP: Kelola data saya (lihat alasan privat, minta ubah/hapus 3x24 jam) & retensi otomatis', async () => {
    const myData = await request(app)
      .get('/api/me/data')
      .set('Authorization', `Bearer ${citizenToken}`)
    expect(myData.status).toBe(200)
    expect(myData.body.identityDocumentsAndCv).toBe('Tidak disimpan')
    const rejectedListing = myData.body.listings.find((l: { id: string }) => l.id === highRiskJobId)
    expect(rejectedListing?.rejectionReason).toContain('batas usia')

    const updReq = await request(app)
      .post('/api/me/data/update-request')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ district: 'Jombang', note: 'Pindah domisili kecamatan' })
    expect(updReq.status).toBe(201)
    expect(updReq.body.slaHours).toBe(72)
    createdDataRequestIds.push(updReq.body.id)

    const delReq = await request(app)
      .post('/api/me/data/delete-request')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ note: 'Sudah mendapat pekerja' })
    expect(delReq.status).toBe(201)
    expect(delReq.body.closedListingsCount).toBeGreaterThanOrEqual(1)
    createdDataRequestIds.push(delReq.body.id)

    // Uji skenario retensi 14 hari kerja menghapus nomor secara permanen
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const retentionJob = await prisma.jobListing.create({
      data: {
        code: `#LKR-RET-${Date.now().toString().slice(-4)}`,
        title: 'Lowongan Uji Retensi',
        category: JobCategory.Lainnya,
        employerName: 'Uji Retensi',
        district: DistrictCilegon.Citangkil,
        wageAmount: 100000,
        wagePeriod: WagePeriod.hari,
        scheduleText: '08.00–16.00 WIB',
        tasks: ['Tugas uji'],
        tasksDescription: 'Tugas uji',
        whatsappNumber: '081200009999',
        whatsappHash: hashPhone('081200009999'),
        consentAccepted: true,
        status: JobStatus.closed,
        moderationSlaDueAt: pastDate,
        closedAt: pastDate,
        contactHiddenAt: pastDate,
        contactDeleteAfter: pastDate,
      },
    })
    createdJobIds.push(retentionJob.id)

    const retentionResult = await runRetentionCleanup(new Date())
    expect(retentionResult.scrubbedJobContactsCount).toBeGreaterThanOrEqual(1)

    const scrubbed = await prisma.jobListing.findUnique({ where: { id: retentionJob.id } })
    expect(scrubbed?.whatsappNumber).toBeNull()
    expect(scrubbed?.whatsappHash).toBeNull()
    expect(scrubbed?.contactDeletedAt).not.toBeNull()
  })
})
