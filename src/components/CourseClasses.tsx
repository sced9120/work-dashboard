/** 반별 진도 카드와 [날짜별로 고치기] 창 (3.9.12~) — 셈은 shared/courseProgress.ts */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { shortDay } from '../../shared/courseCalendar'
import type { CourseClass, CoursePlan, ProgressMark } from '../../shared/coursePlan'
import type { Segment } from '../../shared/courseProgress'
import { clearMark, pageMark, placeAt, placeText, segmentsOf, setHeld, setMark, spanText, statusOf, stepMark, walkClass } from '../../shared/courseProgress'

const WD = ['일', '월', '화', '수', '목', '금', '토']
const dayText = (d: string): string => `${shortDay(d)}(${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]})`
const round = (n: number): number => Math.round(Math.abs(n))

/** − 45쪽 ＋ · 쪽은 바로 적어도 된다 */
function PosStep({ segs, pos, date, onMark, label }: { segs: Segment[]; pos: number; date: string; onMark: (m: ProgressMark) => void; label: string }): JSX.Element {
  const here = placeAt(segs, pos)
  const page = here ? here.page : segs[0]?.unit.pageFrom ? segs[0].unit.pageFrom - 1 : 0
  const byPage = here ? here.page > 0 : segs[0]?.unit.pageFrom > 0
  const [text, setText] = useState(String(page))
  useEffect(() => setText(String(page)), [page, date])
  const commit = (): void => {
    const n = Math.floor(Number(text))
    if (!text.trim() || !Number.isFinite(n) || n < 0 || n > 2000) setText(String(page))
    else if (n !== page) {
      onMark(pageMark(segs, n, date))
      // 교과서에 없는 쪽이면 가장 가까운 자리로 맞춰지므로 칸도 다시 맞춘다
      setText(String(placeAt(segs, pageMark(segs, n, date).pos)?.page ?? page))
    }
  }
  return (
    <span className="cc-step">
      <button type="button" onClick={() => onMark(stepMark(segs, pos, -1, date))} disabled={pos <= 0} aria-label={`${label} 뒤로`}>
        −
      </button>
      {byPage ? (
        <label>
          <input
            type="text"
            inputMode="numeric"
            value={text}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                onMark(stepMark(segs, pos, e.key === 'ArrowUp' ? 1 : -1, date))
              }
            }}
            aria-label={`${label} 쪽`}
          />
          쪽
        </label>
      ) : (
        <b>{here ? `${Math.ceil(here.lesson)}차시` : '시작 전'}</b>
      )}
      <button type="button" onClick={() => onMark(stepMark(segs, pos, 1, date))} disabled={pos >= (segs.length ? segs[segs.length - 1].start + segs[segs.length - 1].hours : 0)} aria-label={`${label} 앞으로`}>
        ＋
      </button>
    </span>
  )
}

export function ClassCard({ plan, cls, today, onChange, onDays }: { plan: CoursePlan; cls: CourseClass; today: string; onChange: (c: CourseClass) => void; onDays: () => void }): JSX.Element {
  const segs = segmentsOf(plan.units)
  const s = statusOf(plan, walkClass(plan, cls), today, cls.done)
  const late = round(s.behind)
  const lack = round(s.short)
  const ended = !s.today && !s.next
  return (
    <article className="card cc">
      <header>
        <b className="cc-name">{cls.name}</b>
        {s.last && <span className={`badge ${late && s.behind > 0 ? 'badge-warn' : ''}`}>{!late ? '계획대로' : s.behind > 0 ? `계획보다 ${late}시간 늦음` : `계획보다 ${late}시간 빠름`}</span>}
      </header>
      {s.last ? (
        <div className="cc-now">
          <span className="small muted">{dayText(s.last.date)} 수업까지</span>
          <PosStep segs={segs} pos={s.pos} date={s.last.date} onMark={(m) => onChange(setMark(cls, m))} label={`${cls.name} 진도`} />
          <span className="cc-unit">{s.place?.unit.name ?? '아직 시작 전'}</span>
        </div>
      ) : (
        <div className="cc-now">
          <span className="small muted">아직 첫 수업 전입니다</span>
        </div>
      )}
      <div className="cc-bar" role="img" aria-label={`${Math.round(s.ratio * 100)}% 나감`}>
        <i style={{ width: `${s.ratio * 100}%` }} />
      </div>
      {s.today && (
        <p className="cc-line cc-today">
          <b>오늘</b>
          <span>{spanText(segs, s.today.before, s.today.before + s.today.hours)}</span>
          <button type="button" className="btn btn-sm btn-primary" title="오늘 수업을 마친 것으로 셉니다. 덜 나갔으면 위의 쪽을 고치세요" onClick={() => onChange({ ...cls, done: today })}>
            수업 마침
          </button>
          <button type="button" className="btn btn-sm" title="오늘 수업을 세지 않고 다음 시간으로 미룹니다" onClick={() => onChange(setHeld(cls, today, 0))}>
            못 함
          </button>
        </p>
      )}
      {!s.today && (cls.held[today] === 0 || cls.done === today) && (
        <p className="cc-line">
          <b>오늘</b>
          <span className="muted">{cls.held[today] === 0 ? '수업을 못 해 다음 시간으로 미뤘습니다' : '수업을 마쳤습니다'}</span>
          <button type="button" className="link small" onClick={() => onChange({ ...(cls.held[today] === 0 ? setHeld(cls, today, null) : cls), done: '' })}>
            되돌리기
          </button>
        </p>
      )}
      {s.next && (
        <p className="cc-line">
          <b>다음</b>
          <span>
            <span className="muted">{dayText(s.next.date)}</span> {spanText(segs, s.next.before, s.next.before + s.next.hours)}
          </span>
        </p>
      )}
      <footer>
        <span className="small muted">
          {ended ? '이번 학기 수업이 끝났습니다' : !lack ? '이대로면 학기 끝에 딱 맞습니다' : s.short > 0 ? `이대로면 ${lack}시간 모자라 ${placeText(s.endPlace)}까지 나갑니다` : `이대로면 ${lack}시간 남습니다`}
        </span>
        <button type="button" className="link small" onClick={onDays}>
          날짜별로 고치기
        </button>
      </footer>
    </article>
  )
}

