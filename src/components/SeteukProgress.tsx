import { useMemo, useState } from 'react'
import { groupOf, groupsOf, studentLabel } from '../../shared/seteuk'
import type { SeteukActivity, SeteukRows, SeteukStudent } from '../../shared/seteuk'

/**
 * 세특 작성실 — [진행 현황]. 학생 × 활동 표로 관찰 기록 · 초안 · 최종본이 어디까지 됐는지 한눈에 본다.
 * 칸을 누르면 그 활동의 그 학생으로 간다. 빠진 칸이 있는 학생만 모아 볼 수 있다.
 */
type Stage = 'final' | 'draft' | 'note' | 'none'
const STAGE_TEXT: Record<Stage, string> = { final: '최종본', draft: '초안', note: '관찰만', none: '빈 칸' }
const STAGE_MARK: Record<Stage, string> = { final: '●', draft: '◐', note: '○', none: '–' }

export const stageOf = (r: { note: string; ai: string; final: string } | undefined): Stage => {
  if (r?.final.trim()) return 'final'
  if (r?.ai.trim()) return 'draft'
  if (r?.note.trim()) return 'note'
  return 'none'
}

interface Props {
  students: SeteukStudent[]
  acts: SeteukActivity[]
  rows: Record<string, SeteukRows>
  onOpen: (actId: string, studentId: string) => void
}

export default function SeteukProgress({ students, acts, rows, onOpen }: Props): JSX.Element {
  const [cls, setCls] = useState('')
  const [onlyGaps, setOnlyGaps] = useState(false)
  const classes = useMemo(() => groupsOf(students).map((g) => g.name), [students])
  const shown = useMemo(() => (cls ? students.filter((s) => groupOf(s) === cls) : students), [students, cls])

  const grid = useMemo(
    () => shown.map((s) => ({ s, stages: acts.map((a) => stageOf(rows[a.id]?.[s.id])) })),
    [shown, acts, rows]
  )
  const total = grid.length * acts.length
  const count = (st: Stage): number => grid.reduce((n, g) => n + g.stages.filter((x) => x === st).length, 0)
  const done = count('final')
  const visible = onlyGaps ? grid.filter((g) => g.stages.some((x) => x !== 'final')) : grid

  if (!acts.length) return <section className="card stk-pg"><p className="small muted">활동이 아직 없습니다. [활동별 작성]에서 활동을 만들어 주세요.</p></section>
  if (!students.length) return <section className="card stk-pg"><p className="small muted">명단이 없습니다. [활동별 작성]의 [명단 넣기]로 학생을 넣어 주세요.</p></section>

  return (
    <section className="card stk-pg">
      <div className="stk-pg-sum">
        <div className="stk-pg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={total ? Math.round((done / total) * 100) : 0} aria-label="최종본 진행률">
          <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <b>
          최종본 {done} / {total}칸 ({total ? Math.round((done / total) * 100) : 0}%)
        </b>
        <span className="small muted">
          초안 {count('draft')} · 관찰만 {count('note')} · 빈 칸 {count('none')}
        </span>
      </div>

      <div className="stk-pg-tools">
        {classes.length > 1 && (
          <select value={cls} onChange={(e) => setCls(e.target.value)} aria-label="반 고르기">
            <option value="">모든 반</option>
            {classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
        <label className="small">
          <input type="checkbox" checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)} /> 최종본이 빠진 학생만 ({grid.filter((g) => g.stages.some((x) => x !== 'final')).length}명)
        </label>
        <span className="spacer" />
        <span className="small muted stk-pg-legend">
          {(Object.keys(STAGE_TEXT) as Stage[]).map((k) => (
            <span key={k} className={`pg-${k}`}>
              {STAGE_MARK[k]} {STAGE_TEXT[k]}
            </span>
          ))}
        </span>
      </div>

      <div className="stk-scroll">
        <table className="stk-table stk-pg-table">
          <thead>
            <tr>
              <th className="c-who">학생</th>
              {acts.map((a) => {
                const n = grid.filter((g) => stageOf(rows[a.id]?.[g.s.id]) === 'final').length
                return (
                  <th key={a.id} title={a.name}>
                    <span className="stk-pg-act">{a.name}</span>
                    <small className="muted">
                      {n}/{grid.length}
                    </small>
                  </th>
                )
              })}
              <th>학생별</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((g) => {
              const fin = g.stages.filter((x) => x === 'final').length
              return (
                <tr key={g.s.id}>
                  <td className="c-who">
                    <b>{g.s.name}</b> <span className="small muted">{studentLabel(g.s)}</span>
                  </td>
                  {g.stages.map((st, i) => (
                    <td key={acts[i].id} className="stk-pg-cell">
                      <button className={`stk-pg-btn pg-${st}`} onClick={() => onOpen(acts[i].id, g.s.id)} title={`${g.s.name} · ${acts[i].name} — ${STAGE_TEXT[st]} (누르면 그 칸으로)`} aria-label={`${g.s.name} ${acts[i].name} ${STAGE_TEXT[st]}`}>
                        {STAGE_MARK[st]}
                      </button>
                    </td>
                  ))}
                  <td className="small">
                    {fin}/{acts.length}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!visible.length && <p className="note note-ok small">모든 학생의 모든 활동에 최종본이 있습니다.</p>}
      </div>
    </section>
  )
}
