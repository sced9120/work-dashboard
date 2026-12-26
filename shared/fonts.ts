/**
 * 화면 글꼴 (3.9.10~, 설정 → 화면 · 테마 → 글꼴).
 * 화면에만 쓴다 — 한글 · 엑셀 · PDF 로 저장하는 문서의 글꼴은 그대로다.
 */

export type FontId = 'keris' | 'pretendard' | 'malgun' | 'santteut' | 'custom'
export type WeightId = 'thin' | 'clear'

export const FONTS: { id: Exclude<FontId, 'custom'>; name: string; desc: string; css: string }[] = [
  { id: 'keris', name: '케리스 배움체', desc: '기본 글꼴. 제목은 산뜻돋움으로 보입니다', css: "'KERIS Baeum'" },
  { id: 'pretendard', name: '프리텐다드', desc: '반듯하고 작은 글자도 또렷한 화면용 글꼴', css: "'Pretendard Variable'" },
  { id: 'malgun', name: '맑은 고딕', desc: '윈도우와 한글에서 늘 보던 글꼴', css: "'Malgun Gothic'" },
  { id: 'santteut', name: '학교안심 산뜻돋움', desc: '모서리가 부드럽고 폭이 좁은 글꼴', css: "'Hakgyoansim Santteut'" }
]

/** 고른 글꼴에 없는 글자를 받쳐 주는 글꼴 */
const FALLBACK = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Segoe UI', sans-serif"

export const okFont = (v: unknown): FontId => (v === 'custom' || FONTS.some((f) => f.id === v) ? (v as FontId) : 'keris')

/** 글꼴 이름 다듬기 — CSS 에 그대로 들어가므로 따옴표 · 괄호 같은 것은 뺀다 */
export function cleanFontName(v: unknown): string {
  return typeof v === 'string'
    ? v
        .replace(/["'\\;{}<>()\u0000-\u001f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80)
    : ''
}

/** 화면 글 · 제목에 쓸 font-family. null 이면 스타일 파일의 기본값 그대로 */
export function fontStack(id: FontId, name = ''): string | null {
  if (id === 'keris') return null
  if (id === 'custom') {
    const n = cleanFontName(name)
    return n ? `'${n}', ${FALLBACK}` : null
  }
  return `${FONTS.find((f) => f.id === id)!.css}, ${FALLBACK}`
}

// 윈도우는 한글 글꼴도 영어 이름으로 알려 주는 일이 많다 (고딕이라는 말만으로는 Century Gothic 과 가를 수 없다)
const KNOWN = /malgun|gulim|dotum|batang|gungsuh|nanum|pretendard|spoqa|noto (sans|serif) (cjk )?kr|hancom|haansoft|^hcr |kopub|^suit|sans kr|gmarket|maruburi|ridibatang|d2coding|keris|hakgyoansim|^h[ym]|^(ami|expo|headline|magic|moeumt|pyunji|yet) ?[rm]?$/i

/**
 * 표 · 날짜 · 수처럼 자릿수를 맞출 곳의 font-family. null 이면 스타일 파일의 기본값 그대로.
 * 배움체 · 산뜻돋움은 1 이 다른 숫자의 절반 폭이고 폭을 맞추는 기능도 없어, 숫자만 프리텐다드(Orbit Digits)로 바꿔 쓴다.
 */
export function numStack(id: FontId, name = ''): string | null {
  const s = fontStack(id, name)
  return s && id === 'santteut' ? `'Orbit Digits', ${s}` : s
}

/** 이 PC 의 글꼴 이름 — 한 이름씩, 한글 글꼴로 보이는 것을 앞에 */
export function sortFamilies(list: string[]): { korean: string[]; other: string[] } {
  const all = [...new Set(list.filter((n) => n && !n.startsWith('@')).map(cleanFontName))].filter(Boolean)
  const cmp = (a: string, b: string): number => a.localeCompare(b, 'ko')
  const isKo = (n: string): boolean => /[가-힣]/.test(n) || KNOWN.test(n)
  return { korean: all.filter(isKo).sort(cmp), other: all.filter((n) => !isKo(n)).sort(cmp) }
}
