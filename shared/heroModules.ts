/**
 * 홈 '지금 · 오늘 수업' 칸 안의 모듈 (3.8.1~) — 무엇을 어떤 차례와 폭으로 보일지.
 * DB 설정 today_hero 에 남는다.
 */
export const HERO_KEY = 'today_hero'

export type HeroModuleId = 'now' | 'clock' | 'track' | 'todo'

export interface HeroModule {
  id: HeroModuleId
  on: boolean
  /** 한 줄 전체를 쓰는지 (아니면 절반) */
  wide: boolean
}

export const HERO_NAMES: Record<HeroModuleId, string> = {
  now: '지금 수업',
  clock: '시각 · 날짜',
  track: '오늘 교시 띠',
  todo: '오늘 할 일'
}

/** 처음 모양 — 지금 수업과 시각 · 날짜를 절반씩, 그 아래 교시 띠와 오늘 할 일 */
export const defaultHero = (): HeroModule[] => [
  { id: 'now', on: true, wide: false },
  { id: 'clock', on: true, wide: false },
  { id: 'track', on: true, wide: true },
  { id: 'todo', on: true, wide: true }
]

/** 저장한 차례를 따르고, 모르는 것 · 겹친 것은 버리고, 빠진 것은 처음 값으로 뒤에 붙인다 */
export function parseHero(raw: string): HeroModule[] {
  const base = defaultHero()
  try {
    const v = JSON.parse(raw || 'null') as { items?: unknown } | null
    if (!v || !Array.isArray(v.items)) return base
    const out: HeroModule[] = []
    for (const r of v.items as Partial<HeroModule>[]) {
      const def = base.find((m) => m.id === r?.id)
      if (!def || out.some((m) => m.id === def.id)) continue
      out.push({ id: def.id, on: typeof r.on === 'boolean' ? r.on : def.on, wide: typeof r.wide === 'boolean' ? r.wide : def.wide })
    }
    return [...out, ...base.filter((m) => !out.some((o) => o.id === m.id))]
  } catch {
    return base
  }
}

/** 한 칸 앞(-1) · 뒤(1)로 */
export function moveModule(list: HeroModule[], id: HeroModuleId, d: -1 | 1): HeroModule[] {
  const i = list.findIndex((m) => m.id === id)
  const j = i + d
  if (i < 0 || j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}
