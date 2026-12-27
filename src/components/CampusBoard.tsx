import { useEffect, useMemo, useState } from 'react'
import type { CampusCollection, CampusDraft, CampusItem, CampusPerson } from '../../shared/campus'
import { CAMPUS_LEADS, CAMPUS_LIMITS, campusNews, draftError, leadLabel } from '../../shared/campus'
import type { PageId } from '../App'
import { campusAt, useCampus } from '../lib/campus'
import { requestSettingsSection } from '../lib/settingsNav'
import { requestChangeTab } from '../lib/timetableNav'
import { useToast } from '../lib/toast'
import { todayStr } from '../lib/util'
import { daysLeft } from '../pages/Deadlines'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const md = (day: string, time = ''): string => {
  const d = new Date(`${day}T00:00:00`)
  return `${d.getMonth() + 1}. ${d.getDate()}.(${WEEK[d.getDay()]})${time ? ` ${time}` : ''}`
}
const dday = (day: string): string => {
  const n = daysLeft(day) ?? 0
  return n === 0 ? '오늘' : n < 0 ? `${-n}일 지남` : `D-${n}`
}
const tone = (day: string): string => {
  const n = daysLeft(day) ?? 99
  return n < 0 ? 'badge badge-danger' : n <= 3 ? 'badge badge-warn' : 'badge badge-accent'
}

