import { useCallback, useEffect, useRef, useState } from 'react'
import type { CampusSwapBundle, CampusSwapPick, CampusSwaps } from '../../shared/campus'
import { campusNews, swapDays } from '../../shared/campus'
import { useCampus } from '../lib/campus'
import { useToast } from '../lib/toast'
import { todayStr } from '../lib/util'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const md = (day: string): string => {
  const d = new Date(`${day}T00:00:00`)
  return `${d.getMonth() + 1}. ${d.getDate()}.(${WEEK[d.getDay()]})`
}
const FIRST = 6

/**
 * 학교 서버로 수업 교체 부탁하기 · 받은 부탁에 답하기 (캠퍼스뷰 1.2.12~).
 * 바꿀 짝은 서버가 지금 시간표(이미 승인된 교체 포함)로 찾아 준다. 여기서 받은 다른 선생님의 이름은 화면에만 보이고 저장하지 않는다.
 */
export default function CampusSwap(): JSX.Element | null {
  const toast = useToast()
  const c = useCampus()
  const [data, setData] = useState<CampusSwaps | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [date, setDate] = useState('')
  const [slot, setSlot] = useState<{ date: string; period: number; cls: string } | null>(null)
  const [picks, setPicks] = useState<CampusSwapPick[] | null>(null)
  const [more, setMore] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState('')
  /** 거절하는 까닭을 적는 중인 것 */
  const [refusing, setRefusing] = useState<{ key: string; text: string } | null>(null)
  /** 몇 번째로 물은 것인지. 빨리 바꿔 누르면 먼저 물은 답이 늦게 올 수 있다 */
  const asked = useRef(0)
  const news = campusNews(c.alerts)
    .map((a) => a.key)
    .join()

  const load = useCallback(async (): Promise<void> => {
    const r = await window.api.campus.swaps()
    if (r.ok) setData(r.data)
    setErr(r.ok ? '' : r.error)
  }, [])
  // 새 소식이 오면(누가 부탁하거나 답함) 다시 받는다
  useEffect(() => {
    if (c.connected) void load()
    else setData(null)
  }, [c.connected, c.server, c.me, news, load])

  if (!c.connected || (!data && !err)) return null
  if (!data)
    return (
      <div className="card campus" style={{ marginBottom: 14 }}>
        <div className="card-title">학교 서버로 교체 부탁하기</div>
        <p className="muted small">{err}</p>
      </div>
    )

  const act = async (action: 'item/add' | 'item/remove' | 'send' | 'discard' | 'cancel' | 'answer', body: unknown, done?: string): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    const r = await window.api.campus.swapAct(action, body)
    setBusy(false)
    if (!r.ok) {
      toast(r.error, 'err')
      return false
    }
    setData(r.data)
    setErr('')
    if (done) toast(done, 'ok')
    return true
  }

  const days = swapDays(c.tt, data.today || todayStr())
  const day = days.find((d) => d.date === date) ?? days[0]
  const choose = async (period: number, cls: string): Promise<void> => {
    const next = { date: day.date, period, cls }
    const n = ++asked.current
    setSlot(next)
    setPicks(null)
    setMore({})
    const r = await window.api.campus.swapPicks(next)
    if (n !== asked.current) return
    if (r.ok) setPicks(r.data)
    else {
      setSlot(null)
      toast(r.error, 'err')
    }
  }
  const add = async (p: CampusSwapPick): Promise<void> => {
    if (await act('item/add', { lesson: slot, pick: p }, '보낼 묶음에 담았습니다. 사유를 적고 보내 주세요.')) {
      setSlot(null)
      setPicks(null)
    }
  }
  const draft = data.draft?.items.length ? data.draft : null
  const send = async (): Promise<void> => {
    if (!reason.trim()) return toast('사유를 적어 주세요. 예: 출장, 연수', 'err')
    if (await act('send', { bundleId: draft!.id, reason }, '부탁을 보냈습니다. 상대 선생님께 알림이 갑니다.')) setReason('')
  }

  const lines = (b: CampusSwapBundle): JSX.Element => (
    <>
      {b.items.map((i) => (
        <span key={i.id} className="campus-what">
          <span>{i.text}</span>
          {i.parties.length > 0 && <small className="muted">{i.parties.map((p) => `${p.name}: ${p.answer === 'yes' ? '수락' : p.answer === 'no' ? `거절${p.comment ? ` (${p.comment})` : ''}` : '답 기다림'}`).join(' · ')}</small>}
        </span>
      ))}
    </>
  )
  const list = (type: 'swap' | 'cover', title: string, none: string): JSX.Element => {
    const all = (picks ?? []).filter((p) => p.type === type)
    return (
      <section aria-label={title}>
        <b>{title}</b>
        {!all.length && <p className="muted small">{none}</p>}
        <div className="step-dues">
          {(more[type] ? all : all.slice(0, FIRST)).map((p) => (
            <div key={`${p.teacher}-${p.date}-${p.period}`} className="step-due campus-row">
              <span className="campus-what">
                <b>{type === 'swap' ? `${p.note} ${p.period}교시 ${p.subject}` : p.name}</b>
                <small className="muted">{type === 'swap' ? `${p.name} 선생님` : [p.subject, p.note].filter(Boolean).join(' · ')}</small>
              </span>
              <button className="btn btn-sm" disabled={busy} aria-label={`${p.name} 선생님 ${type === 'swap' ? `${p.note} ${p.period}교시와 맞교체` : '보강'} 담기`} onClick={() => void add(p)}>
                담기
              </button>
            </div>
          ))}
        </div>
        {all.length > FIRST && !more[type] && (
          <button className="link small" onClick={() => setMore((m) => ({ ...m, [type]: true }))}>
            {all.length - FIRST}개 더 보기
          </button>
        )}
      </section>
    )
  }

  return (
    <div className="card campus" style={{ marginBottom: 14 }}>
      <div className="card-title">
        <span>학교 서버로 교체 부탁하기</span>
        <span className="muted small">캠퍼스뷰 · 지금 시간표와 이미 승인된 교체까지 보고 찾습니다</span>
        <span className="spacer" />
        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void load()}>
          새로 받기
        </button>
      </div>
      {err && <div className="note note-warn">{err}</div>}

      {data.inbox.length > 0 && (
        <section aria-label="받은 부탁">
          <b>받은 부탁 {data.inbox.reduce((n, b) => n + b.waiting.length, 0)}</b>
          <div className="step-dues">
            {data.inbox.flatMap((b) =>
              b.items
                .filter((i) => b.waiting.includes(i.id))
                .map((i) => {
                  const key = `${b.id}-${i.id}`
                  const reply = (answer: 'yes' | 'no', comment = ''): void =>
                    void act('answer', { bundleId: b.id, itemId: i.id, answer, comment }, answer === 'yes' ? '수락했습니다.' : '거절했습니다. 부탁한 선생님께 알립니다.').then((ok) => ok && setRefusing(null))
                  return (
                    <div key={key} className="step-due campus-row campus-ask">
                      <span className="campus-what">
                        <b>{b.owner} 선생님</b>
                        <span>{i.text}</span>
                        <small className="muted">사유: {b.reason}</small>
                      </span>
                      {refusing?.key === key ? (
                        <span className="row">
                          <input type="text" autoFocus maxLength={200} aria-label="거절하는 까닭" placeholder="까닭 (선택)" value={refusing.text} onChange={(e) => setRefusing({ key, text: e.target.value })} />
                          <button className="btn btn-sm" disabled={busy} onClick={() => reply('no', refusing.text)}>
                            거절하기
                          </button>
                          <button className="btn btn-sm btn-ghost" onClick={() => setRefusing(null)}>
                            그만두기
                          </button>
                        </span>
                      ) : (
                        <span className="row">
                          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => reply('yes')}>
                            수락
                          </button>
                          <button className="btn btn-sm" disabled={busy} onClick={() => setRefusing({ key, text: '' })}>
                            거절
                          </button>
                        </span>
                      )}
                    </div>
                  )
                })
            )}
          </div>
        </section>
      )}

      {!data.canRequest ? (
        <p className="muted small">시간표에 맡은 수업이 없거나, 학교에서 선생님 교체 요청을 쓰지 않습니다.</p>
      ) : !day ? (
        <p className="muted small">이번 주와 다음 주에 바꿀 수업이 없습니다. 그 뒤의 수업은 캠퍼스뷰 웹의 [시간표 → 교체]에서 부탁하세요.</p>
      ) : (
        <section aria-label="바꿀 수업">
          <div className="row">
            <b>바꿀 수업</b>
            <select
              aria-label="날짜"
              value={day.date}
              style={{ width: 'auto' }}
              onChange={(e) => {
                setDate(e.target.value)
                setSlot(null)
              }}
            >
              {days.map((d) => (
                <option key={d.date} value={d.date}>
                  {md(d.date)}
                </option>
              ))}
            </select>
            {day.lessons.map((l) => {
              const on = slot?.date === day.date && slot.period === l.period
              return (
                <button key={l.period} className={`btn btn-sm ${on ? 'btn-primary' : ''}`} aria-pressed={on} disabled={busy || !l.cls} title={l.cls ? undefined : '블록이나 여러 반이 함께 듣는 수업은 한 반만 바꿀 수 없습니다'} onClick={() => void choose(l.period, l.cls)}>
                  {l.period}교시 {l.label}
                </button>
              )
            })}
          </div>
          <p className="muted small">그 뒤의 날짜와 매주 되풀이하는 교체는 캠퍼스뷰 웹의 [시간표 → 교체]에서 합니다.</p>
        </section>
      )}
      {slot && !picks && <p className="muted small">바꿀 짝을 찾는 중…</p>}
      {slot && picks && (
        <>
          {list('swap', '맞바꿀 수업', '같은 주에 맞바꿀 수 있는 수업이 없습니다.')}
          {list('cover', '보강할 선생님', '그 시간에 비는 선생님이 없습니다.')}
        </>
      )}

      {draft && (
        <section aria-label="보낼 묶음" className="campus-form">
          <b>보낼 묶음 {draft.items.length}</b>
          <div className="step-dues">
            {draft.items.map((i) => (
              <div key={i.id} className="step-due campus-row">
                <span className="campus-what">{i.text}</span>
                <button className="btn btn-sm btn-ghost" disabled={busy} aria-label={`${i.text} 빼기`} onClick={() => void act('item/remove', { bundleId: draft.id, itemId: i.id })}>
                  빼기
                </button>
              </div>
            ))}
          </div>
          <div className="field">
            <label htmlFor="cs-reason">사유</label>
            <input id="cs-reason" type="text" maxLength={200} value={reason} placeholder="예: 출장, 연수, 학교 행사" onChange={(e) => setReason(e.target.value)} />
            <div className="hint">상대 선생님과 시간표 담당 선생님에게 보입니다. {data.approval ? '모두 수락하면 담당 선생님이 승인하고, 그때 시간표가 바뀝니다.' : '모두 수락하면 바로 시간표가 바뀝니다.'}</div>
          </div>
          <div className="row row-end">
            <button className="btn btn-ghost" disabled={busy} onClick={() => void act('discard', { bundleId: draft.id })}>
              모두 버리기
            </button>
            <button className="btn btn-primary" disabled={busy} onClick={() => void send()}>
              부탁 보내기
            </button>
          </div>
        </section>
      )}

      {data.sent.length > 0 && (
        <details open={data.sent.some((b) => b.canCancel)}>
          <summary>보낸 부탁 {data.sent.length}</summary>
          <div className="step-dues">
            {data.sent.slice(0, 8).map((b) => (
              <div key={b.id} className="step-due campus-row">
                <span className={`badge ${b.status === 'approved' ? 'badge-accent' : b.canCancel ? 'badge-warn' : ''}`}>{b.statusLabel}</span>
                <span className="campus-what">
                  {lines(b)}
                  {b.status === 'fix' && <small>거절한 분이 있습니다. 취소하고 다른 수업으로 새로 부탁하거나, 캠퍼스뷰 웹에서 고쳐 다시 보내세요.</small>}
                </span>
                {b.canCancel && (
                  <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => window.confirm('이 부탁을 취소할까요? 이미 받은 수락도 없어집니다.') && void act('cancel', { bundleId: b.id }, '취소했습니다.')}>
                    취소
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
