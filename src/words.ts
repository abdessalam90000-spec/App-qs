/** تحويل المبلغ إلى حروف عربية — لاستخدامه في وصل الحقوق */

const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة']
const TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر']
const TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة']

function under1000(n: number): string {
  const parts: string[] = []
  const h = Math.floor(n / 100)
  const rest = n % 100
  if (h) parts.push(HUNDREDS[h])
  if (rest) {
    if (rest < 10) parts.push(ONES[rest])
    else if (rest < 20) parts.push(TEENS[rest - 10])
    else {
      const t = Math.floor(rest / 10)
      const o = rest % 10
      parts.push(o ? `${ONES[o]} و${TENS[t]}` : TENS[t])
    }
  }
  return parts.join(' و')
}

function scaleWord(n: number, singular: string, dual: string, plural: string): string {
  if (n === 1) return singular
  if (n === 2) return dual
  if (n >= 3 && n <= 10) return `${under1000(n)} ${plural}`
  return `${under1000(n)} ${singular}`
}

export function arabicAmountWords(amount: number): string {
  const n = Math.floor(Math.abs(amount))
  if (n === 0) return 'صفر درهم'
  const groups: Array<[number, string, string, string]> = [
    [1000000, 'مليون', 'مليونان', 'ملايين'],
    [1000, 'ألف', 'ألفان', 'آلاف'],
    [1, '', '', ''],
  ]
  const chunks: string[] = []
  let rest = n
  for (const [value, s, d, p] of groups) {
    if (value === 1) {
      if (rest > 0) chunks.push(under1000(rest))
      break
    }
    const q = Math.floor(rest / value)
    if (q > 0) {
      chunks.push(scaleWord(q, s, d, p))
      rest -= q * value
    }
  }
  return `${chunks.filter(Boolean).join(' و')} درهماً مغربياً`
}