/** 기한 화면의 학교 기한 알림 · 연수 이수증. 학교 서버에 연결했을 때만 보인다 */
export default function CampusBoard({ onGo }: { onGo: (p: PageId) => void }): JSX.Element | null {
  const toast = useToast()
  const c = useCampus()
  const [tab, setTab] = useState<'받은 것' | '보낸 것'>('받은 것')
  const [showDone, setShowDone] = useState(false)
  const [draft, setDraft] = useState<CampusDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const settings = (
    <button
      className="link"
      onClick={() => {
        requestSettingsSection('campus')
        onGo('설정')
      }}
    >
      연결 설정
    </button>
  )
  if (!c.connected) return c.error ? <div className="note note-warn" style={{ marginBottom: 14 }}>학교 기한 알림이 오지 않습니다. {c.error} {settings}</div> : null

  const act = async (action: 'ack' | 'done' | 'save' | 'close' | 'delete', body: unknown, done?: string): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    const r = await window.api.campus.act(action, body)
    setBusy(false)
    if (!r.ok) toast(r.error, 'err')
    else if (done) toast(done, 'ok')
    return r.ok
  }

  const got = c.items.filter((i) => i.receiving && !i.closed)
  const sent = c.items.filter((i) => i.own)
  const all = tab === '받은 것' ? got : sent
  const over = (i: CampusItem): boolean => (tab === '받은 것' ? i.done : i.closed)
  const list = all.filter((i) => showDone || !over(i))
  const hidden = all.length - all.filter((i) => !over(i)).length
  const news = campusNews(c.alerts)
  const alertOf = (id: string): string[] => c.alerts.filter((a) => a.id === id && !a.acked).map((a) => a.key)

  const openDraft = (i?: CampusItem): void =>
    setDraft(
      i
        ? { id: i.id, title: i.title, note: i.note, date: i.date, time: i.time, leads: i.leads, people: i.people.map((p) => p.id) }
        : { title: '', note: '', date: todayStr(), time: '', leads: ['d1', 'd0'], people: [] }
    )

  return (
    <>
      <div className="card campus" style={{ marginBottom: 14 }}>
        <div className="card-title">
          <span>학교 기한 알림</span>
          <span className="muted small">캠퍼스뷰 · {campusAt(c.at)}에 받음</span>
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" disabled={!!draft} onClick={() => openDraft()}>
            ＋ 알림 만들기
          </button>
        </div>
        {c.error && (
          <div className="note note-warn">
            {c.error} {settings}
          </div>
        )}
        {draft && (
          <DraftForm
            draft={draft}
            people={c.people}
            busy={busy}
            onChange={setDraft}
            onCancel={() => setDraft(null)}
            onSave={async () => {
              const bad = draftError(draft)
              if (bad) return toast(bad, 'err')
              if (await act('save', draft, draft.id ? '고친 내용을 보냈습니다.' : `${draft.people.length}명에게 알립니다.`)) {
                setDraft(null)
                setTab('보낸 것')
              }
            }}
          />
        )}
        {news.length > 0 && (
          <section aria-label="학교 새 소식">
            <div className="row">
              <b>새 소식 {news.length}</b>
              <span className="spacer" />
              {news.length > 1 && (
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void act('ack', { keys: news.map((a) => a.key) })}>
                  모두 확인
                </button>
              )}
            </div>
            <div className="step-dues">
              {news.map((a) => (
                <div key={a.key} className="step-due campus-row">
                  <span className="campus-what">
                    <b>{a.title}</b>
                    {a.note && <small>{a.note}</small>}
                    <small className="muted">{a.dateText}</small>
                  </span>
                  {(a.about === 'swapask' || a.about === 'swapback') && (
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        requestChangeTab()
                        onGo('시간표')
                      }}
                    >
                      {a.about === 'swapask' ? '답하기' : '보기'}
                    </button>
                  )}
                  <button className="btn btn-sm" disabled={busy} aria-label={`${a.title} 확인`} title="확인하면 다시 알리지 않습니다" onClick={() => void act('ack', { keys: [a.key] })}>
                    확인
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        <div className="theme-seg campus-tabs" role="group" aria-label="보기">
          {(['받은 것', '보낸 것'] as const).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t} {(t === '받은 것' ? got.filter((i) => !i.done) : sent.filter((i) => !i.closed)).length}
            </button>
          ))}
        </div>
        {!list.length && <p className="muted small">{tab === '받은 것' ? '챙길 학교 기한이 없습니다.' : '내가 보낸 기한 알림이 없습니다.'}</p>}
        <div className="step-dues">
          {list.map((i) =>
            tab === '받은 것' ? (
              <div key={i.id} className={`step-due campus-row ${i.done ? 'over' : ''}`}>
                <input type="checkbox" className="step-check" checked={i.done} disabled={busy} aria-label={`${i.title} 완료`} onChange={() => void act('done', { id: i.id, done: !i.done })} />
                <span className={i.done ? 'badge' : tone(i.date)}>{dday(i.date)}</span>
                <span className="campus-what">
                  <b>{i.title}</b>
                  <small className="muted">
                    {md(i.date, i.time)} · {i.owner}
                  </small>
                  {i.note && <small>{i.note}</small>}
                </span>
                {!i.done && alertOf(i.id).length > 0 && (
                  <button className="btn btn-sm" disabled={busy} title="다음 알릴 때까지 다시 알리지 않습니다" onClick={() => void act('ack', { keys: alertOf(i.id) })}>
                    확인
                  </button>
                )}
              </div>
            ) : (
              <div key={i.id} className={`step-due campus-row ${i.closed ? 'over' : ''}`}>
                <span className={i.closed ? 'badge' : tone(i.date)}>{i.closed ? '마감' : dday(i.date)}</span>
                <span className="campus-what">
                  <b>{i.title}</b>
                  <small className="muted">
                    {md(i.date, i.time)} · {i.doneCount}/{i.total}명 완료
                  </small>
                  {i.people.some((p) => !p.done) && <small>아직: {i.people.filter((p) => !p.done).map((p) => p.name).join(', ')}</small>}
                </span>
                <button className="btn btn-sm btn-ghost" disabled={busy || !!draft} onClick={() => openDraft(i)}>
                  고치기
                </button>
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void act('close', { id: i.id, closed: !i.closed })}>
                  {i.closed ? '다시 열기' : '마감'}
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  onClick={() => window.confirm(`「${i.title}」 알림을 지울까요?\n받은 선생님 ${i.total}명에게서도 사라지고, 되돌릴 수 없습니다.`) && void act('delete', { id: i.id }, '지웠습니다.')}
                >
                  지우기
                </button>
              </div>
            )
          )}
        </div>
        {hidden > 0 && (
          <button className="link small" onClick={() => setShowDone((v) => !v)}>
            {showDone ? '끝난 것 접기' : `끝난 것 ${hidden}건 보기`}
          </button>
        )}
      </div>
      <Training key={c.server + c.me} />
    </>
  )
}