/** 수업일마다 시간 · 끝난 쪽을 고치는 창 */
export function ClassDays({ plan, cls, today, onChange, onClose }: { plan: CoursePlan; cls: CourseClass; today: string; onChange: (c: CourseClass) => void; onClose: () => void }): JSX.Element {
  const segs = segmentsOf(plan.units)
  const days = walkClass(plan, cls)
  const nowRef = useRef<HTMLLIElement>(null)
  const [extra, setExtra] = useState(today >= plan.start && today <= plan.end ? today : plan.start)
  // 지난 수업 전부와 앞으로 열흘 치 — 나머지는 [더 보기]
  const [more, setMore] = useState(false)
  const ahead = days.filter((d) => d.date > today)
  const shown = more ? days : days.filter((d) => d.date <= today).concat(ahead.slice(0, 10))
  const mark = shown.find((d) => d.date >= today)?.date ?? shown[shown.length - 1]?.date
  const box = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    box.current?.focus()
    nowRef.current?.scrollIntoView({ block: 'center' })
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return createPortal(
    <div className="cw-back" onClick={onClose}>
      <div className="cw cd" role="dialog" aria-modal="true" aria-labelledby="cd-title" ref={box} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <header className="cw-head">
          <b id="cd-title">{cls.name} 수업일</b>
          <span className="small muted">고친 날부터 뒤의 진도를 다시 셉니다</span>
          <span className="spacer" />
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            닫기
          </button>
        </header>
        <div className="cw-body">
          <ul className="cd-list">
            {shown.map((d) => (
              <li key={d.date} ref={d.date === mark ? nowRef : undefined} className={`${d.date === today ? 'today' : d.date > today ? 'later' : ''} ${d.hours ? '' : 'none'}`}>
                <b>{dayText(d.date)}</b>
                <span className="cc-step cd-h">
                  <button type="button" disabled={d.hours <= 0} onClick={() => onChange(setHeld(cls, d.date, d.hours - 1))} aria-label={`${dayText(d.date)} 한 시간 빼기`}>
                    −
                  </button>
                  <b>{d.hours ? `${d.hours}시간` : '못 함'}</b>
                  <button type="button" disabled={d.hours >= 9} onClick={() => onChange(setHeld(cls, d.date, d.hours + 1))} aria-label={`${dayText(d.date)} 한 시간 더하기`}>
                    ＋
                  </button>
                </span>
                <span className="cd-span">{d.hours || d.mark ? spanText(segs, d.before, d.after) || '더 나가지 않음' : ''}</span>
                <span className="cd-to">
                  <PosStep segs={segs} pos={d.after} date={d.date} onMark={(m) => onChange(setMark(cls, m))} label={`${dayText(d.date)} 끝낸 곳`} />
                  {(d.mark || d.changed === '고침') && (
                    <button type="button" className="link small" onClick={() => onChange(setHeld(clearMark(cls, d.date), d.date, null))}>
                      되돌리기
                    </button>
                  )}
                  {d.changed === '시간표' && <span className="small muted">시간표에서 바뀜</span>}
                </span>
              </li>
            ))}
          </ul>
          {!more && ahead.length > 10 && (
            <button type="button" className="btn btn-sm" onClick={() => setMore(true)}>
              학기 끝까지 보기 ({ahead.length - 10}일 더)
            </button>
          )}
        </div>
        <footer className="cw-foot cp-card">
          <label className="cd-extra">
            <span className="small">보강한 날 넣기</span>
            <input type="date" min={plan.start} max={plan.end} value={extra} onChange={(e) => setExtra(e.target.value)} />
          </label>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!extra || extra < plan.start || extra > plan.end}
            onClick={() => onChange(setHeld(cls, extra, (days.find((d) => d.date === extra)?.hours ?? 0) + 1))}
          >
            한 시간 더하기
          </button>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={onClose}>
            닫기
          </button>
        </footer>
      </div>
    </div>,
    document.body
  )
}
