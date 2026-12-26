import { useEffect, useMemo, useRef, useState } from 'react'
import { DRAFT, draftStep, GUIDE, KINDS, mixSteps, placeDue, whenOf } from '../../shared/gongmun'
import { assignBundles, UNSORTED } from '../../shared/topics'
import type { DraftStep, Task, TaskDraft } from '../../shared/types'
import { currentSchoolYear, schoolYearLabel } from '../../shared/types'
import { carrySteps, pastOf, STEP_TEMPLATES, type StepInput } from '../../shared/work'
import { useConfirm } from '../lib/confirm'
import { yearOfDraft } from '../lib/saveDrafts'
import type { TopicData } from '../lib/topicStore'
import { loadTopicData } from '../lib/topicStore'
import { DateCell, dday, ddayTone, shortDate } from './StepChecklist'

interface Props {
  draft: TaskDraft
  /** 화면에서 고른 학년도 */
  year: number
  /** 다른 확인할 것이 남아 있으면 그 수 */
  others: number
  onChange: (patch: Partial<TaskDraft>) => void
  onSave: () => Promise<void>
  onBack: () => void
  onDrop: () => void
}

const NEW = ' new'

/** 문서 한 건 확인하기 — 제목 · 묶음 · 마감 · 단계와 날짜를 한 화면에서 보고 [업무 만들기] (3.9.7~) */
export default function DraftConfirm({ draft, year, others, onChange, onSave, onBack, onDrop }: Props): JSX.Element {
  const ask = useConfirm()
  const [data, setData] = useState<TopicData | null>(null)
  const [naming, setNaming] = useState(false)
  /** 문서의 문장을 펼쳐 볼 줄 (-1 은 마감, null 은 없음) */
  const [look, setLook] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)

  /** 올리기 화면을 내려 둔 채로 열려도 제목부터 보이게 */
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const main = top.current?.closest('.main')
    if (main) main.scrollTop = 0
  }, [])

  const steps = draft.steps ?? []
  const due = draft.due ?? ''
  const sy = yearOfDraft(draft, year)
  const fake = useMemo((): Task => ({ id: 0, title: draft.title, school_year: sy }) as Task, [draft.title, sy])

  useEffect(() => {
    let live = true
    void loadTopicData().then((d) => {
      if (!live) return
      setData(d)
      if (draft.bundle === undefined) onChange({ bundle: assignBundles([...d.tasks, fake], d.renames, d.pins)['0'] ?? '' })
    })
    return () => {
      live = false
    }
    // 처음 한 번만 — 제목을 고칠 때마다 묶음이 바뀌면 고른 것이 사라진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const bundles = useMemo(() => [...new Set(Object.values(data?.pins ?? {}))].filter((b) => b !== UNSORTED).sort((a, b) => a.localeCompare(b, 'ko')), [data])
  const bundle = draft.bundle ?? ''
  const isNew = !!bundle && !bundles.includes(bundle)
  const past = useMemo(() => (data ? pastOf(fake, data.tasks, data.pins, currentSchoolYear()).same[0] : undefined), [data, fake])
  const on = steps.filter((s) => s.on && s.title.trim())
  const dated = on.filter((s) => s.due_date).length

  const setSteps = (next: DraftStep[]): void => onChange({ steps: next })
  const patch = (i: number, p: Partial<DraftStep>): void => {
    setTouched(true)
    setSteps(steps.map((s, k) => (k === i ? { ...s, ...p } : s)))
  }

  /** 마감 칸에 들어올 때의 모습 — 날을 치는 도중(3월 1일 → 12일)에 다른 단계까지 끌려가지 않게 늘 여기서 다시 셈한다 */
  const was = useRef({ due, source: draft.due_source ?? '', steps })
  /** 마감을 고치면 같은 날짜였던 단계도 따라간다 */
  const setDue = (v: string): void => {
    const w = was.current
    const moved = w.due && v ? w.steps.map((s) => (s.due_date === w.due ? { ...s, due_date: v, check: v === w.due ? s.check : '' } : s)) : w.steps
    const source = v === w.due ? w.source : ''
    onChange({ due: v, due_check: '', due_source: source, steps: placeDue(moved, v, source) })
  }

  /* ---- 기한이 여럿이거나 말로 적힌 공문 (3.9.12~) ---- */
  const dues = draft.choices?.dues ?? []
  const loose = draft.choices?.loose ?? []
  /** 날짜 차례에 맞는 자리에 끼운다 */
  const insert = (s: DraftStep, list = steps): DraftStep[] => {
    const at = list.findIndex((x) => x.on && x.due_date > s.due_date)
    return at < 0 ? [...list, s] : [...list.slice(0, at), s, ...list.slice(at)]
  }
  /** 마감으로 고르기 — 다른 단계의 날짜는 건드리지 않는다 */
  const pickDue = (d: (typeof dues)[number]): void => {
    setTouched(true)
    onChange({ due: d.ymd, due_source: d.source, due_check: d.check, steps: steps.some((s) => s.on && s.due_date === d.ymd) ? steps : insert(draftStep({ title: d.what, due_date: d.ymd, source: d.source, origin: '문서' }, { check: d.check })) })
  }
  const missing = dues.filter((d) => !steps.some((s) => s.on && s.due_date === d.ymd))
  const addMissing = (): void => {
    setTouched(true)
    setSteps(missing.reduce((list, d) => insert(draftStep({ title: d.what, due_date: d.ymd, source: d.source, origin: '문서' }, { check: d.check }), list), steps))
  }
  const looseAt = (source: string): number => steps.findIndex((s) => s.on && s.source === source)
  /** 말로 적힌 기한에 날짜를 정한다. 마감이 비어 있으면 마감으로 */
  const setLoose = (l: (typeof loose)[number], v: string): void => {
    setTouched(true)
    const at = looseAt(l.source)
    const own = !due || draft.due_source === l.source
    const next = at >= 0 ? steps.map((s, i) => (i === at ? { ...s, due_date: v, check: '' } : s)) : own ? placeDue(steps, v, l.source) : insert(draftStep({ title: l.what, due_date: v, source: l.source, origin: '문서' }))
    onChange({ steps: next, ...(own ? { due: v, due_source: l.source, due_check: '' } : {}) })
  }

  const fill = async (base: StepInput[], label: string): Promise<void> => {
    if (touched && steps.length) {
      const ok = await ask({ title: `단계를 '${label}' 으로 바꿀까요?`, body: '지금 적은 단계는 사라집니다. 문서에서 찾은 날짜 줄은 남습니다.', okText: '바꾸기' })
      if (!ok) return
    }
    setTouched(false)
    setSteps(mixSteps(base, draft.dated ?? [], due, draft.due_source ?? '', draft.due_check))
  }

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await onSave()
    } finally {
      setBusy(false)
    }
  }

  const kindLabel = KINDS.find((k) => k.id === (draft.kind ?? GUIDE))?.label
  const names = draft.attachments ?? []

  return (
    <div className="draft-confirm" ref={top}>
      <button className="link task-back" onClick={onBack}>
        ‹ {others ? `찾은 업무 목록 (${others + 1}건)` : '올린 파일로'}
      </button>
      <div className="page-head">
        <h1>이렇게 업무를 만들까요?</h1>
        <p>
          {kindLabel} 「{draft.filename}」 에서 {draft.quick ? 'AI 없이 규칙으로' : 'AI 가'} 뽑았습니다. 고치거나 끄고 싶은 것을 손본 뒤 [업무 만들기] 를 누르세요. 누르기 전에는 아무것도 저장되지 않습니다.
        </p>
      </div>

      <div className="card draft-head">
        <div className="field">
          <label htmlFor="dc-title">제목</label>
          <input id="dc-title" type="text" value={draft.title} onChange={(e) => onChange({ title: e.target.value })} />
        </div>
        <div className="draft-cols">
          <div className="field">
            <label htmlFor="dc-bundle">업무 묶음</label>
            <select
              id="dc-bundle"
              value={naming ? NEW : bundle}
              onChange={(e) => {
                setNaming(e.target.value === NEW)
                onChange({ bundle: e.target.value === NEW ? '' : e.target.value })
              }}
            >
              {isNew && !naming && <option value={bundle}>{bundle} (새 묶음)</option>}
              {!bundle && !naming && <option value="">제목을 보고 정하기</option>}
              {bundles.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              <option value={NEW}>＋ 새 묶음 이름 적기…</option>
            </select>
            {naming && <input type="text" autoFocus aria-label="새 묶음 이름" value={bundle} placeholder="예: 방과후학교" onChange={(e) => onChange({ bundle: e.target.value })} style={{ marginTop: 6 }} />}
          </div>
          <div className="field">
            <label>마감</label>
            <div className="row" style={{ gap: 8 }} onFocusCapture={() => (was.current = { due, source: draft.due_source ?? '', steps })}>
              <DateCell value={due} label="마감 날짜" onSave={setDue} />
              {due && <span className={`badge ${ddayTone(due)}`}>{dday(due)}</span>}
              {draft.due_source && (
                <button className="link small" aria-expanded={look === -1} onClick={() => setLook(look === -1 ? null : -1)}>
                  문서의 문장
                </button>
              )}
            </div>
            {draft.due_check && <div className="draft-check small">{draft.due_check}. 날짜를 확인하세요.</div>}
            {!due && <div className="hint">{draft.kind === DRAFT ? '끝내는 날이 문서에 적혀 있지 않습니다.' : '문서에서 마감 날짜를 찾지 못했습니다.'} 아시면 적어 주세요.</div>}
          </div>
          <div className="field">
            <label htmlFor="dc-year">학년도</label>
            <select id="dc-year" value={sy} onChange={(e) => onChange({ school_year: Number(e.target.value) })}>
              {[...new Set([currentSchoolYear() + 1, currentSchoolYear(), currentSchoolYear() - 1, currentSchoolYear() - 2, sy])]
                .sort((a, b) => b - a)
                .map((y) => (
                  <option key={y} value={y}>
                    {schoolYearLabel(y)}
                  </option>
                ))}
            </select>
          </div>
        </div>
        {dues.length > 1 && (
          <div className="note note-info draft-dues">
            <b>문서에 적힌 기한이 {dues.length}개입니다.</b> 업무의 마감으로 둘 날을 고르세요.
            <div className="draft-due-list" role="radiogroup" aria-label="마감으로 둘 기한">
              {dues.map((d) => (
                <button key={d.ymd} role="radio" aria-checked={due === d.ymd} className={`draft-due ${due === d.ymd ? 'on' : ''}`} title={d.source} onClick={() => pickDue(d)}>
                  <b>{shortDate(d.ymd)}</b> {d.what}
                </button>
              ))}
            </div>
            {missing.length > 0 && (
              <button className="btn btn-sm" onClick={addMissing}>
                단계에 없는 기한 {missing.length}개도 단계로 넣기
              </button>
            )}
          </div>
        )}
        {loose.length > 0 && (
          <div className="note note-warn draft-dues">
            <b>날짜가 아니라 말로 적힌 기한이 있습니다.</b> 문장을 보고 날을 정해 주세요.
            {loose.map((l) => {
              const at = looseAt(l.source)
              const v = at >= 0 ? steps[at].due_date : ''
              return (
                <div key={l.source} className="draft-loose">
                  <blockquote className="draft-source">{l.source}</blockquote>
                  <div className="row" style={{ gap: 8 }}>
                    <DateCell value={v} label="말로 적힌 기한의 날짜" onSave={(x) => setLoose(l, x)} />
                    {l.ymd && v !== l.ymd && (
                      <button className="btn btn-sm" onClick={() => setLoose(l, l.ymd)}>
                        {shortDate(l.ymd)}로 넣기
                      </button>
                    )}
                    {v && <span className="small muted">단계에 넣었습니다</span>}
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {look === -1 && <blockquote className="draft-source">{draft.due_source}</blockquote>}
        {names.length > 0 && (
          <p className="small muted" style={{ margin: 0 }}>
            붙임: {names.join(' · ')}
          </p>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span>단계</span>
          <span className="badge badge-accent">
            {on.length}단계 · 날짜 {dated}
          </span>
        </div>
        <p className="hint" style={{ marginTop: 0 }}>
          체크한 것만 들어갑니다. 줄을 누르면 날짜가 적힌 문장이 보입니다.
        </p>

        {(draft.quick || !steps.length) && (
          <div className="row draft-fill">
            <span className="small muted">바탕 단계</span>
            {past && (
              <button className="btn btn-sm" title={past.title} onClick={() => void window.api.steps.list(past.id).then((s) => fill(carrySteps(s), '작년 단계'))}>
                작년 단계
              </button>
            )}
            {STEP_TEMPLATES.map((t) => (
              <button key={t.id} className="btn btn-sm" title={t.steps.map((s) => s.title).join(' → ')} onClick={() => void fill(t.steps.map((s) => ({ ...s, origin: '틀' })), t.label)}>
                {t.label}
              </button>
            ))}
            <button className="btn btn-sm" title="기본 틀 없이 문서에서 날짜가 적힌 줄만 남깁니다" onClick={() => void fill([], '문서의 날짜만')}>
              문서의 날짜만
            </button>
          </div>
        )}

        <ol className="step-list">
          {steps.map((s, i) => (
            <li key={i} className={`draft-step ${s.on ? '' : 'off'}`}>
              <div className="step-row">
                <input type="checkbox" className="step-check" checked={s.on} aria-label={`${s.title || '새 단계'} 넣기`} onChange={(e) => patch(i, { on: e.target.checked })} />
                <input
                  type="text"
                  className="draft-title"
                  aria-label={`${i + 1}번째 단계`}
                  value={s.title}
                  placeholder="할 일"
                  autoFocus={!s.title && s.origin === '직접'}
                  onFocus={() => setLook(i)}
                  onChange={(e) => patch(i, { title: e.target.value })}
                />
                {s.due_date && s.on && <span className={`badge ${ddayTone(s.due_date)}`}>{dday(s.due_date)}</span>}
                <span className="draft-date" onFocus={() => setLook(i)}>
                  <DateCell value={s.due_date} label={`${s.title || '새 단계'} 날짜`} onSave={(v) => patch(i, { due_date: v, check: '' })} />
                </span>
                <button className="link small draft-look" disabled={!s.source} aria-expanded={look === i} onMouseDown={(e) => e.preventDefault()} onClick={() => setLook(look === i ? null : i)}>
                  {s.source ? '근거' : ''}
                </button>
              </div>
              {(s.form_note || (s.ref_date && !s.due_date) || s.check) && (
                <div className="draft-sub small muted">
                  {s.form_note && <span>서식: {s.form_note}</span>}
                  {s.ref_date && !s.due_date && <span>작년 {shortDate(s.ref_date)}</span>}
                  {s.check && s.due_date && <span className="draft-check">{s.check}. 날짜를 확인하세요.</span>}
                </div>
              )}
              {look === i && s.source && <blockquote className="draft-source">{s.source}</blockquote>}
            </li>
          ))}
        </ol>
        {!steps.length && <p className="muted small">뽑은 단계가 없습니다. 위의 바탕 단계를 고르거나 직접 적으세요. 비워 두고 나중에 채워도 됩니다.</p>}
        <button className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => setSteps([...steps, draftStep({ title: '' })])}>
          ＋ 단계
        </button>
      </div>

      <div className="card">
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="dc-points">내 요령에 적어 둘 것</label>
          <textarea id="dc-points" value={draft.key_points} placeholder="제출처 · 유의사항 (비워 두어도 됩니다)" rows={3} onChange={(e) => onChange({ key_points: e.target.value })} />
        </div>
      </div>

      <div className="row draft-foot">
        <button className="btn btn-ghost" onClick={onDrop} disabled={busy}>
          이 업무는 만들지 않기
        </button>
        <span className="spacer" />
        <span className="small muted">시기: {whenOf(due, steps)}</span>
        <button className="btn btn-primary" onClick={() => void save()} disabled={busy || !draft.title.trim()}>
          {busy ? '만드는 중…' : '업무 만들기'}
        </button>
      </div>
    </div>
  )
}
