import { useEffect, useMemo, useRef, useState } from 'react'
import { againText, cycleText, dueOf, monthsText, repeatName, schoolMonths, type Repeat } from '../../shared/repeat'
import { schoolYearLabel } from '../../shared/types'
import { breakRepeat, dropFromRepeat, joinOnes, planSummary, planTasks, planYear, setMonth, toggleMonth, type PlanOne, type PlanRepeat, type YearNotice, type YearPlan } from '../../shared/yearplan'
import type { PageId } from '../App'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'
import { todayStr } from '../lib/util'
import { addFolder, addList, clearYear, readWaiting, saveYear, setYearKeep, setYearPlan, stopYear, useYearJob } from '../lib/yearJob'
import { shortDate } from './StepChecklist'
import YearPicker from './YearPicker'

const MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2]
const WHEN: { v: Repeat['when']; label: string }[] = [
  { v: '초', label: '월초' },
  { v: '중', label: '월중' },
  { v: '말', label: '월말' }
]
const whenText = (n: YearNotice): string => n.ymd || (n.month ? `${n.month}월` : '날짜 모름')

function MonthSelect({ value, label, none, onChange }: { value: number; label: string; none?: string; onChange: (m: number) => void }): JSX.Element {
  return (
    <select className="yi-month" value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))}>
      {none && <option value={0}>{none}</option>}
      {MONTHS.map((m) => (
        <option key={m} value={m}>
          {m}월
        </option>
      ))}
    </select>
  )
}

