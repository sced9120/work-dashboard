import { ymd } from '../../shared/neis'
import { TT_DATED_KEY, TT_MANUAL_KEY, dayIndex, myTimetable, slotText, weekDate, withDated } from '../../shared/timetable'
import type { ChainOption } from '../../shared/ttchain'
import type { MyChange, SwapRecord, SwapScope } from '../../shared/ttswap'
import { TT_SWAPS_KEY, addSwap, applySwap, myChanges, swapProblems, undoSwap } from '../../shared/ttswap'
import { useConfirm } from './confirm'
import { useToast } from './toast'
import type { TimetableState } from './timetable'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const md = (day: string): string => {
  const d = new Date(`${day}T00:00:00`)
  return `${d.getMonth() + 1}. ${d.getDate()}.(${WEEK[d.getDay()]})`
}

/** 비우려는 수업 */
export interface SwapTarget {
  /** 비울 날 */
  date: string
  /** 비울 교시 (0부터) */
  period: number
  cls: string
  subject: string
}

/** 수업 바꾸기의 [이번 주만 바꾸기] · [계속 바꾸기] 와 되돌리기 (3.8.1~) */
export function useSwapActions(T: TimetableState): {
  apply: (o: ChainOption, scope: SwapScope, target: SwapTarget) => Promise<void>
  undo: (r: SwapRecord) => Promise<void>
} {
  const toast = useToast()
  const ask = useConfirm()

  const apply = async (o: ChainOption, scope: SwapScope, target: SwapTarget): Promise<void> => {
    const base = T.base
    const changes = myChanges(o.moves, T.me)
    if (!T.tt || !base || !changes.length) return
    const today = ymd(new Date())
    const monday = weekDate(target.date, 0)
    const label = (p: number): string => base.periods[p]?.label ?? `${p + 1}교시`
    const where = (c: MyChange): string => (scope === 'week' ? `${md(weekDate(monday, c.day))} ${label(c.period)}` : `매주 ${base.days[c.day]}요일 ${label(c.period)}`)
    const current = scope === 'week' ? withDated(base, monday, T.shown, T.off) : base
    const problems = swapProblems(changes, current, T.alias, where)
    if (problems.length) {
      toast(`반영하지 않았습니다. ${problems[0]} 먼저 바꾼 것을 되돌리거나 [내 시간표] 를 확인해 주세요.`, 'err')
      return
    }
    const ok = await ask({
      title: scope === 'week' ? `${md(monday)} 주만 바꿀까요?` : '매주 시간표를 바꿀까요?',
      body: (
        <>
          <ul className="tt-swap-confirm">
            {changes.map((c) => (
              <li key={`${c.day}-${c.period}`}>
                <b>{where(c)}</b>
                <span>
                  {slotText(current.grid[c.day]?.[c.period] ?? null) || '빈 시간'} → <b>{c.in ? `${c.in.cls} ${T.alias[c.in.subject] ?? c.in.subject}` : '빈 시간'}</b>
                </span>
              </li>
            ))}
          </ul>
          <p style={{ marginBottom: 0 }}>
            {scope === 'week' ? '그 주에만' : '다시 되돌리기 전까지 모든 주에'} <b>내 시간표</b>(홈 · 오늘 패널 · 업무 도우미)가 바뀝니다. 다른 선생님 · 학급
            시간표는 그대로이니, 실제 교체는 시간표 담당 선생님과 확인해 주세요.
          </p>
        </>
      ),
      okText: scope === 'week' ? '이 주만 바꾸기' : '계속 바꾸기'
    })
    if (!ok) return
    const r = applySwap({ manual: T.manual, dated: T.dated }, changes, {
      scope,
      monday,
      today,
      base,
      file: myTimetable(T.tt, T.me, {}, T.own),
      alias: T.alias,
      id: `s${Date.now().toString(36)}`,
      title: `${md(target.date)} ${label(target.period)} ${target.cls} ${T.alias[target.subject] ?? target.subject} 비우기`,
      day: dayIndex(target.date),
      period: target.period
    })
    if (scope === 'week') await window.api.setting.set(TT_DATED_KEY, JSON.stringify(r.dated))
    else await window.api.setting.set(TT_MANUAL_KEY, JSON.stringify(r.manual))
    await T.save(TT_SWAPS_KEY, addSwap(T.swapLog, r.record))
    toast(scope === 'week' ? '그 주 내 시간표에 반영했습니다.' : '내 시간표에 반영했습니다. 모든 주가 바뀝니다.', 'ok')
  }

  const undo = async (r: SwapRecord): Promise<void> => {
    const u = undoSwap({ manual: T.manual, dated: T.dated }, r)
    if (r.scope === 'week') await window.api.setting.set(TT_DATED_KEY, JSON.stringify(u.dated))
    else await window.api.setting.set(TT_MANUAL_KEY, JSON.stringify(u.manual))
    await T.save(
      TT_SWAPS_KEY,
      T.swapLog.filter((x) => x.id !== r.id)
    )
    toast(u.kept ? `되돌렸습니다. 그 뒤에 고친 ${u.kept}칸은 그대로 두었습니다.` : '되돌렸습니다.', 'ok')
  }

  return { apply, undo }
}
