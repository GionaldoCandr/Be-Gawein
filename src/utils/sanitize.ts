/**
 * Sanitasi input teks di sisi server (OWASP A05 Injection / XSS mitigation)
 * Menghapus tag HTML serta karakter kontrol berbahaya tanpa mengubah teks Bahasa Indonesia biasa.
 */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
}

export function sanitizeStringArray(items: string[]): string[] {
  return items
    .map((item) => sanitizePlainText(item))
    .filter((item) => item.length > 0)
}
