/**
 * 물품 품의 목록 (3.9.5~) — 쇼핑몰 장바구니 글에서 품목을 읽고, 학교 회계 시스템에 올릴 품목 줄로 셈한다.
 * AI 도 인터넷도 쓰지 않는다. 엑셀로 쓰는 것은 electron/main/pumui.ts.
 *
 * 쿠팡 장바구니를 그대로 복사하면 한 품목이 이런 모양이다:
 *   상품명 / 옵션: … / 삭제 / (광고 문구) / 정가 / 할인율 / 판매가 / 원 / (개당 …) / (쿠폰 문구) / 수량
 * 판매가는 '수량을 곱한 줄 합계'다. 그래서 단가는 합계 ÷ 수량이다.
 */

export interface CartItem {
  name: string
  spec: string
  qty: number
  /** 장바구니에 적힌 그 줄의 합계(원) */
  total: number
}

export interface CartRead {
  items: CartItem[]
  /** 상품명은 찾았지만 금액을 읽지 못한 것 (품절 등) */
  unread: string[]
}

/** 화면의 표 한 줄 */
export interface PumuiRow {
  id: string
  name: string
  spec: string
  qty: number
  unit: string
  price: number
  /** 장바구니에서 읽은 줄 합계 — 수량이나 단가를 손으로 고치면 뺀다 */
  cart?: number
}

/** 엑셀에 쓸 한 줄 */
export type PumuiLine = Pick<PumuiRow, 'name' | 'spec' | 'qty' | 'unit' | 'price'>

export const DEFAULT_UNIT = '개'
export const MAX_ROWS = 500
const MAX_NUM = 9_999_999_999

const num = (s: string): number => Number(s.replace(/[,\s원]/g, ''))
/** (1개당 150원) 같은 개당 값 줄 */
const isPerUnit = (s: string): boolean => /^\(.*당.*\)$/.test(s)

export function parseCart(text: string): CartRead {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  // '삭제' 줄이 품목의 뼈대다. 바로 위가 옵션(있을 때)과 상품명이다.
  const heads: { name: string; spec: string; start: number; body: number }[] = []
  lines.forEach((l, i) => {
    if (l !== '삭제') return
    let at = i - 1
    let spec = ''
    const opt = /^옵션\s*[:：]\s*(.*)$/.exec(lines[at] ?? '')
    if (opt) {
      spec = opt[1].trim()
      at -= 1
    }
    const name = lines[at]
    if (name) heads.push({ name, spec, start: at, body: i + 1 })
  })

  const items: CartItem[] = []
  const unread: string[] = []
  heads.forEach((h, k) => {
    const body = lines.slice(h.body, heads[k + 1]?.start ?? lines.length)

    // 값: 'N%' 다음에 오는 금액이 판매가. 할인이 없으면 개당 값 · 수량이 나오기 전의 마지막 금액.
    let total = 0
    let priceAt = -1
    const pct = body.findIndex((l) => /^\d{1,2}%$/.test(l))
    for (let i = pct >= 0 ? pct + 1 : 0; i < body.length; i++) {
      const m = /^([\d,]+)\s*원?$/.exec(body[i])
      if (m && (/원$/.test(body[i]) || body[i + 1] === '원')) {
        total = num(m[1])
        priceAt = i
        if (pct >= 0) break
      } else if (priceAt >= 0 && (isPerUnit(body[i]) || /^\d{1,4}$/.test(body[i]))) break
    }
    if (!total) {
      unread.push(h.name)
      return
    }

    // 수량: 판매가 뒤에 혼자 있는 작은 숫자. 없으면 1.
    let qty = 1
    for (let i = priceAt + 1; i < body.length; i++) {
      if (/^\d{1,4}$/.test(body[i])) {
        qty = Math.max(1, Number(body[i]))
        break
      }
    }
    items.push({ name: h.name, spec: h.spec, qty, total })
  })
  return { items, unread }
}

/** 단가 × 수량이 장바구니 값보다 모자라지 않게, 나누어떨어지지 않으면 단가를 올림한다. */
export function unitPrice(it: Pick<CartItem, 'qty' | 'total'>): number {
  return Math.ceil(it.total / it.qty)
}

let seq = 0
const newId = (): string => `p${Date.now().toString(36)}${(seq++).toString(36)}`

export const blankRow = (): PumuiRow => ({ id: newId(), name: '', spec: '', qty: 1, unit: DEFAULT_UNIT, price: 0 })

export function rowsFromCart(items: CartItem[]): PumuiRow[] {
  return items.map((it) => ({ ...blankRow(), name: it.name, spec: it.spec, qty: it.qty, price: unitPrice(it), cart: it.total }))
}

/** 숫자 칸에 적은 글 → 0 이상의 정수 */
export function toCount(v: unknown): number {
  const n = Math.floor(Number(String(v ?? '').replace(/[^\d.]/g, '')))
  return Number.isFinite(n) ? Math.min(MAX_NUM, Math.max(0, n)) : 0
}

export const amountOf = (r: Pick<PumuiRow, 'qty' | 'price'>): number => r.qty * r.price
export const totalOf = (rows: Pick<PumuiRow, 'qty' | 'price'>[]): number => rows.reduce((n, r) => n + amountOf(r), 0)

/** 아무것도 적지 않은 줄 (저장할 때 뺀다) */
export const isBlankRow = (r: PumuiRow): boolean => !r.name.trim() && !r.spec.trim() && !r.price

/** 단가를 올림해 장바구니보다 커진 줄과 그 차이 */
export function roundingOf(rows: PumuiRow[]): { diff: number; rows: PumuiRow[] } {
  const off = rows.filter((r) => r.cart !== undefined && amountOf(r) !== r.cart)
  return { diff: off.reduce((n, r) => n + amountOf(r) - (r.cart ?? 0), 0), rows: off }
}

/** 저장하기 전에 볼 것 — 문제가 없으면 빈 글 */
export function checkRows(rows: PumuiRow[]): string {
  const used = rows.filter((r) => !isBlankRow(r))
  if (!used.length) return '저장할 품목이 없습니다.'
  if (used.length > MAX_ROWS) return `품목은 ${MAX_ROWS}개까지 저장할 수 있습니다.`
  for (const r of used) {
    const at = `${rows.indexOf(r) + 1}번 줄`
    if (!r.name.trim()) return `${at}의 품명을 적어 주세요.`
    if (r.qty < 1) return `${at}의 수량을 1 이상으로 적어 주세요.`
    if (r.price < 1) return `${at}의 단가를 적어 주세요.`
  }
  return ''
}

/** 이 PC 에 적어 둔 표를 다시 읽는다 (망가진 값은 버린다) */
export function readRows(raw: unknown): PumuiRow[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
    .slice(0, MAX_ROWS)
    .map((r) => ({
      id: newId(),
      name: String(r.name ?? ''),
      spec: String(r.spec ?? ''),
      qty: toCount(r.qty),
      unit: String(r.unit ?? DEFAULT_UNIT),
      price: toCount(r.price),
      ...(typeof r.cart === 'number' ? { cart: toCount(r.cart) } : {})
    }))
}
