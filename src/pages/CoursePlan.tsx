/**
 * 교과진도표 (3.8.0~, 3.9.12 에 새로 짬) — 단계별 창에서 과목 · 반 · 쉬는 날 · 단원을 고르면
 * 반마다 수업한 날을 세어 지금 교과서 몇 쪽인지 보여 주고, 고치면 거기서 이어 센다.
 * 학교에 내는 교과진도평가계획(.hwpx)도 같은 자료로 만든다. AI 를 쓰지 않는다. 학생 정보가 들어가지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { periodText, shortDay } from '../../shared/courseCalendar'
import type { CourseClass, CourseEval, CoursePlan as Plan } from '../../shared/coursePlan'
import { REGULATION_MARK, buildPlan, newId, planMarkdown, planTitle, planTsv, slotText } from '../../shared/coursePlan'
import { applyDated, placeAt, placeShort, reachedBy, segmentsOf, subjectsOfTimetable, walkClass } from '../../shared/courseProgress'
import { CURRICULUM_CREDIT } from '../../shared/curriculum'
import { ymd } from '../../shared/neis'
import type { PageId } from '../App'
import { ClassCard, ClassDays } from '../components/CourseClasses'
import CourseWizard from '../components/CourseWizard'
import { useConfirm } from '../lib/confirm'
import type { CourseBook } from '../lib/course'
import { holidaysFor, loadCourses, newCourse, saveCourses } from '../lib/course'
import { useTimetable } from '../lib/timetable'
import { useToast } from '../lib/toast'

type Tab = '반별' | '주별' | '문서'

export default function CoursePlan({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const toast = useToast()
  const T = useTimetable()
  const [book, setBook] = useState<CourseBook | null>(null)
  const [wizard, setWizard] = useState<{ start: Plan; fresh: boolean; step: number } | null>(null)

  // 고칠 때마다 0.4초 뒤 저장. 화면을 떠날 때 남은 것은 바로
  const timer = useRef<number | undefined>(undefined)
  const waiting = useRef<CourseBook | null>(null)
  const flush = useCallback((): void => {
    window.clearTimeout(timer.current)
    if (waiting.current) void saveCourses(waiting.current).catch(() => undefined)
    waiting.current = null
  }, [])
  const change = useCallback(
    (f: (b: CourseBook) => CourseBook): void =>
      setBook((b) => {
        if (!b) return b
        const next = f(b)
        if (next === b) return b
        waiting.current = next
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(flush, 400)
        return next
      }),
    [flush]
  )
  useEffect(() => {
    void loadCourses().then(setBook)
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [flush])

  // 켜 둔 채 자정을 넘기면 오늘을 다시
  const [today, setToday] = useState(() => ymd(new Date()))
  useEffect(() => {
    const t = window.setInterval(() => setToday(ymd(new Date())), 60000)
    return () => window.clearInterval(t)
  }, [])

  // 시간표에서 그 날만 바꾼 수업(교체 · 보강)을 진도에도
  const ready = !!book && T.loaded
  useEffect(() => {
    if (!ready) return
    const d = new Date(`${today}T00:00:00`)
    d.setDate(d.getDate() - 55)
    const keep = ymd(d)
    change((b) => {
      const list = b.list.map((p) => applyDated(p, T.base, T.shown, T.alias, keep))
      return list.some((p, i) => p !== b.list[i]) ? { ...b, list } : b
    })
  }, [ready, T.base, T.shown, T.alias, today, change])

  const subjects = useMemo(() => subjectsOfTimetable(T.base), [T.base])
  const plan = book?.list.find((p) => p.id === book.cur) ?? book?.list[0]
  const setPlan = (f: (p: Plan) => Plan): void => change((b) => ({ ...b, list: b.list.map((p) => (p.id === plan?.id ? f(p) : p)) }))
  const create = (): void => setWizard({ start: newCourse(), fresh: true, step: 0 })

  if (!book) return <div className="empty">불러오는 중…</div>

  return (
    <>
      <div className="page-head">
        <h1>교과진도 계획</h1>
        <p>
          한 번 만들어 두면 <b>반마다 수업한 날을 세어 지금 교과서 몇 쪽인지</b> 보여 줍니다. 실제와 다르면 쪽만 고치세요. 거기서 이어서 셉니다.
        </p>
      </div>

      <div className="cc-top">
        {book.list.map((p) => (
          <button key={p.id} type="button" className={`cw-chip ${p.id === plan?.id ? 'on' : ''}`} aria-pressed={p.id === plan?.id} onClick={() => change((b) => ({ ...b, cur: p.id }))}>
            {p.subject.trim() || '(과목)'} <small>{`${String(p.year).slice(2)}-${p.term}학기`}</small>
          </button>
        ))}
        {book.list.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={create}>
            ＋ 진도표 만들기
          </button>
        )}
      </div>

      {!plan ? (
        <section className="card cc-empty">
          <h2>아직 진도표가 없습니다</h2>
          <p className="muted">과목 → 맡은 반 → 쉬는 날 → 단원 차례로 물어봅니다.{subjects.length ? ' 과목과 반은 내 시간표에서 바로 고를 수 있습니다.' : ''}</p>
          <button type="button" className="btn btn-primary" onClick={create}>
            진도표 만들기
          </button>
          {!subjects.length && T.loaded && (
            <button type="button" className="link small" onClick={() => onGo('시간표')}>
              시간표를 먼저 불러오면 반과 요일이 저절로 채워집니다
            </button>
          )}
        </section>
      ) : (
        <CourseView
          key={plan.id}
          plan={plan}
          today={today}
          setPlan={setPlan}
          onEdit={(step) => setWizard({ start: plan, fresh: false, step })}
          onRemove={() => change((b) => ({ cur: b.list.find((p) => p.id !== plan.id)?.id ?? '', list: b.list.filter((p) => p.id !== plan.id) }))}
          onGo={onGo}
        />
      )}

      {wizard && (
        <CourseWizard
          start={wizard.start}
          fresh={wizard.fresh}
          step={wizard.step}
          subjects={subjects}
          onClose={() => setWizard(null)}
          onDone={(p) => {
            change((b) => ({ cur: p.id, list: b.list.some((x) => x.id === p.id) ? b.list.map((x) => (x.id === p.id ? p : x)) : [...b.list, p] }))
            setWizard(null)
            toast(wizard.fresh ? '진도표를 만들었습니다.' : '진도표를 고쳤습니다.', 'ok')
          }}
        />
      )}
    </>
  )
}

interface ViewProps {
  plan: Plan
  today: string
  setPlan: (f: (p: Plan) => Plan) => void
  onEdit: (step: number) => void
  onRemove: () => void
  onGo: (p: PageId) => void
}

function CourseView({ plan, today, setPlan, onEdit, onRemove, onGo }: ViewProps): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const [tab, setTab] = useState<Tab>(plan.classes.length ? '반별' : '주별')
  const [busy, setBusy] = useState('')
  const [daysOf, setDaysOf] = useState('')
  const patch = (x: Partial<Plan>): void => setPlan((p) => ({ ...p, ...x }))
  const setClass = (c: CourseClass): void => setPlan((p) => ({ ...p, classes: p.classes.map((x) => (x.id === c.id ? c : x)) }))
  const setEval = (id: string, x: Partial<CourseEval>): void => patch({ evals: plan.evals.map((e) => (e.id === id ? { ...e, ...x } : e)) })

  const built = useMemo(() => {
    const hol = holidaysFor(plan.start, plan.end)
    return buildPlan(plan, hol.list, hol.known)
  }, [plan])
  const segs = useMemo(() => segmentsOf(plan.units), [plan.units])
  const walks = useMemo(() => (built.error ? [] : plan.classes.map((c) => ({ c, days: walkClass(plan, c) }))), [plan, built.error])
  /** 주마다 반별로 나간 곳 — 지난 주는 실제, 앞 주는 이대로 갈 때 */
  const reach = useMemo(() => built.rows.map((r) => walks.map((w) => placeShort(placeAt(segs, reachedBy(w.days, r.start, r.end)?.after ?? 0)))), [built.rows, walks, segs])
  const cur = plan.classes.find((c) => c.id === daysOf)

  const saveHwp = async (): Promise<void> => {
    if (built.error) {
      toast(built.error, 'err')
      return
    }
    setBusy('hwp')
    try {
      const r = await window.api.hwp.answerDoc({ name: planTitle(plan), markdown: planMarkdown(plan, built) })
      toast(r.message, r.ok ? 'ok' : r.message.includes('취소') ? undefined : 'err')
    } finally {
      setBusy('')
    }
  }

  const copyTsv = async (): Promise<void> => {
    if (built.error) return
    await window.api.clipboard.write(planTsv(
        built,
        plan.classes.map((c, k) => ({ name: c.name, cells: reach.map((r) => r[k]) }))
      ))
    toast('진도표를 복사했습니다. 엑셀이나 한글 표에 붙여 넣으세요.', 'ok')
  }

  const remove = async (): Promise<void> => {
    const yes = await ask({ title: `「${plan.subject || '진도표'}」를 지울까요?`, body: '단원 · 반별 진도 · 평가 계획이 모두 지워지고 되돌릴 수 없습니다.', okText: '지우기', danger: true })
    if (yes) onRemove()
  }

  return (
    <>
      <section className="card cc-plan">
        <div>
          <b>
            {plan.subject.trim() || '(과목)'} · {plan.year}학년도 {plan.term}학기
          </b>
          <span className="small muted">
            {periodText(plan.start, plan.end)} · {plan.classes.length ? `${plan.classes.length}개 반` : '반 없음'} · 주 {plan.weeklyHours}시간 · 단원 {plan.units.length}개
            {plan.book.trim() ? ` · ${plan.book.trim()}` : ''}
          </span>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-sm" onClick={() => onEdit(1)}>
          반 · 요일
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onEdit(2)}>
          쉬는 날
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onEdit(3)}>
          단원 · 쪽
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onEdit(0)}>
          처음부터 보기
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void remove()}>
          지우기
        </button>
      </section>

      <div className="tabs" role="tablist">
        {(
          [
            ['반별', '반별 진도'],
            ['주별', '주별 진도표'],
            ['문서', '평가 계획 · 한글 문서']
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {built.error && (
        <div className="note note-warn small">
          {built.error}{' '}
          <button type="button" className="link" onClick={() => onEdit(0)}>
            고치러 가기
          </button>
        </div>
      )}

      {tab === '반별' && !built.error && (
        <>
          {!plan.classes.length || !plan.units.length ? (
            <div className="card cc-empty">
              <p>{!plan.classes.length ? '맡은 반을 넣으면 반마다 어디까지 나갔는지 세어 드립니다.' : '단원과 쪽을 넣으면 반마다 어디까지 나갔는지 세어 드립니다.'}</p>
              <button type="button" className="btn btn-primary" onClick={() => onEdit(plan.classes.length ? 3 : 1)}>
                {plan.classes.length ? '단원 넣기' : '반 넣기'}
              </button>
            </div>
          ) : (
            <div className="cc-grid">
              {plan.classes.map((c) => (
                <ClassCard key={c.id} plan={plan} cls={c} today={today} onChange={setClass} onDays={() => setDaysOf(c.id)} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === '주별' && !built.error && (
        <section className="card cp-card">
          <div className="card-title">
            <span>주별 진도표</span>
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => patch({ group: plan.group === 2 ? 1 : 2 })}>
                {plan.group === 2 ? '1주씩 보기' : '2주씩 묶기'}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void copyTsv()}>
                표 복사 (엑셀용)
              </button>
            </div>
          </div>
          <Warnings list={built.warnings.filter((w) => !w.startsWith('반영 비율'))} />
          <div className="cp-table-wrap">
            <table className="cp-table cc-table">
              <thead>
                <tr>
                  <th>주</th>
                  <th>기간</th>
                  <th>시간</th>
                  <th>누계</th>
                  <th className="l">계획</th>
                  {plan.classes.map((c) => (
                    <th key={c.id}>{c.name}</th>
                  ))}
                  <th className="l">비고</th>
                </tr>
              </thead>
              <tbody>
                {built.rows.map((r, i) => (
                  <tr key={r.week} className={`${r.hours === 0 ? 'cp-zero' : ''} ${r.start <= today && today <= r.end ? 'cc-thisweek' : ''}`}>
                    <td>{r.week}</td>
                    <td>{periodText(r.start, r.end)}</td>
                    <td>{r.hours}</td>
                    <td>{r.cumulative}</td>
                    <td className="l">{(built.slots[i] ?? []).map(slotText).join(', ')}</td>
                    {plan.classes.map((c, k) => (
                      <td key={c.id} className={r.start > today ? 'cc-later' : ''}>
                        {reach[i]?.[k]}
                      </td>
                    ))}
                    <td className="l small">{r.notes.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted" style={{ marginBottom: 0 }}>
            반 칸은 그 주를 마칠 때 나간 곳입니다. 흐린 글자는 지금({shortDay(today)}) 자리에서 이대로 갈 때의 어림입니다. 계획 칸의 시간은 한 반 기준 「주당 시수 × 수업일 ÷ 5」로 셉니다.
          </p>
        </section>
      )}

      {tab === '문서' && (
        <>
          <div className="note note-warn small">
            한글 문서는 <b>초안</b>입니다. 반영 비율 · 기본점수 · 결시 처리는 학교 학업성적관리규정을 따르세요. 문서의 {REGULATION_MARK} 표시를 고친 뒤 지우고 제출하세요.
          </div>
          <section className="card cp-card">
            <div className="card-title">
              <span>교과진도평가계획</span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveHwp()} disabled={!!built.error || busy === 'hwp'}>
                {busy === 'hwp' ? '만드는 중…' : '한글 파일로 저장'}
              </button>
            </div>
            <Warnings list={built.warnings} />
            <div className="cw-two">
              <label className="field">
                <span className="cp-lbl">대상</span>
                <input type="text" value={plan.grade} onChange={(e) => patch({ grade: e.target.value })} placeholder={plan.classes.map((c) => c.name).join(', ') || '예: 1학년 1~6반'} />
              </label>
              <label className="field">
                <span className="cp-lbl">담당</span>
                <input type="text" value={plan.teacher} onChange={(e) => patch({ teacher: e.target.value })} placeholder="예: 교사01" />
              </label>
            </div>
          </section>
      {/* 4. 평가 */}
      <section className="card cp-card">
        <div className="card-title">
          <span>
            평가 계획{' '}
            <span className={`badge ${plan.evals.reduce((n, e) => n + e.ratio, 0) === 100 ? '' : 'badge-warn'}`}>반영 비율 합 {plan.evals.reduce((n, e) => n + e.ratio, 0)}%</span>
          </span>
          <button type="button" className="btn btn-sm" onClick={() => patch({ evals: [...plan.evals, { id: newId('e'), kind: '수행', name: '', ratio: 0, when: '', detail: '' }] })}>
            ＋ 평가
          </button>
        </div>
        <p className="hint" style={{ marginTop: 0 }}>
          처음 값(지필 30 · 30, 수행 40)은 흔한 예시입니다. 학교 학업성적관리규정대로 고쳐 주세요.
        </p>
        <div className="cp-evals">
          {plan.evals.map((e, i) => (
            <div key={e.id} className="cp-eval">
              <select value={e.kind} onChange={(x) => setEval(e.id, { kind: x.target.value === '수행' ? '수행' : '지필' })} aria-label={`${i + 1}번째 평가 구분`}>
                <option value="지필">지필</option>
                <option value="수행">수행</option>
              </select>
              <input type="text" value={e.name} onChange={(x) => setEval(e.id, { name: x.target.value })} placeholder="평가 이름" aria-label={`${i + 1}번째 평가 이름`} />
              <label className="cp-hours">
                <input type="number" min={0} max={100} value={e.ratio} onChange={(x) => setEval(e.id, { ratio: Math.max(0, Math.min(100, Math.floor(Number(x.target.value) || 0))) })} aria-label={`${i + 1}번째 반영 비율`} />
                <span>%</span>
              </label>
              <input type="text" value={e.when} onChange={(x) => setEval(e.id, { when: x.target.value })} placeholder="시기 (예: 4월 4주)" aria-label={`${i + 1}번째 시기`} />
              <input type="text" className="cp-detail" value={e.detail} onChange={(x) => setEval(e.id, { detail: x.target.value })} placeholder="영역 · 방법 · 내용" aria-label={`${i + 1}번째 내용`} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch({ evals: plan.evals.filter((x) => x.id !== e.id) })} aria-label={`${i + 1}번째 평가 빼기`}>
                빼기
              </button>
            </div>
          ))}
        </div>
        <label className="field" style={{ marginTop: 12 }}>
          <span className="cp-lbl">그 밖의 사항 (한 줄에 하나)</span>
          <textarea value={plan.extra} onChange={(e) => patch({ extra: e.target.value })} placeholder="예: 결시생은 학업성적관리규정 제00조에 따라 인정점을 준다" style={{ minHeight: 70 }} />
        </label>
      </section>

          <p className="small muted">
            {CURRICULUM_CREDIT}{' '}
            <button type="button" className="link" onClick={() => onGo('성취기준')}>
              성취기준 찾기 화면
            </button>
          </p>
        </>
      )}

      {cur && !built.error && <ClassDays plan={plan} cls={cur} today={today} onChange={setClass} onClose={() => setDaysOf('')} />}
    </>
  )
}

function Warnings({ list }: { list: string[] }): JSX.Element | null {
  if (!list.length) return null
  return (
    <div className="note note-info small cp-warn">
      <b>확인해 주세요</b>
      <ul>
        {list.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  )
}
