/**
 * 교과진도표 만들기 창 (3.9.12~) — 과목 → 맡은 반 → 쉬는 날 → 단원과 쪽 → 확인, 한 단계씩.
 * 고치기도 같은 창으로 한다(원하는 단계부터 열림). [완료]를 누르기 전에는 진도표가 바뀌지 않는다.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { DaySpan } from '../../shared/courseCalendar'
import { shortDay } from '../../shared/courseCalendar'
import type { CoursePlan, CourseUnit } from '../../shared/coursePlan'
import { buildPlan, defaultTerm, mergeSpans, scheduleToSpans } from '../../shared/coursePlan'
import type { TtSubject } from '../../shared/courseProgress'
import { WEEKDAYS, blankUnit, fillEnds, newClass, pageProblems, parseUnits, splitHours, weeklyOfClass } from '../../shared/courseProgress'
import { useConfirm } from '../lib/confirm'
import { holidaySpans, holidaysFor } from '../lib/course'
import { useToast } from '../lib/toast'
import StandardPicker, { appendStandards } from './StandardPicker'

export const WIZARD_STEPS = ['과목과 학기', '맡은 반', '쉬는 날', '단원과 쪽', '확인']

interface Props {
  start: CoursePlan
  /** 새로 만드는지, 고치는지 */
  fresh: boolean
  step?: number
  subjects: TtSubject[]
  onDone: (p: CoursePlan) => void
  onClose: () => void
}

/** 학년도 고르기 — 올해 앞뒤로, 저장해 둔 해도 넣는다 */
function yearChoices(cur: number): number[] {
  const now = new Date().getFullYear()
  return [...new Set([now - 1, now, now + 1, cur])].sort((a, b) => a - b)
}

const int = (v: string, max: number): number => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)))

/** 가장 흔한 주당 시수 — 문서와 주별 진도표의 기준 */
function commonWeekly(p: CoursePlan): number {
  const n = new Map<number, number>()
  for (const c of p.classes) {
    const w = weeklyOfClass(c)
    if (w) n.set(w, (n.get(w) ?? 0) + 1)
  }
  const top = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
  return top ? Math.min(35, top[0]) : p.weeklyHours
}

