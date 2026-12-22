export const JOB_CATEGORIES = [
  'ART',
  'Pertukangan',
  'Penjaga Toko',
  'Bongkar Muat',
  'Perkebunan',
  'Lainnya',
] as const

export type JobCategoryApi = (typeof JOB_CATEGORIES)[number]

export const DISTRICTS_CILEGON = [
  'Citangkil',
  'Jombang',
  'Cibeber',
  'Cilegon',
  'Ciwandan',
  'Gerogol',
  'Pulomerak',
  'Purwakarta',
] as const

export type DistrictCilegonApi = (typeof DISTRICTS_CILEGON)[number]

export const WAGE_PERIODS = ['hari', 'minggu', 'bulan', 'borongan'] as const
export type WagePeriodApi = (typeof WAGE_PERIODS)[number]

export const REPORT_REASONS = [
  'Meminta uang atau biaya',
  'Lowongan fiktif atau penipuan',
  'Diskriminasi usia atau fisik',
] as const

export type ReportReasonApi = (typeof REPORT_REASONS)[number]

export type AuthActorRole =
  | 'citizen'
  | 'kader'
  | 'moderator_admin'
  | 'moderator_reviewer'

export interface JwtActorPayload {
  sub: string
  role: AuthActorRole
  phoneHash?: string
  whatsappNumber?: string
  kaderId?: string
  moderatorId?: string
  moderatorRoleLabel?: 'Moderator Admin' | 'Moderator Kurasi'
  district?: DistrictCilegonApi
}
