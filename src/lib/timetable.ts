import { useCallback, useEffect, useMemo, useState } from 'react'
import { ymd } from '../../shared/neis'
import type { DatedChanges, MyTimetable, OwnTimetable, SchoolTimetable, TtRules } from '../../shared/timetable'
import {
  MY_CLASS_KEY,
  TT_DATED_KEY,
  TT_MANUAL_KEY,
  TT_ME_KEY,
  TT_RULES_KEY,
  TT_TIMES_KEY,
  mergeDated,
  mondayOf,
  myTimetable,
  ownDated,
  ownOff,
  parseDated,
  withDated,
  withTimes
} from '../../shared/timetable'
import { useCampus } from './campus'
import type { PeerPrefs } from '../../shared/ttpeers'
import type { SwapRecord } from '../../shared/ttswap'
import { TT_SWAPS_KEY, parseSwaps, swapActive } from '../../shared/ttswap'
import { EMPTY_PEERS, TT_PEERS_KEY, parsePeers } from '../../shared/ttpeers'

/** 과목 이름을 바꿔 보이기 { 수학: '공통수학' } */
export const TT_ALIAS_KEY = 'timetable_alias'

export interface TimesSetting {
  starts: string[]
  /** 수업 길이(분) */
  length: number
}

function parse<T>(raw: string, fallback: T): T {
  try {
    const v = JSON.parse(raw || 'null') as T | null
    return v ?? fallback
  } catch {
    return fallback
  }
}

export interface TimetableState {
  loaded: boolean
  tt: SchoolTimetable | null
  me: string
  manual: Record<string, string>
  /** 학교 서버에서 받은 내 시간표. 있으면 엑셀 대신 이것이 내 시간표의 바탕이다 */
  own: OwnTimetable | null
  /** 내가 그 날만 바꾼 수업 (날짜 → 교시 → 글) */
  dated: DatedChanges
  /** dated 에 학교 서버가 알려 준 교체 · 보강까지 — 보여 줄 때 쓴다 */
  shown: DatedChanges
  /** 학교 서버가 수업이 없다고 한 날 */
  off: Set<string>
  /** 수업 바꾸기에서 반영한 것 중 아직 그대로인 것 */
  swaps: SwapRecord[]
  /** 반영 기록 전부 (저장할 때 쓴다) */
  swapLog: SwapRecord[]
  times: TimesSetting
  alias: Record<string, string>
  myClass: string
  /** 블록 · 창체 설정 (수업 바꾸기 전에 확인) */
  rules: TtRules | null
  /** 동교과 선생님 명단에서 뺀 분 · 더한 분 */
  peers: PeerPrefs
  /** 학교 시간표 + 매주 고친 칸 + 교시 시각 + 과목 이름 바꾸기 — 매주 같은 내 시간표. 아무것도 없으면 null */
  base: MyTimetable | null
  /** base 에 이번 주(일요일이면 다음 주) 날짜별 바꿈까지 얹은 것 — 홈 · 오늘 패널이 쓴다 */
  my: MyTimetable | null
  reload: () => Promise<void>
  save: (key: string, value: unknown) => Promise<void>
}

/** 시간표 화면 · 홈 위젯이 함께 쓰는 내 시간표 */
export function useTimetable(): TimetableState {
  const [loaded, setLoaded] = useState(false)
  const [tt, setTt] = useState<SchoolTimetable | null>(null)
  const [me, setMe] = useState('')
  const [manual, setManual] = useState<Record<string, string>>({})
  const [dated, setDated] = useState<DatedChanges>({})
  const [swapLog, setSwapLog] = useState<SwapRecord[]>([])
  const [savedTimes, setTimes] = useState<TimesSetting>({ starts: [], length: 0 })
  const [alias, setAlias] = useState<Record<string, string>>({})
  const [myClass, setMyClass] = useState('')
  const [rules, setRules] = useState<TtRules | null>(null)
  const [peers, setPeers] = useState<PeerPrefs>(EMPTY_PEERS)

  const reload = useCallback(async () => {
    const [t, m, man, tm, al, mc, ru, pe, da, sw] = await Promise.all([
      window.api.tt.get(),
      window.api.setting.get(TT_ME_KEY),
      window.api.setting.get(TT_MANUAL_KEY),
      window.api.setting.get(TT_TIMES_KEY),
      window.api.setting.get(TT_ALIAS_KEY),
      window.api.setting.get(MY_CLASS_KEY),
      window.api.setting.get(TT_RULES_KEY),
      window.api.setting.get(TT_PEERS_KEY),
      window.api.setting.get(TT_DATED_KEY),
      window.api.setting.get(TT_SWAPS_KEY)
    ])
    setTt(t)
    setMe(m)
    setManual(parse(man, {}))
    const ts = parse<Partial<TimesSetting>>(tm, {})
    setTimes({ starts: Array.isArray(ts.starts) ? ts.starts : [], length: Number(ts.length) || 0 })
    setAlias(parse(al, {}))
    setMyClass(mc)
    const r = parse<TtRules | null>(ru, null)
    setRules(r && Array.isArray(r.blocks) && r.cce && typeof r.cce === 'object' ? r : null)
    setPeers(parsePeers(pe))
    setDated(parseDated(da))
    setSwapLog(parseSwaps(sw))
    setLoaded(true)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const save = useCallback(
    async (key: string, value: unknown) => {
      await window.api.setting.set(key, typeof value === 'string' ? value : JSON.stringify(value))
      await reload()
    },
    [reload]
  )

  const own = useCampus().tt
  // 1분마다 새 값이 오므로 내용이 같으면 다시 셈하지 않는다
  const ownKey = JSON.stringify(own)
  const server = useMemo(() => own, [ownKey])
  const times = useMemo(() => ({ ...savedTimes, length: savedTimes.length || server?.length || 50 }), [savedTimes, server])
  const shown = useMemo(() => mergeDated(ownDated(server, alias), dated), [server, alias, dated])
  const off = useMemo(() => ownOff(server), [server])

  const base = useMemo(() => {
    if (!server && !(tt && me) && !Object.keys(manual).length) return null
    const raw = myTimetable(tt, me, manual, server)
    return {
      ...raw,
      periods: withTimes(raw.periods, times.starts),
      grid: raw.grid.map((col) => col.map((s) => (s && (!s.manual || s.lesson) && alias[s.subject] ? { ...s, subject: alias[s.subject] } : s)))
    }
  }, [tt, me, manual, times, alias, server])

  // 날짜가 바뀌면(자정을 넘겨 켜 둔 경우) 다음 그리기에서 새 주로
  const monday = mondayOf(ymd(new Date()))
  const my = useMemo(() => (base ? withDated(base, monday, shown, off) : null), [base, monday, shown, off])

  const swaps = useMemo(() => swapLog.filter((r) => swapActive({ manual, dated }, r)), [swapLog, manual, dated])

  return { loaded, tt, me, manual, own: server, dated, shown, off, swaps, swapLog, times, alias, myClass, rules, peers, base, my, reload, save }
}

/** 오늘 요일 칸(월=0, 주말은 -1)과 지금 시각 HH:MM */
export function nowInfo(): { day: number; hhmm: string } {
  const d = new Date()
  const w = d.getDay()
  return {
    day: w >= 1 && w <= 6 ? w - 1 : -1,
    hhmm: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }
}