export default function CourseWizard({ start, fresh, step: first = 0, subjects, onDone, onClose }: Props): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const [p, setP] = useState<CoursePlan>(start)
  const [step, setStep] = useState(first)
  const [paste, setPaste] = useState('')
  const [pasting, setPasting] = useState(false)
  const [bulk, setBulk] = useState({ grade: 1, from: 1, to: 6 })
  const [picker, setPicker] = useState<string | null>(null)
  const [neis, setNeis] = useState(false)
  // 처음 만들 때 단원 시간은 쪽수대로 저절로 나눈다. 시간을 손으로 고치면 그만둔다
  const [auto, setAuto] = useState(!start.units.some((u) => u.hours > 0))
  const box = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const patch = (x: Partial<CoursePlan>): void => setP((v) => ({ ...v, ...x }))
  const hol = useMemo(() => holidaysFor(p.start, p.end), [p.start, p.end])
  const built = useMemo(() => buildPlan(p, hol.list, hol.known), [p, hol])
  const total = built.total

  const units = (list: CourseUnit[], again = auto): void => {
    // 끝 쪽을 아직 비워 둔 단원도 짐작한 쪽수로 나눈다(칸에는 적지 않는다)
    const h = again && total ? splitHours(fillEnds(list), total) : list
    patch({ units: list.map((u, i) => ({ ...u, hours: h[i].hours })) })
  }
  const setUnit = (id: string, x: Partial<CourseUnit>, again = auto): void => units(p.units.map((u) => (u.id === id ? { ...u, ...x } : u)), again)

  // 반 · 쉬는 날이 바뀌어 학기 시간이 달라지면 자동으로 나눈 시간도 다시
  useEffect(() => {
    if (auto && total) setP((v) => (v.units.length ? { ...v, units: splitHours(v.units, total) } : v))
  }, [total, auto])

  const close = async (): Promise<void> => {
    if (JSON.stringify(p) !== JSON.stringify(start)) {
      const yes = await ask({ title: fresh ? '만들던 진도표를 버릴까요?' : '고친 것을 버릴까요?', body: '이 창에서 적은 내용이 저장되지 않습니다.', okText: '버리기', danger: true })
      if (!yes) return
    }
    onClose()
  }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // 위에 성취기준 창 · 확인 창이 떠 있으면 그쪽이 먼저
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.std-pick-back, .ask-back')) return
      void closeRef.current()
    }
    // 확인 창이 먼저 닫혀 버리기 전에 보려고 capture 로
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  useEffect(() => {
    bodyRef.current?.scrollTo(0, 0)
    ;(bodyRef.current?.querySelector<HTMLElement>('[data-first]') ?? box.current)?.focus()
  }, [step])

  const pickSubject = (s: TtSubject): void => {
    // 반을 아직 넣지 않았거나 다른 과목에서 불러온 것이면 이 과목 반으로 바꾼다
    const touched = p.classes.some((c) => c.marks.length || Object.keys(c.held).length)
    patch({ subject: s.subject, ...(touched ? {} : { classes: s.classes.map((c) => newClass(c.name, c.hours)) }) })
  }
  const mine = subjects.find((s) => s.subject === p.subject.trim())
  const loadClasses = (): void => {
    if (!mine) return
    const add = mine.classes.filter((c) => !p.classes.some((x) => x.name === c.name))
    // 이미 있는 반은 요일별 시간만 시간표대로 맞춘다(맞춰 둔 진도는 그대로)
    patch({ classes: [...p.classes.map((c) => ({ ...c, hours: mine.classes.find((x) => x.name === c.name)?.hours ?? c.hours })), ...add.map((c) => newClass(c.name, c.hours))] })
    toast(`시간표에서 ${mine.classes.length}개 반을 맞췄습니다.`, 'ok')
  }

  const addNeis = async (): Promise<void> => {
    setNeis(true)
    try {
      const r = await window.api.neis.schedule(p.start, p.end)
      if (!r.ok) {
        toast(r.error || '나이스 학사일정을 받지 못했습니다. [설정]에서 학교를 연결했는지 확인해 주세요.', 'err')
        return
      }
      const spans = scheduleToSpans(r.data)
      setP((v) => ({ ...v, noClass: mergeSpans(v.noClass, spans).list }))
      const added = mergeSpans(p.noClass, spans).added
      toast(added ? `휴업일 · 정기시험 ${added}건을 넣었습니다. 맞는지 확인해 주세요.` : '더 넣을 휴업일 · 정기시험이 없습니다.', added ? 'ok' : undefined)
    } catch {
      toast('나이스 학사일정을 받지 못했습니다.', 'err')
    } finally {
      setNeis(false)
    }
  }

  const setSpan = (i: number, x: Partial<DaySpan>): void => patch({ noClass: p.noClass.map((s, k) => (k === i ? { ...s, ...x } : s)) })

  const readPaste = (): void => {
    const got = fillEnds(parseUnits(paste))
    if (!got.length) {
      toast('단원을 읽지 못했습니다. 한 줄에 단원 하나씩 적어 주세요.', 'err')
      return
    }
    const timed = got.every((u) => u.hours > 0)
    setAuto(!timed)
    units([...p.units, ...got], !timed)
    setPaste('')
    setPasting(false)
    toast(`단원 ${got.length}개를 넣었습니다.`, 'ok')
  }

  /** 이 단계에서 넘어가지 못할 까닭 */
  const stop = (i: number): string => {
    if (i === 0) return !p.subject.trim() ? '과목 이름을 적어 주세요' : built.error ?? ''
    if (i === 1) {
      if (!p.classes.length) return '맡은 반을 하나 넘게 넣어 주세요'
      const names = p.classes.map((c) => c.name.trim())
      if (names.some((n) => !n)) return '이름이 빈 반이 있습니다'
      if (new Set(names).size !== names.length) return '이름이 같은 반이 있습니다'
      const none = p.classes.find((c) => !weeklyOfClass(c))
      return none ? `${none.name}반의 수업 요일을 눌러 주세요` : ''
    }
    if (i === 2) return built.error ?? ''
    if (i === 3) {
      if (!p.units.length) return '단원을 하나 넘게 넣어 주세요. 「교과서 한 권으로」를 쓰면 쪽수만 적어도 됩니다'
      if (p.units.some((u) => !u.name.trim())) return '이름이 빈 단원이 있습니다'
      return pageProblems(p.units)[0] ?? (p.units.some((u) => u.hours <= 0) ? '시간이 0 인 단원이 있습니다' : '')
    }
    return ''
  }
  const why = stop(step)

  const go = (to: number): void => {
    let next = p
    if (step === 1) next = { ...next, weeklyHours: commonWeekly(next) }
    if (step === 3) next = { ...next, units: fillEnds(next.units) }
    // 새로 만들 때는 공휴일을 미리 넣어 둔다
    if (step < 2 && to >= 2 && fresh && !next.noClass.length) next = { ...next, noClass: holidaySpans(next.start, next.end) }
    if (next !== p) setP(next)
    setStep(to)
  }
  const forward = (): void => {
    if (why) {
      toast(`${why}.`, 'err')
      return
    }
    if (step === WIZARD_STEPS.length - 1) {
      for (let i = 0; i < step; i++) {
        const w = stop(i)
        if (w) {
          toast(`${w}.`, 'err')
          setStep(i)
          return
        }
      }
      onDone({ ...p, weeklyHours: commonWeekly(p) })
      return
    }
    go(step + 1)
  }

  const diff = built.unitHours - total

  return createPortal(
    <div className="cw-back">
      <div className="cw" role="dialog" aria-modal="true" aria-labelledby="cw-title" ref={box} tabIndex={-1}>
        <header className="cw-head">
          <b id="cw-title">{fresh ? '교과진도표 만들기' : '교과진도표 고치기'}</b>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void close()}>
            닫기
          </button>
        </header>
        <ol className="cw-steps">
          {WIZARD_STEPS.map((s, i) => (
            <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>
              <button type="button" disabled={fresh && i > step} onClick={() => (i > step && why ? toast(`${why}.`, 'err') : go(i))} aria-current={i === step ? 'step' : undefined}>
                <i>{i < step ? '✓' : i + 1}</i>
                {s}
              </button>
            </li>
          ))}
        </ol>

        <div className="cw-body cp-card" ref={bodyRef}>
          {step === 0 && (
            <>
              <h3>어떤 과목의 진도표인가요?</h3>
              {subjects.length > 0 && (
                <div className="cw-chips">
                  <span className="small muted">내 시간표에서</span>
                  {subjects.map((s) => (
                    <button key={s.subject} type="button" className={`cw-chip ${p.subject.trim() === s.subject ? 'on' : ''}`} onClick={() => pickSubject(s)}>
                      {s.subject} <small>{s.classes.length}개 반</small>
                    </button>
                  ))}
                </div>
              )}
              <div className="cw-two">
                <label className="field">
                  <span className="cp-lbl">과목</span>
                  <input data-first type="text" value={p.subject} onChange={(e) => patch({ subject: e.target.value })} placeholder="예: 공통수학1" />
                </label>
                <label className="field">
                  <span className="cp-lbl">교과서 (안 적어도 됩니다)</span>
                  <input type="text" value={p.book} onChange={(e) => patch({ book: e.target.value })} placeholder="예: ○○출판사" />
                </label>
              </div>
              <h3>언제 하나요?</h3>
              <div className="cw-chips">
                <select value={p.year} onChange={(e) => patch({ year: Number(e.target.value), ...defaultTerm(Number(e.target.value), p.term), ...(fresh ? { noClass: [] } : {}) })} aria-label="학년도">
                  {yearChoices(p.year).map((y) => (
                    <option key={y} value={y}>
                      {y}학년도
                    </option>
                  ))}
                </select>
                {([1, 2] as const).map((t) => (
                  <button key={t} type="button" className={`cw-chip ${p.term === t ? 'on' : ''}`} aria-pressed={p.term === t} onClick={() => p.term !== t && patch({ term: t, ...defaultTerm(p.year, t), ...(fresh ? { noClass: [] } : {}) })}>
                    {t}학기
                  </button>
                ))}
              </div>
              <div className="cw-two">
                <label className="field">
                  <span className="cp-lbl">첫 수업일</span>
                  <input type="date" value={p.start} onChange={(e) => patch({ start: e.target.value })} />
                </label>
                <label className="field">
                  <span className="cp-lbl">마지막 수업일</span>
                  <input type="date" value={p.end} onChange={(e) => patch({ end: e.target.value })} />
                </label>
              </div>
              <p className="hint">날짜는 어림한 값입니다. 학교 학사일정에 맞춰 고쳐 주세요.</p>
            </>
          )}

          {step === 1 && (
            <>
              <h3>어느 반을 무슨 요일에 가르치나요?</h3>
              <p className="hint">요일을 누를 때마다 0 → 1 → 2시간으로 바뀝니다. 이 요일대로 반마다 진도를 셉니다.</p>
              <div className="cw-chips">
                {mine && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={loadClasses}>
                    내 시간표에서 맞추기
                  </button>
                )}
                <span className="cw-bulk">
                  <input type="number" min={1} max={6} value={bulk.grade} onChange={(e) => setBulk({ ...bulk, grade: int(e.target.value, 6) })} aria-label="학년" />
                  학년
                  <input type="number" min={1} max={20} value={bulk.from} onChange={(e) => setBulk({ ...bulk, from: int(e.target.value, 20) })} aria-label="첫 반" />~
                  <input type="number" min={1} max={20} value={bulk.to} onChange={(e) => setBulk({ ...bulk, to: int(e.target.value, 20) })} aria-label="끝 반" />반
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const have = new Set(p.classes.map((c) => c.name.trim()))
                      const add: string[] = []
                      for (let n = Math.max(1, bulk.from); n <= bulk.to; n++) if (!have.has(`${bulk.grade || 1}-${n}`)) add.push(`${bulk.grade || 1}-${n}`)
                      patch({ classes: [...p.classes, ...add.map((n) => newClass(n))].slice(0, 40) })
                    }}
                  >
                    한꺼번에 넣기
                  </button>
                </span>
                <button type="button" className="btn btn-sm" onClick={() => patch({ classes: [...p.classes, newClass()].slice(0, 40) })}>
                  ＋ 반 하나
                </button>
              </div>
              {p.classes.length === 0 ? (
                <div className="empty small">아직 반이 없습니다. 위에서 넣어 주세요.</div>
              ) : (
                <div className="cw-classes">
                  {p.classes.map((c) => {
                    const set = (x: Partial<typeof c>): void => patch({ classes: p.classes.map((y) => (y.id === c.id ? { ...y, ...x } : y)) })
                    return (
                      <div key={c.id} className="cw-class">
                        <input type="text" value={c.name} onChange={(e) => set({ name: e.target.value })} placeholder="예: 1-3" aria-label="반 이름" />
                        {WEEKDAYS.map((d, i) => (
                          <button
                            key={d}
                            type="button"
                            className={`cw-day ${c.hours[i] ? 'on' : ''}`}
                            onClick={() => set({ hours: c.hours.map((h, k) => (k === i ? (h >= 2 ? 0 : h + 1) : h)) })}
                            aria-label={`${c.name || '반'} ${d}요일 ${c.hours[i]}시간`}
                          >
                            {d}
                            <b>{c.hours[i] || '·'}</b>
                          </button>
                        ))}
                        <span className="small muted">주 {weeklyOfClass(c)}시간</span>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch({ classes: p.classes.filter((x) => x.id !== c.id) })} aria-label={`${c.name || '이름 없는 반'} 빼기`}>
                          빼기
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <h3>수업이 없는 날을 확인해 주세요</h3>
              <p className="hint">공휴일은 넣어 두었습니다. 정기시험 · 재량휴업일은 나이스에서 가져오거나 직접 넣으세요. 이날은 진도를 세지 않습니다.</p>
              <div className="cw-chips">
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void addNeis()} disabled={neis}>
                  {neis ? '받는 중…' : '나이스 학사일정에서 넣기'}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => patch({ noClass: [...p.noClass, { from: p.start, to: p.start, label: '' }] })}>
                  ＋ 직접 넣기
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const m = mergeSpans(p.noClass, holidaySpans(p.start, p.end))
                    patch({ noClass: m.list })
                    toast(m.added ? `공휴일 ${m.added}개를 넣었습니다.` : '학기 안 평일 공휴일은 이미 모두 들어 있습니다.', m.added ? 'ok' : undefined)
                  }}
                >
                  공휴일 다시 넣기
                </button>
              </div>
              {built.error && <div className="note note-warn small">{built.error}</div>}
              <div className="cp-spans">
                {p.noClass.map((s, i) => (
                  <div key={i} className="cp-span">
                    <input type="date" value={s.from} onChange={(e) => setSpan(i, { from: e.target.value, to: s.to && s.to >= e.target.value ? s.to : e.target.value })} aria-label={`${i + 1}번째 시작일`} />
                    <span className="muted">~</span>
                    <input type="date" value={s.to} min={s.from} onChange={(e) => setSpan(i, { to: e.target.value })} aria-label={`${i + 1}번째 끝날`} />
                    <input type="text" value={s.label} onChange={(e) => setSpan(i, { label: e.target.value })} placeholder="이름 (예: 1회 정기고사)" aria-label={`${i + 1}번째 이름`} />
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch({ noClass: p.noClass.filter((_x, k) => k !== i) })} aria-label={`${s.label || `${i + 1}번째`} 빼기`}>
                      빼기
                    </button>
                  </div>
                ))}
                {!p.noClass.length && <div className="empty small">아직 없습니다.</div>}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h3>교과서를 어떤 차례로 나가나요?</h3>
              <p className="hint">
                단원 이름과 <b>시작 쪽</b>만 적으면 끝 쪽은 다음 단원 앞까지로 채웁니다. 시간은 쪽수대로 나눠 드리고, 고칠 수 있습니다. 쪽을 비우면 차시로 셉니다.
              </p>
              <div className="cw-chips">
                <button type="button" className="btn btn-sm btn-primary" onClick={() => units([...p.units, blankUnit()])}>
                  ＋ 단원
                </button>
                <button type="button" className="btn btn-sm" aria-expanded={pasting} onClick={() => setPasting((v) => !v)}>
                  차례 붙여 넣기
                </button>
                {!p.units.length && (
                  <button type="button" className="btn btn-sm" onClick={() => units([blankUnit({ name: '교과서', pageFrom: 10 })])}>
                    교과서 한 권으로
                  </button>
                )}
                {p.units.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      if (total < p.units.length) {
                        toast(`학기 시간(${total}시간)이 단원 수보다 적습니다.`, 'err')
                        return
                      }
                      setAuto(true)
                      units(fillEnds(p.units), true)
                    }}
                  >
                    시간을 쪽수대로 나누기
                  </button>
                )}
                <span className="spacer" />
                <span className={`badge ${diff === 0 ? '' : 'badge-warn'}`}>
                  단원 {built.unitHours}시간 / 학기 {total}시간{diff ? (diff > 0 ? ` · ${diff}시간 많음` : ` · ${-diff}시간 남음`) : ''}
                </span>
              </div>
              {pasting && (
                <div className="cw-paste">
                  <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'한 줄에 단원 하나씩\nⅠ. 다항식 10~39쪽\nⅡ. 방정식과 부등식 40~95쪽 24시간\n엑셀에서 복사한 줄(단원 · 시작 쪽 · 끝 쪽 · 시간)도 됩니다'} aria-label="차례 붙여 넣기" />
                  <button type="button" className="btn btn-sm btn-primary" onClick={readPaste} disabled={!paste.trim()}>
                    단원으로 넣기
                  </button>
                </div>
              )}
              {p.units.length === 0 ? (
                <div className="empty small">아직 단원이 없습니다. 교과서 차례를 붙여 넣는 것이 가장 빠릅니다.</div>
              ) : (
                <div className="cw-units">
                  <div className="cw-unit cw-unit-top" aria-hidden="true">
                    <span />
                    <span>단원</span>
                    <span>시작 쪽</span>
                    <span>끝 쪽</span>
                    <span>시간</span>
                    <span />
                  </div>
                  {p.units.map((u, i) => {
                    const next = p.units.slice(i + 1).find((x) => x.pageFrom > 0)
                    const guess = u.pageFrom && !u.pageTo && next && next.pageFrom > u.pageFrom ? String(next.pageFrom - 1) : ''
                    const codes = (u.standards.match(/^\s*\[/gm) ?? []).length
                    return (
                      <div key={u.id} className="cw-unit">
                        <b className="cp-no">{i + 1}</b>
                        <input type="text" value={u.name} onChange={(e) => setUnit(u.id, { name: e.target.value })} placeholder="예: Ⅰ. 다항식" aria-label={`${i + 1}번째 단원 이름`} />
                        <input type="number" min={0} max={2000} value={u.pageFrom || ''} onChange={(e) => setUnit(u.id, { pageFrom: int(e.target.value, 2000) })} aria-label={`${i + 1}번째 단원 시작 쪽`} />
                        <input type="number" min={0} max={2000} value={u.pageTo || ''} placeholder={guess} onChange={(e) => setUnit(u.id, { pageTo: int(e.target.value, 2000) })} aria-label={`${i + 1}번째 단원 끝 쪽`} />
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={u.hours || ''}
                          onChange={(e) => {
                            setAuto(false)
                            setUnit(u.id, { hours: int(e.target.value, 500) }, false)
                          }}
                          aria-label={`${i + 1}번째 단원 시간`}
                        />
                        <span className="cw-unit-acts">
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPicker(u.id)} title={u.standards || '이 단원의 성취기준을 고릅니다 (안 골라도 됩니다)'}>
                            성취기준{codes ? ` ${codes}` : ''}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            disabled={i === 0}
                            onClick={() => {
                              const l = [...p.units]
                              ;[l[i - 1], l[i]] = [l[i], l[i - 1]]
                              units(l)
                            }}
                            aria-label={`${i + 1}번째 단원 위로`}
                          >
                            ↑
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => units(p.units.filter((x) => x.id !== u.id))} aria-label={`${i + 1}번째 단원 빼기`}>
                            ×
                          </button>
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <h3>이렇게 만들까요?</h3>
              <dl className="cw-sum">
                <dt>과목</dt>
                <dd>
                  {p.subject} · {p.year}학년도 {p.term}학기 ({shortDay(p.start)}~{shortDay(p.end)})
                </dd>
                <dt>반</dt>
                <dd>{p.classes.map((c) => `${c.name}(${WEEKDAYS.filter((_d, i) => c.hours[i]).map((d) => d + (c.hours[WEEKDAYS.indexOf(d)] > 1 ? c.hours[WEEKDAYS.indexOf(d)] : '')).join('')})`).join(', ')}</dd>
                <dt>쉬는 날</dt>
                <dd>{p.noClass.length ? `${p.noClass.length}건` : '없음'}</dd>
                <dt>단원</dt>
                <dd>
                  {p.units.length}개 · {built.unitHours}시간
                  {p.units.some((u) => u.pageTo) ? ` · 교과서 ${Math.min(...p.units.filter((u) => u.pageTo).map((u) => u.pageFrom))}~${Math.max(...p.units.map((u) => u.pageTo))}쪽` : ' · 차시로 셈'}
                </dd>
              </dl>
              {built.warnings.filter((w) => !w.startsWith('반영 비율')).length > 0 && (
                <div className="note note-info small cp-warn">
                  <b>확인해 주세요</b>
                  <ul>
                    {built.warnings
                      .filter((w) => !w.startsWith('반영 비율'))
                      .map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                  </ul>
                </div>
              )}
              <p className="hint">만들고 나면 반마다 수업한 날을 세어 지금 몇 쪽인지 보여 줍니다. 실제와 다르면 반 카드에서 쪽을 고치세요. 그 자리부터 이어서 셉니다.</p>
            </>
          )}
        </div>

        <footer className="cw-foot">
          <button type="button" className="btn" onClick={() => go(step - 1)} disabled={step === 0}>
            이전
          </button>
          <span className="small muted cw-why">{why}</span>
          {!fresh && step < WIZARD_STEPS.length - 1 && (
            <button type="button" className="btn" onClick={() => (why ? toast(`${why}.`, 'err') : go(WIZARD_STEPS.length - 1))}>
              확인으로
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={forward} aria-disabled={!!why}>
            {step < WIZARD_STEPS.length - 1 ? '다음' : fresh ? '진도표 만들기' : '고친 대로 저장'}
          </button>
        </footer>
      </div>
      {picker && (
        <StandardPicker
          title={`성취기준 찾기 — ${p.units.find((u) => u.id === picker)?.name || '단원'}`}
          onClose={() => setPicker(null)}
          onPick={(_lines, picked) => {
            const u = p.units.find((x) => x.id === picker)
            if (u) setUnit(u.id, { standards: appendStandards(u.standards, picked) })
          }}
        />
      )}
    </div>,
    document.body
  )
}
