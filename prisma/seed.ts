import 'dotenv/config'
import bcrypt from 'bcryptjs'
import {
  DistrictCilegon,
  JobCategory,
  JobStatus,
  ModerationRiskLevel,
  ModeratorRole,
  PrismaClient,
  ReportReason,
  ReportStatus,
  WagePeriod,
} from '@prisma/client'
import { addCalendarDays, addHours, addWorkingDays } from '../src/utils/date.js'
import { hashPhone, maskPhone, normalizePhone } from '../src/utils/phone.js'

const prisma = new PrismaClient()

async function main() {
  const now = new Date()

  // 1. Seed akun moderator (RBAC)
  const adminPasswordHash = await bcrypt.hash(
    process.env.SEED_MOD_ADMIN_PASSWORD || 'gawein-mod-2026',
    10,
  )
  const reviewerPasswordHash = await bcrypt.hash(
    process.env.SEED_MOD_REVIEWER_PASSWORD || 'gawein-kurasi-2026',
    10,
  )

  await prisma.moderatorAccount.upsert({
    where: { moderatorId: 'MOD-01' },
    update: { displayName: 'Moderator Disnaker Cilegon', role: ModeratorRole.moderator_admin, passwordHash: adminPasswordHash, isActive: true },
    create: {
      moderatorId: 'MOD-01',
      displayName: 'Moderator Disnaker Cilegon',
      role: ModeratorRole.moderator_admin,
      passwordHash: adminPasswordHash,
    },
  })

  await prisma.moderatorAccount.upsert({
    where: { moderatorId: 'MOD-02' },
    update: { displayName: 'Kurator Wilayah Citangkil', role: ModeratorRole.moderator_reviewer, passwordHash: reviewerPasswordHash, isActive: true },
    create: {
      moderatorId: 'MOD-02',
      displayName: 'Kurator Wilayah Citangkil',
      role: ModeratorRole.moderator_reviewer,
      passwordHash: reviewerPasswordHash,
    },
  })

  // 2. Seed profil kader resmi RT/PKK/Karang Taruna
  const kaders = [
    {
      kaderId: 'KDR-CTK-04',
      displayName: 'Ibu Sari (Kader PKK Citangkil)',
      district: DistrictCilegon.Citangkil,
      phone: '081298765432',
    },
    {
      kaderId: 'KDR-JMB-01',
      displayName: 'Pak Hendra (Karang Taruna Jombang)',
      district: DistrictCilegon.Jombang,
      phone: '081311223344',
    },
    {
      kaderId: 'KDR-CBB-02',
      displayName: 'Ibu Maya (Kader RT Cibeber)',
      district: DistrictCilegon.Cibeber,
      phone: '081599887766',
    },
  ]

  for (const k of kaders) {
    const normalized = normalizePhone(k.phone)
    await prisma.kaderProfile.upsert({
      where: { kaderId: k.kaderId },
      update: {
        displayName: k.displayName,
        district: k.district,
        whatsappHash: hashPhone(normalized),
        whatsappMasked: maskPhone(normalized),
        isActive: true,
      },
      create: {
        kaderId: k.kaderId,
        displayName: k.displayName,
        district: k.district,
        whatsappHash: hashPhone(normalized),
        whatsappMasked: maskPhone(normalized),
      },
    })
  }

  // 3. Seed lowongan aktif, kedaluwarsa, antrean moderasi, dan iklan terlapor
  const activeSeed = [
    {
      id: 'lkr-101',
      code: '#LKR-101',
      title: 'Asisten Rumah Tangga Harian',
      category: JobCategory.ART,
      employerName: 'Ibu Hani',
      district: DistrictCilegon.Citangkil,
      wageAmount: 120000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 07.00–15.00 WIB (istirahat 1 jam)',
      breakText: '1 jam',
      tasks: [
        'Menyapu dan mengepel lantai rumah',
        'Mencuci piring dan merapikan dapur',
        'Tidak menginap (pulang-pergi)',
      ],
      phone: '081234567890',
      daysAgo: 2,
    },
    {
      id: 'lkr-102',
      code: '#LKR-102',
      title: 'Penjaga Toko Sembako',
      category: JobCategory.Penjaga_Toko,
      employerName: 'H. Sanwani',
      district: DistrictCilegon.Jombang,
      wageAmount: 95000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–16.00 WIB, istirahat 1 jam',
      breakText: '1 jam',
      tasks: [
        'Melayani pembeli dan menjaga kasir',
        'Menata barang dan memeriksa stok',
        'Menjaga kebersihan area toko',
      ],
      phone: '081298765432',
      daysAgo: 0,
    },
    {
      id: 'lkr-103',
      code: '#LKR-103',
      title: 'Tukang Cat Harian',
      category: JobCategory.Pertukangan,
      employerName: 'Pak Darto',
      district: DistrictCilegon.Citangkil,
      wageAmount: 150000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–16.00 WIB (istirahat 1 jam)',
      breakText: '1 jam',
      tasks: [
        'Mengecat dinding luar dan pagar rumah',
        'Peralatan cat disediakan pemberi kerja',
      ],
      phone: '085711223344',
      daysAgo: 4,
    },
    {
      id: 'lkr-104',
      code: '#LKR-104',
      title: 'Kuli Angkut Pasar',
      category: JobCategory.Bongkar_Muat,
      employerName: 'Pak Rohim',
      district: DistrictCilegon.Cibeber,
      wageAmount: 110000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 05.30–12.00 WIB',
      tasks: [
        'Bongkar muat sayuran dan sembako dari mobil bak',
        'Menyusun karung di gudang lapak pasar',
      ],
      phone: '081355667788',
      daysAgo: 1,
    },
    {
      id: 'lkr-105',
      code: '#LKR-105',
      title: 'Penjaga Warung Kopi',
      category: JobCategory.Penjaga_Toko,
      employerName: 'Bu Euis',
      district: DistrictCilegon.Citangkil,
      wageAmount: 85000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 15.00–22.00 WIB',
      tasks: [
        'Menyeduh kopi, teh, dan mi instan untuk pelanggan',
        'Mencuci gelas dan merapikan meja warung',
      ],
      phone: '085244332211',
      daysAgo: 6,
    },
    {
      id: 'lkr-106',
      code: '#LKR-106',
      title: 'Asisten Tukang Bangunan',
      category: JobCategory.Pertukangan,
      employerName: 'Pak Jaenal',
      district: DistrictCilegon.Jombang,
      wageAmount: 130000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–16.30 WIB (istirahat 1 jam)',
      breakText: '1 jam',
      tasks: [
        'Mengaduk semen dan menyiapkan bata/pasir',
        'Membantu pekerjaan renovasi teras rumah',
      ],
      phone: '087899001122',
      daysAgo: 2,
    },
    {
      id: 'lkr-107',
      code: '#LKR-107',
      title: 'Pengasuh Anak Harian',
      category: JobCategory.ART,
      employerName: 'Ibu Rina',
      district: DistrictCilegon.Cibeber,
      wageAmount: 100000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 07.30–16.00 WIB',
      tasks: [
        'Menemani anak usia 4 tahun bermain di rumah',
        'Menyiapkan makan siang sederhana untuk anak',
      ],
      phone: '081900112233',
      daysAgo: 7,
    },
    {
      id: 'lkr-108',
      code: '#LKR-108',
      title: 'Pencuci Piring Rumah Makan',
      category: JobCategory.Lainnya,
      employerName: 'H. Mamat',
      district: DistrictCilegon.Cilegon,
      wageAmount: 2400000,
      wagePeriod: WagePeriod.bulan,
      scheduleText: 'Dibayar bulanan · 09.00–17.00 WIB (makan siang ditanggung)',
      tasks: [
        'Mencuci peralatan makan dan dapur rumah makan',
        'Menjaga kebersihan area belakang dapur',
      ],
      phone: '081277889900',
      daysAgo: 8,
    },
  ]

  for (const j of activeSeed) {
    const approvedAt = new Date(now.getTime() - j.daysAgo * 24 * 60 * 60 * 1000)
    const submittedAt = addHours(approvedAt, -2)
    const expiresAt = addCalendarDays(approvedAt, 14)
    const normalized = normalizePhone(j.phone)

    await prisma.jobListing.upsert({
      where: { id: j.id },
      update: {},
      create: {
        id: j.id,
        code: j.code,
        title: j.title,
        category: j.category,
        employerName: j.employerName,
        district: j.district,
        wageAmount: j.wageAmount,
        wagePeriod: j.wagePeriod,
        scheduleText: j.scheduleText,
        breakText: j.breakText ?? null,
        tasks: j.tasks,
        tasksDescription: j.tasks.join('. '),
        whatsappNumber: normalized,
        whatsappHash: hashPhone(normalized),
        consentAccepted: true,
        consentRecordedAt: submittedAt,
        isVerified: true,
        status: JobStatus.active,
        riskLevel: ModerationRiskLevel.normal,
        submittedAt,
        moderationSlaDueAt: addHours(submittedAt, 24),
        approvedAt,
        expiresAt,
      },
    })
  }

  // Lowongan kedaluwarsa (kontak tersembunyi sesuai retensi UU PDP)
  const expiredAt = addCalendarDays(now, -1)
  await prisma.jobListing.upsert({
    where: { id: 'lkr-109' },
    update: {},
    create: {
      id: 'lkr-109',
      code: '#LKR-109',
      title: 'Helper Gudang Agen Beras (Kedaluwarsa)',
      category: JobCategory.Bongkar_Muat,
      employerName: 'UD Makmur',
      district: DistrictCilegon.Purwakarta,
      wageAmount: 115000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–16.00 WIB',
      tasks: ['Menimbang karung beras dan menata palet'],
      tasksDescription: 'Menimbang karung beras dan menata palet',
      whatsappNumber: '081200001111',
      whatsappHash: hashPhone('081200001111'),
      consentAccepted: true,
      consentRecordedAt: addCalendarDays(expiredAt, -14),
      isVerified: false,
      status: JobStatus.expired,
      riskLevel: ModerationRiskLevel.normal,
      submittedAt: addCalendarDays(expiredAt, -14),
      moderationSlaDueAt: addCalendarDays(expiredAt, -13),
      approvedAt: addCalendarDays(expiredAt, -14),
      expiresAt: expiredAt,
      contactHiddenAt: expiredAt,
      contactDeleteAfter: addWorkingDays(expiredAt, 14),
    },
  })

  // Antrean pra-moderasi (05 · Dasbor moderasi)
  await prisma.jobListing.upsert({
    where: { id: 'q-110' },
    update: {},
    create: {
      id: 'q-110',
      code: '#LKR-110',
      title: 'Penjaga Toko Harian',
      category: JobCategory.Penjaga_Toko,
      employerName: 'Ibu Hani',
      district: DistrictCilegon.Citangkil,
      wageAmount: 95000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–16.00 WIB',
      tasks: ['Dicari penjaga toko sembako, maks 25 tahun'],
      tasksDescription: 'Dicari penjaga toko sembako, maks 25 tahun dan jujur.',
      whatsappNumber: '081234567890',
      whatsappHash: hashPhone('081234567890'),
      consentAccepted: true,
      consentRecordedAt: addHours(now, -2),
      isVerified: false,
      status: JobStatus.high_risk,
      riskLevel: ModerationRiskLevel.high_risk,
      flaggedReason: 'Memuat batas usia calon pelamar',
      flaggedPhrases: ['maks 25 tahun'],
      submittedAt: addHours(now, -2),
      moderationSlaDueAt: addHours(now, 22),
    },
  })

  await prisma.jobListing.upsert({
    where: { id: 'q-111' },
    update: {},
    create: {
      id: 'q-111',
      code: '#LKR-111',
      title: 'Tukang Cat Harian',
      category: JobCategory.Pertukangan,
      employerName: 'Pak Darto',
      district: DistrictCilegon.Citangkil,
      wageAmount: 150000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–16.00 WIB',
      tasks: ['Mengecat pagar dan dinding teras rumah, alat disediakan.'],
      tasksDescription: 'Mengecat pagar dan dinding teras rumah, alat disediakan.',
      whatsappNumber: '085711223344',
      whatsappHash: hashPhone('085711223344'),
      consentAccepted: true,
      consentRecordedAt: addHours(now, -4),
      isVerified: false,
      status: JobStatus.pending,
      riskLevel: ModerationRiskLevel.normal,
      submittedAt: addHours(now, -4),
      moderationSlaDueAt: addHours(now, 20),
    },
  })

  // Lowongan terlapor & laporan warga #ADU-021 (05b · Laporan masyarakat)
  await prisma.jobListing.upsert({
    where: { id: 'lkr-999' },
    update: {},
    create: {
      id: 'lkr-999',
      code: '#LKR-999',
      title: 'Permintaan biaya transfer seragam',
      category: JobCategory.Lainnya,
      employerName: 'Oknum Tidak Dikenal',
      district: DistrictCilegon.Cibeber,
      wageAmount: 150000,
      wagePeriod: WagePeriod.hari,
      scheduleText: 'Dibayar harian · 08.00–17.00 WIB',
      tasks: ['Menjaga area gudang harian'],
      tasksDescription: 'Menjaga area gudang harian',
      whatsappNumber: '089988776655',
      whatsappHash: hashPhone('089988776655'),
      consentAccepted: true,
      consentRecordedAt: addHours(now, -14),
      isVerified: true,
      status: JobStatus.active,
      riskLevel: ModerationRiskLevel.normal,
      submittedAt: addHours(now, -14),
      moderationSlaDueAt: addHours(now, 10),
      approvedAt: addHours(now, -13),
      expiresAt: addCalendarDays(now, 13),
    },
  })

  await prisma.citizenReport.upsert({
    where: { code: '#ADU-021' },
    update: {},
    create: {
      id: 'rep-21',
      code: '#ADU-021',
      jobId: 'lkr-999',
      reason: ReportReason.FEE_DEMAND,
      evidenceSummary:
        'Pelapor menyertakan percakapan berisi permintaan transfer Rp 100.000 sebelum mulai kerja.',
      jobStatusAtReport: JobStatus.active,
      status: ReportStatus.open,
      slaDueAt: addHours(now, 36),
      createdAt: addHours(now, -12),
    },
  })

  // 4. Seed histori pendampingan Kader (04F)
  await prisma.kaderAssistanceRecord.upsert({
    where: { recordCode: 'REC-01' },
    update: {},
    create: {
      recordCode: 'REC-01',
      kaderId: 'KDR-CTK-04',
      residentName: 'Pak Slamet Riadi',
      activityType: 'Pendampingan pendaftaran',
      district: DistrictCilegon.Citangkil,
      recordedAt: addHours(now, -26),
    },
  })

  // 5. Seed log audit awal
  const auditCount = await prisma.auditLog.count()
  if (auditCount === 0) {
    await prisma.auditLog.createMany({
      data: [
        {
          action: 'Lowongan disetujui',
          detail: '#LKR-102 · Penjaga Toko Sembako',
          actorId: 'MOD-01',
          actorRole: 'moderator_admin',
          targetType: 'job',
          targetId: 'lkr-102',
          createdAt: addHours(now, -3),
        },
        {
          action: 'Kontak dihapus otomatis',
          detail: 'Masa retensi 14 hari kerja selesai (#LKR-088)',
          actorId: 'SYSTEM',
          actorRole: 'system',
          targetType: 'system',
          createdAt: addHours(now, -18),
        },
      ],
    })
  }

  console.log('Seed database GAWEIN selesai!')
}

main()
  .catch((err) => {
    console.error('Seed gagal:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