/** 되풀이 업무 하나 — 이름 · 시기 · 대상 달 · 차례를 고치거나 푼다 */
function RepeatRow({ item, year, onChange, onBreak, onDrop }: { item: PlanRepeat; year: number; onChange: (p: PlanRepeat) => void; onBreak: () => void; onDrop: (noticeId: string) => void }): JSX.Element {
  const r = item.repeat
  const edit = (patch: Partial<Repeat>): void => onChange({ ...item, repeat: { ...r, ...patch } })
  const dues = schoolMonths(r.months).map((m) => ({ m, ...dueOf(r, year, m) }))
  const left = dues.filter((d) => d.ymd >= todayStr())
  return (
    <section className={`yi-repeat ${item.on ? '' : 'off'}`} aria-label={r.title}>
      <div className="row yi-head">
        <input type="checkbox" checked={item.on} aria-label={`${r.title} 넣기`} onChange={(e) => onChange({ ...item, on: e.target.checked })} />
        <b className="yi-name">{repeatName(r)}</b>
        <button className="btn btn-sm" title="낱낱의 업무로 되돌립니다" onClick={onBreak}>
          묶음 풀기
        </button>
      </div>
      <div className="yi-grid">
        <label>
          <span>업무 이름</span>
          <input type="text" value={r.title} onChange={(e) => edit({ title: e.target.value })} />
        </label>
        <div role="group" aria-label="시기">
          <span>시기</span>
          <div className="row yi-when">
            {WHEN.map((w) => (
              <button key={w.v} className={`btn btn-sm ${r.when === w.v ? 'btn-primary' : ''}`} aria-pressed={r.when === w.v} onClick={() => edit({ when: w.v, day: w.v === '말' ? 0 : w.v === '초' ? 5 : 15 })}>
                {w.label}
              </button>
            ))}
            <label className="yi-day">
              <input
                type="number"
                min={1}
                max={31}
                value={r.day || ''}
                placeholder="말일"
                aria-label="며칠까지 (비우면 그 달 마지막 날)"
                onChange={(e) => {
                  const day = Math.min(31, Math.max(0, Math.round(Number(e.target.value)) || 0))
                  edit({ day, when: !day || day > 20 ? '말' : day > 10 ? '중' : '초' })
                }}
              />
              일까지
            </label>
          </div>
        </div>
      </div>
      {!item.sure && <p className="small draft-check">공문 날짜를 몰라 월말로 두었습니다. 시기를 확인하세요.</p>}
      <div className="yi-months" role="group" aria-label="하는 달">
        {MONTHS.map((m) => (
          <button key={m} className={`yi-chip ${r.months.includes(m) ? 'on' : ''}`} aria-pressed={r.months.includes(m)} onClick={() => onChange(toggleMonth(item, m))}>
            {m}월
          </button>
        ))}
      </div>
      <p className="small muted yi-dues">
        {schoolYearLabel(year)} 기한:{' '}
        {left.length ? left.map((d) => `${shortDate(d.ymd)}${d.ymd === d.plain ? '' : ' (쉬는 날이라 앞당김)'}`).join(' · ') : '남은 달이 없습니다. 위에서 학년도를 확인하세요.'}
        {left.length > 0 && left.length < dues.length && ` — 이미 지난 ${dues.length - left.length}달은 알림을 만들지 않습니다`}
      </p>
      <details>
        <summary>한 번 할 때의 차례 {r.steps.length}단계 · 근거 공문 {item.notices.length}건</summary>
        <label className="yi-steps">
          <span className="small muted">한 줄이 한 단계입니다. 제목을 보고 넣은 기본 틀이니 우리 학교에 맞게 고치세요.</span>
          <textarea rows={Math.max(3, r.steps.length + 1)} value={r.steps.join('\n')} onChange={(e) => edit({ steps: e.target.value.split('\n') })} />
        </label>
        <ul className="yi-sources">
          {item.notices.map((n) => (
            <li key={n.id}>
              <span className="muted">{whenText(n)}</span> {n.title}
              {item.notices.length > 1 && (
                <button className="link small" onClick={() => onDrop(n.id)}>
                  빼기
                </button>
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

/** 전임자의 공문 폴더 · 공문 목록 엑셀 → 확인 → 한 해 흐름 (3.9.15~). AI 를 쓰지 않는다 */
export default function YearImport({ onGo }: { onGo: (p: PageId) => void }): JSX.Element {
  const job = useYearJob()
  const toast = useToast()
  const ask = useConfirm()
  const [year, setYear] = useState(() => planYear(todayStr()))
  /** 되풀이로 묶으려고 고른 업무 */
  const [picked, setPicked] = useState<string[]>([])
  const busy = useRef(false)
  const top = useRef<HTMLDivElement>(null)
  const plan = job.plan
  const change = (p: YearPlan): void => {
    setYearPlan(p)
    setPicked((prev) => prev.filter((id) => p.ones.some((o) => o.id === id)))
  }
  const count = useMemo(() => (plan ? planTasks(plan, year).length : 0), [plan, year])
  const failed = [...job.rows.filter((r) => r.state === '실패').map((r) => ({ name: r.name, why: r.why })), ...job.skipped]
  const waiting = job.rows.filter((r) => r.state === '대기').length

  useEffect(() => {
    if (job.phase === '확인') top.current?.scrollIntoView?.({ block: 'start' })
  }, [job.phase])

  const run = async (fn: () => Promise<string>): Promise<void> => {
    if (busy.current) return
    busy.current = true
    try {
      const said = await fn()
      if (said) toast(said, 'err')
    } catch (e) {
      toast(`읽지 못했습니다. ${e instanceof Error ? e.message : ''}`, 'err')
    } finally {
      busy.current = false
    }
  }

  const save = async (): Promise<void> => {
    if (busy.current || !plan) return
    if (plan.unknown.length) {
      const go = await ask({ title: `날짜를 모르는 공문 ${plan.unknown.length}건은 넣지 않습니다`, body: '달을 정해 주지 않은 공문은 빠집니다. 나중에 같은 폴더를 다시 넣으면 이 공문만 다시 물어봅니다.', okText: '빼고 넣기' })
      if (!go) return
    }
    busy.current = true
    try {
      const r = await saveYear(year)
      for (const why of r.lost.slice(0, 3)) toast(why, 'err')
      const put = r.ids.length ? `업무 ${r.ids.length}개를 ${schoolYearLabel(year)} 한 해 흐름에 넣었` : '고른 업무는 이미 들어가 있'
      if (r.missed) toast(`${put}지만 원본 ${r.missed}개를 보관하지 못했습니다. 업무에서 [원본 파일 넣기]로 다시 넣을 수 있습니다.`, 'err')
      else toast(`${put}습니다.${r.docs ? ` 원문 ${r.docs}건도 보관했습니다.` : ''}`, 'ok')
      onGo('한해흐름')
    } catch (e) {
      toast(`넣지 못했습니다. ${e instanceof Error ? e.message : ''}`, 'err')
    } finally {
      busy.current = false
    }
  }

  const reading = job.phase === '읽는 중'
  const saving = job.phase === '넣는 중'

  const picker = (
    <div className="card">
      <div className="card-title">
        <span>1. 전임자에게 받은 공문 넣기</span>
      </div>
      <p className="hint" style={{ marginTop: 0 }}>
        공문 폴더를 통째로 고르거나, 업무관리시스템에서 내려받은 공문 목록 엑셀을 넣으세요. 둘 다 넣어도 됩니다. 이 PC 안에서만 정리하고 AI 로 보내지 않습니다.
      </p>
      <div className="row yi-picks">
        <button className="btn btn-primary" disabled={reading || saving} onClick={() => void run(addFolder)}>
          공문 폴더 통째로 고르기
        </button>
        <button className="btn" disabled={reading || saving} onClick={() => void run(addList)}>
          공문 목록 엑셀 고르기
        </button>
        {job.phase === '확인' && (
          <button
            className="btn btn-ghost"
            onClick={() => {
              clearYear()
              setPicked([])
            }}
          >
            처음부터 다시
          </button>
        )}
      </div>
      <label className="row learn-check">
        <input type="checkbox" checked={job.keep} disabled={reading || saving} onChange={(e) => setYearKeep(e.target.checked)} />
        <span className="small">
          폴더의 원문도 함께 보관하기 <span className="muted">— 업무의 자료로 붙고 [통합 검색]에서 찾을 수 있습니다. 읽는 시간이 더 걸립니다</span>
        </span>
      </label>
      {(reading || saving) && (
        <div className="yi-progress" role="status">
          <div className="row">
            <span className="small">
              {saving ? '넣는 중' : '공문을 읽는 중'} <b>{job.done}</b> / {job.total}
            </span>
            <span className="spacer" />
            {reading && (
              <button className="btn btn-sm btn-danger" disabled={job.stopping} onClick={stopYear}>
                {job.stopping ? '멈추는 중…' : '멈추기'}
              </button>
            )}
          </div>
          <div className="progress">
            <div style={{ width: `${job.total ? (job.done / job.total) * 100 : 0}%` }} />
          </div>
          <div className="small muted yi-now">{job.now}</div>
        </div>
      )}
      {!reading && !saving && (job.folder || job.list) && (
        <ul className="small yi-facts">
          {job.folder && (
            <li>
              폴더 <b>{job.folder}</b> — 파일 {job.rows.length}개
              {waiting > 0 && (
                <>
                  {' '}
                  가운데 {waiting}개는 멈춰서 읽지 않았습니다.{' '}
                  <button className="link" onClick={() => void run(async () => (await readWaiting(), ''))}>
                    이어서 읽기
                  </button>
                </>
              )}
            </li>
          )}
          {job.list && (
            <li>
              목록 <b>{job.list.name}</b> — {job.list.rows}건. 제목은 「{job.list.used.title}」, 날짜는 {job.list.used.date ? `「${job.list.used.date}」` : '찾지 못함'}, 문서번호는 {job.list.used.number ? `「${job.list.used.number}」` : '없음'} 칸을 썼습니다.
            </li>
          )}
          {job.more && <li>파일이 5,000개를 넘어 앞의 것만 읽었습니다. 폴더를 나눠 넣어 주세요.</li>}
          {job.old.length > 0 && <li>이미 넣은 공문 {job.old.length}건은 건너뛰었습니다.</li>}
        </ul>
      )}
      {!reading && failed.length > 0 && (
        <details className="note note-warn yi-failed">
          <summary>읽지 못한 파일 {failed.length}개 — 이름만으로 정리했거나 빠졌습니다</summary>
          <ul className="small">
            {failed.slice(0, 200).map((f, i) => (
              <li key={i}>
                {f.name} <span className="muted">— {f.why}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!reading && job.loose.length > 0 && (
        <details className="note note-info yi-failed">
          <summary>어느 공문의 붙임인지 알 수 없어 업무로 만들지 않은 파일 {job.loose.length}개</summary>
          <ul className="small">
            {job.loose.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )

  if (!plan || reading || saving) return picker
  if (!plan.repeats.length && !plan.ones.length && !plan.unknown.length) {
    return (
      <>
        {picker}
        <div className="empty">{job.old.length ? '모두 이미 넣은 공문입니다. 새로 넣을 것이 없습니다.' : '업무로 만들 공문을 찾지 못했습니다.'}</div>
      </>
    )
  }

  const saveButton = (
    <button className="btn btn-primary" disabled={!count} onClick={() => void save()}>
      업무 {count}개를 {schoolYearLabel(year)} 한 해 흐름에 넣기
    </button>
  )
  const oneRow = (o: PlanOne): JSX.Element => (
    <li key={o.id} className={`yi-one ${o.on ? '' : 'off'}`}>
      <input type="checkbox" checked={o.on} aria-label={`${o.title} 넣기`} onChange={(e) => change({ ...plan, ones: plan.ones.map((x) => (x.id === o.id ? { ...x, on: e.target.checked } : x)) })} />
      <span className="yi-date muted small">{o.notices[0].ymd ? `${Number(o.notices[0].ymd.slice(5, 7))}/${Number(o.notices[0].ymd.slice(8))}` : ''}</span>
      <input type="text" value={o.title} aria-label="업무 이름" onChange={(e) => change({ ...plan, ones: plan.ones.map((x) => (x.id === o.id ? { ...x, title: e.target.value } : x)) })} />
      <MonthSelect value={o.month} label={`${o.title} 하는 달`} onChange={(m) => change(setMonth(plan, o.id, m))} />
      <label className="yi-pick small" title="골라서 되풀이 업무 하나로 묶습니다">
        <input type="checkbox" checked={picked.includes(o.id)} aria-label={`${o.title} 묶으려고 고르기`} onChange={(e) => setPicked(e.target.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id))} />
        묶기
      </label>
    </li>
  )

  return (
    <div className="year-import">
      {picker}
      <div className="card" ref={top}>
        <div className="card-title">
          <span>2. 확인하고 한 해 흐름에 넣기</span>
        </div>
        <p style={{ marginTop: 0 }}>
          공문 {job.found}건에서 <b>{planSummary(plan)}</b>을 찾았습니다.
        </p>
        <YearPicker value={year} onChange={setYear} label="어느 학년도 흐름으로 만들까요?" hint="되풀이 업무의 기한을 이 학년도 날짜로 만듭니다." extra={[planYear(todayStr())]} />
        {saveButton}
      </div>

      {plan.unknown.length > 0 && (
        <div className="card yi-unknown">
          <div className="card-title">
            <span>날짜를 모르는 공문</span>
            <span className="badge badge-warn">{plan.unknown.length}건</span>
          </div>
          <p className="hint" style={{ marginTop: 0 }}>시행일도, 폴더 이름의 달도 찾지 못했습니다. 몇 월 일인지 골라 주세요. 고르지 않으면 넣지 않습니다.</p>
          <ul className="yi-list">
            {plan.unknown.map((o) => {
              const h = o.notices[0].hint
              return (
                <li key={o.id} className="yi-one">
                  <span className="yi-title">{o.title}</span>
                  {h && (
                    <button className="btn btn-sm" title={h.why} onClick={() => change(setMonth(plan, o.id, h.month))}>
                      {h.month}월로 ({h.why})
                    </button>
                  )}
                  <MonthSelect value={0} none="달 고르기" label={`${o.title} 하는 달`} onChange={(m) => m && change(setMonth(plan, o.id, m))} />
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {plan.repeats.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>되풀이 업무</span>
            <span className="badge badge-accent">{plan.repeats.length}개</span>
          </div>
          <p className="hint" style={{ marginTop: 0 }}>석 달 이상 나온 같은 일을 하나로 묶었습니다. 달마다 기한을 알리고, 한 달 것을 마쳐도 다음 달 것은 남습니다.</p>
          {plan.repeats.map((r) => (
            <RepeatRow
              key={r.id}
              item={r}
              year={year}
              onChange={(next) => change({ ...plan, repeats: plan.repeats.map((x) => (x.id === r.id ? next : x)) })}
              onBreak={() => change(breakRepeat(plan, r.id))}
              onDrop={(id) => change(dropFromRepeat(plan, r.id, id))}
            />
          ))}
        </div>
      )}

      {plan.ones.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>달마다의 업무</span>
            <span className="badge badge-accent">{plan.ones.filter((o) => o.on).length}개</span>
          </div>
          <div className="row yi-tools">
            <button className="btn btn-sm" onClick={() => change({ ...plan, ones: plan.ones.map((o) => ({ ...o, on: true })) })}>
              모두 넣기
            </button>
            <button className="btn btn-sm" onClick={() => change({ ...plan, ones: plan.ones.map((o) => ({ ...o, on: false })) })}>
              모두 빼기
            </button>
            <span className="spacer" />
            <button
              className="btn btn-sm"
              disabled={picked.length < 2}
              title="오른쪽 [묶기] 를 켠 업무를 되풀이 업무 하나로 만듭니다"
              onClick={() => {
                change(joinOnes(plan, picked))
                setPicked([])
              }}
            >
              고른 {picked.length}개를 되풀이로 묶기
            </button>
          </div>
          {MONTHS.map((m) => ({ m, list: plan.ones.filter((o) => o.month === m), again: plan.repeats.filter((r) => r.on && r.repeat.months.includes(m)) }))
            .filter((x) => x.list.length)
            .map(({ m, list, again }) => (
              <div key={m} className="yi-block">
                <h3>
                  {m}월 <span className="muted small">{list.length}개</span>
                  {again.map((r) => (
                    <span key={r.id} className="badge" title={`${monthsText(r.repeat.months)} · ${againText(r.repeat)}`}>
                      {cycleText(r.repeat)} {r.repeat.title}
                    </span>
                  ))}
                </h3>
                <ul className="yi-list">{list.map(oneRow)}</ul>
              </div>
            ))}
        </div>
      )}

      <div className="row draft-foot">
        <span className="small muted">지금 있는 업무와 자료는 바꾸거나 지우지 않고 새로 더합니다.</span>
        <span className="spacer" />
        {saveButton}
      </div>
    </div>
  )
}