function DraftForm({
  draft,
  people,
  busy,
  onChange,
  onCancel,
  onSave
}: {
  draft: CampusDraft
  people: CampusPerson[]
  busy: boolean
  onChange: (d: CampusDraft) => void
  onCancel: () => void
  onSave: () => void
}): JSX.Element {
  const [q, setQ] = useState('')
  const set = (p: Partial<CampusDraft>): void => onChange({ ...draft, ...p })
  const depts = useMemo(() => {
    const m = new Map<string, CampusPerson[]>()
    const key = q.trim()
    for (const p of people) if (!key || `${p.name} ${p.dept} ${p.position}`.includes(key)) m.set(p.dept || '부서 없음', [...(m.get(p.dept || '부서 없음') ?? []), p])
    return [...m]
  }, [people, q])
  const on = new Set(draft.people)
  const pick = (ids: string[], add: boolean): void => {
    const next = new Set(on)
    ids.forEach((id) => (add ? next.add(id) : next.delete(id)))
    set({ people: [...next] })
  }
  const leads = [...CAMPUS_LEADS, ...draft.leads.filter((l) => !CAMPUS_LEADS.some((x) => x.id === l)).map((id) => ({ id, label: leadLabel(id), timed: id[0] === 'm' }))]

  return (
    <div className="campus-form">
      <div className="field">
        <label htmlFor="cp-title">무엇을 해야 하나요</label>
        <input id="cp-title" type="text" autoFocus maxLength={CAMPUS_LIMITS.title} value={draft.title} placeholder="예: 학년별 교육과정 운영 자료 제출" onChange={(e) => set({ title: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="cp-note">덧붙일 말 (선택)</label>
        <textarea id="cp-note" rows={2} maxLength={CAMPUS_LIMITS.note} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
        <div className="hint">받는 선생님 모두에게 보입니다. 학생 이름은 적지 마세요.</div>
      </div>
      <div className="row campus-when">
        <div className="field">
          <label htmlFor="cp-date">기한 날짜</label>
          <input id="cp-date" type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="cp-time">시각 (선택)</label>
          <input id="cp-time" type="time" value={draft.time} onChange={(e) => set({ time: e.target.value, leads: e.target.value ? draft.leads : draft.leads.filter((l) => l[0] === 'd') })} />
        </div>
      </div>
      <div className="field">
        <label>언제 알릴까요</label>
        <div className="campus-chips">
          {leads.map((l) => (
            <label key={l.id} className={l.timed && !draft.time ? 'off' : ''}>
              <input
                type="checkbox"
                checked={draft.leads.includes(l.id)}
                disabled={l.timed && !draft.time}
                onChange={(e) => set({ leads: e.target.checked ? [...draft.leads, l.id] : draft.leads.filter((x) => x !== l.id) })}
              />
              {l.label}
            </label>
          ))}
        </div>
        {!draft.time && <div className="hint">몇 시간 · 몇 분 전 알림은 시각을 정하면 고를 수 있습니다.</div>}
      </div>
      <div className="field">
        <label htmlFor="cp-q">받을 선생님 {draft.people.length > 0 && `— ${draft.people.length}명`}</label>
        {people.length ? (
          <>
            <input id="cp-q" type="search" value={q} placeholder="이름이나 부서로 찾기" onChange={(e) => setQ(e.target.value)} />
            <div className="campus-people">
              {depts.map(([dept, ps]) => {
                const full = ps.every((p) => on.has(p.id))
                return (
                  <div key={dept}>
                    <button type="button" className="link small" onClick={() => pick(ps.map((p) => p.id), !full)}>
                      {dept} {full ? '모두 빼기' : '모두 고르기'}
                    </button>
                    <div className="campus-chips">
                      {ps.map((p) => (
                        <label key={p.id}>
                          <input type="checkbox" checked={on.has(p.id)} onChange={(e) => pick([p.id], e.target.checked)} />
                          {p.name}
                        </label>
                      ))}
                    </div>
                  </div>
                )
              })}
              {!depts.length && <p className="muted small">찾는 선생님이 없습니다.</p>}
            </div>
          </>
        ) : (
          <p className="muted small">교직원 명단은 학교 서버에 연결되어 있을 때 받습니다.</p>
        )}
      </div>
      <div className="row row-end">
        <button className="btn btn-ghost" onClick={onCancel}>
          그만두기
        </button>
        <button className="btn btn-primary" disabled={busy} onClick={onSave}>
          {draft.id ? '고친 내용 보내기' : draft.people.length ? `${draft.people.length}명에게 알리기` : '알리기'}
        </button>
      </div>
    </div>
  )
}

/** 연수 이수증 내기. 취합하기(현황 · 일괄 내려받기)는 캠퍼스뷰 웹에서 한다 */
function Training(): JSX.Element {
  const toast = useToast()
  const [list, setList] = useState<CampusCollection[] | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState('')

  const load = async (): Promise<void> => {
    const r = await window.api.campus.training()
    if (r.ok) setList(r.data)
    setErr(r.ok ? '' : r.error)
  }
  useEffect(() => void load(), [])

  const submit = async (c: CampusCollection): Promise<void> => {
    setBusy(c.id)
    const r = await window.api.campus.submit(c.id, pick[c.id] ?? [])
    setBusy('')
    if (!r.ok) return toast(r.error, 'err')
    if (!r.data) return
    setList(r.data)
    setPick((p) => ({ ...p, [c.id]: [] }))
    toast('이수증을 냈습니다.', 'ok')
  }
  const remove = async (c: CampusCollection, id: string, name: string): Promise<void> => {
    if (!window.confirm(`낸 이수증 「${name}」 을 학교 서버에서 지울까요?`)) return
    setBusy(c.id)
    const r = await window.api.campus.unsubmit(id)
    setBusy('')
    if (!r.ok) return toast(r.error, 'err')
    setList(r.data)
    toast('지웠습니다.')
  }

  const open = (list ?? []).filter((c) => !c.closed || c.files.length)
  return (
    <div className="card campus" style={{ marginBottom: 14 }}>
      <div className="card-title">
        <span>연수 이수증 내기</span>
        <span className="muted small">캠퍼스뷰 · 취합 현황과 한꺼번에 내려받기는 캠퍼스뷰 웹에서 합니다</span>
        <span className="spacer" />
        <button className="btn btn-sm btn-ghost" onClick={() => void load()}>
          새로 받기
        </button>
      </div>
      {err && <p className="muted small">{err}</p>}
      {!err && !list && <p className="muted small">불러오는 중…</p>}
      {list && !open.length && <p className="muted small">지금 걷는 이수증이 없습니다.</p>}
      <div className="list">
        {open.map((c) => {
          const chosen = pick[c.id] ?? []
          return (
            <div key={c.id} className="item">
              <div className="item-title">
                {c.title} {c.files.length > 0 ? <span className="badge badge-accent">냈음</span> : <span className="badge badge-warn">아직</span>} {c.closed && <span className="badge">마감</span>}
              </div>
              <div className="item-meta">
                {[c.createdBy, c.hours > 0 && `${c.hours}시간`, c.start && c.end && `인정 기간 ${c.start} ~ ${c.end}`].filter(Boolean).join(' · ')}
              </div>
              {c.note && <div className="item-body small">{c.note}</div>}
              {c.files.map((f) => (
                <div key={f.id} className="campus-file small">
                  <span>
                    {f.name} <span className="muted">— {f.courses.join(', ')}</span>
                  </span>
                  {!c.closed && (
                    <button className="link small" disabled={!!busy} onClick={() => void remove(c, f.id, f.name)}>
                      지우기
                    </button>
                  )}
                </div>
              ))}
              {!c.closed && (
                <div className="campus-submit">
                  <div className="campus-chips">
                    {c.courses.map((x) => (
                      <label key={x.id}>
                        <input type="checkbox" checked={chosen.includes(x.id)} onChange={(e) => setPick((p) => ({ ...p, [c.id]: e.target.checked ? [...chosen, x.id] : chosen.filter((y) => y !== x.id) }))} />
                        {x.name}
                      </label>
                    ))}
                    {!c.courses.length && <span className="muted small">인정 연수 목록이 비어 있습니다. 캠퍼스뷰 웹에서 연수 이름을 더해 주세요.</span>}
                  </div>
                  <button className="btn btn-sm" disabled={!!busy || !chosen.length} onClick={() => void submit(c)}>
                    {busy === c.id ? '보내는 중…' : 'PDF 골라 내기'}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
