import { useEffect, useMemo, useState } from 'react'
import BusyButton from './BusyButton'
import { byteLen, checkBadge, groupOf, groupsOf, studentLabel, validateSeteuk } from '../../shared/seteuk'
import type { SeteukActivity, SeteukRows, SeteukStudent } from '../../shared/seteuk'
import { areasOf, mergedOf, partsOf, sumFinal } from '../../shared/seteukSum'
import type { SeteukSums } from '../../shared/seteukSum'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'

/**
 * 세특 작성실 — [학생 개별 확인]. 한 명씩 최종본을 보여 주며 확인한다.
 * 왼쪽 최종본(고칠 수 없음) = 취합에 저장된 최종본 / 오른쪽 수정칸에서 고치고 [최종에 반영]을 눌러야 저장된다.
 * 바이트 · 검증은 수정칸의 글로 본다. [되돌리기]는 수정칸을 저장된 최종본으로 되돌린다.
 */
interface Props {
  students: SeteukStudent[]
  acts: SeteukActivity[]
  rows: Record<string, SeteukRows>
}

export default function SeteukStudentCheck({ students, acts, rows }: Props): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const areas = useMemo(() => areasOf(acts), [acts])
  const [recKey, setRecKey] = useState('')
  const [cls, setCls] = useState('')
  const [sid, setSid] = useState('')
  const [sums, setSums] = useState<Record<string, SeteukSums> | null>(null)
  const [draft, setDraft] = useState('')

  const area = areas.find((a) => a.rec.key === recKey) ?? areas[0] ?? null
  const rec = area?.rec.key ?? ''
  const classes = useMemo(() => groupsOf(students).map((g) => g.name), [students])
  const shown = useMemo(() => (cls ? students.filter((s) => groupOf(s) === cls) : students), [students, cls])
  const st = shown.find((s) => s.id === sid) ?? shown[0] ?? null

  useEffect(() => {
    void (async () => setSums(await window.api.seteuk.sums()))()
  }, [])

  /** 저장된 최종본 (취합과 같은 규칙: 손댄 글이 없으면 한도 안의 합본) */
  const saved = useMemo(() => {
    if (!area || !st || !sums) return ''
    return sumFinal(sums[rec]?.[st.id], mergedOf(partsOf(area, rows, st.id)), area.limit)
  }, [area, st, sums, rec, rows])

  // 학생 · 영역이 바뀌거나 저장되면 수정칸을 저장된 최종본으로 채운다
  useEffect(() => {
    setDraft(saved)
  }, [saved, st?.id, rec])

  const dirty = draft !== saved
  const limit = area?.limit ?? 0
  const bytes = byteLen(draft)
  const check = useMemo(() => (draft.trim() && limit ? validateSeteuk(draft, limit) : null), [draft, limit])
  const badge = check ? checkBadge(check) : null

  /** 고친 글이 있으면 버릴지 묻고 다른 학생 · 영역으로 */
  const guard = async (go: () => void): Promise<void> => {
    if (dirty && !(await ask({ title: '반영하지 않은 수정이 있습니다', body: '[최종에 반영]을 누르지 않은 수정은 사라집니다. 옮길까요?', okText: '옮기기' }))) return
    go()
  }
  const move = (d: number): void => {
    if (!st) return
    const i = shown.findIndex((s) => s.id === st.id)
    const to = shown[i + d]
    if (to) void guard(() => setSid(to.id))
  }

  const apply = async (): Promise<void> => {
    if (!st || !rec || !dirty) return
    await window.api.seteuk.saveSum(rec, { [st.id]: { final: draft } })
    setSums((prev) => ({ ...(prev ?? {}), [rec]: { ...(prev?.[rec] ?? {}), [st.id]: { ...(prev?.[rec]?.[st.id] ?? {}), final: draft } } }))
    toast(`${st.name} 최종본에 반영했습니다`)
  }

  if (!area) return <section className="card stk-sc"><p className="small muted">활동이 아직 없습니다. [활동별 작성]에서 활동을 만들고 글을 쓰면 여기서 한 명씩 확인할 수 있습니다.</p></section>
  if (!students.length) return <section className="card stk-sc"><p className="small muted">명단이 없습니다. [명단 넣기]로 학생을 넣어 주세요.</p></section>

  const idx = st ? shown.findIndex((s) => s.id === st.id) : -1
  return (
    <section className="card stk-sc">
      <div className="stk-sc-pick">
        {areas.length > 1 && (
          <label>
            <span>기록 영역</span>
            <select value={rec} onChange={(e) => void guard(() => setRecKey(e.target.value))}>
              {areas.map((a) => (
                <option key={a.rec.key} value={a.rec.key}>
                  {a.rec.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>반</span>
          <select value={cls} onChange={(e) => void guard(() => { setCls(e.target.value); setSid('') })}>
            <option value="">전체</option>
            {classes.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>학생</span>
          <select value={st?.id ?? ''} onChange={(e) => void guard(() => setSid(e.target.value))}>
            {shown.map((s) => (
              <option key={s.id} value={s.id}>
                {studentLabel(s)} {s.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-sm" onClick={() => move(-1)} disabled={idx <= 0}>
          ◀ 이전
        </button>
        <button className="btn btn-sm" onClick={() => move(1)} disabled={idx < 0 || idx >= shown.length - 1}>
          다음 ▶
        </button>
        {idx >= 0 && <span className="small muted">{idx + 1} / {shown.length}</span>}
      </div>

      <div className="stk-sc-cols">
        <div className="stk-sc-col">
          <div className="stk-sc-label">최종본 <small>(고칠 수 없음)</small></div>
          <textarea className="stk-sc-text ro" readOnly value={saved} placeholder="아직 최종본이 없습니다" aria-label="최종본 (고칠 수 없음)" />
          <div className="small muted">{byteLen(saved)} / {limit}바이트</div>
        </div>
        <div className="stk-sc-col">
          <div className="stk-sc-label">최종본 수정칸 {dirty && <span className="stk-badge check">반영 안 됨</span>}</div>
          <textarea className="stk-sc-text" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="여기서 고칩니다" aria-label="최종본 수정칸" />
          <div className="stk-sc-btns">
            <button className="btn btn-sm" onClick={() => setDraft(saved)} disabled={!dirty}>
              ↺ 되돌리기
            </button>
            <BusyButton className="btn btn-sm btn-primary" onRun={() => apply()} disabled={!dirty}>
              최종에 반영
            </BusyButton>
          </div>
        </div>
      </div>

      <div className="stk-sc-info">
        <div className={`stk-sc-bytes ${limit && bytes > limit ? 'over' : ''}`}>
          <b>바이트</b> {bytes} / {limit}
          {limit > 0 && bytes > 0 && <span className="small muted"> ({bytes > limit ? `${bytes - limit}바이트 넘음` : `${limit - bytes}바이트 남음`})</span>}
        </div>
        <div className="stk-sc-check">
          <b>검증</b>{' '}
          {!badge || badge.kind === 'none' ? <span className="small muted">글을 쓰면 검사합니다</span> : <span className={`stk-badge ${badge.kind}`}>{badge.text}</span>}
          {check && check.issues.length > 0 && (
            <ul className="stk-issues">
              {check.issues.map((x, i) => (
                <li key={i} className={x.level}>
                  <b>{x.level === 'block' ? '고칠 곳' : '살펴볼 곳'}</b> {x.label}
                  {x.hit && <span className="hit"> — {x.hit}</span>}
                  {x.fix && <span className="fix"> → {x.fix}</span>}
                  {x.why && <span className="why">{x.why}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
