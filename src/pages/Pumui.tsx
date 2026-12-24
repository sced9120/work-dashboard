/**
 * 물품 품의 목록 (3.9.5~) — 쇼핑몰 장바구니를 붙여 넣으면 품목 표로 만들고, 학교 회계 시스템의 품목내역 엑셀로 저장한다.
 * AI · 인터넷을 쓰지 않는다. 표는 이 PC 에만 남는다(localStorage).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PumuiRow } from '../../shared/pumui'
import { amountOf, blankRow, checkRows, isBlankRow, parseCart, readRows, roundingOf, rowsFromCart, toCount, totalOf } from '../../shared/pumui'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'

const KEY = 'wd_pumui'
const won = (n: number): string => n.toLocaleString('ko-KR')

function load(): PumuiRow[] {
  try {
    return readRows(JSON.parse(window.localStorage.getItem(KEY) || 'null'))
  } catch {
    return []
  }
}

export default function Pumui(): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const [rows, setRows] = useState<PumuiRow[]>(load)
  const [paste, setPaste] = useState('')
  const [unread, setUnread] = useState<string[]>([])
  /** 붙여 넣은 글에서 품목을 하나도 찾지 못했다 */
  const [nothing, setNothing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  /** 방금 더한 줄 — 품명 칸에 커서를 둔다 */
  const focusId = useRef('')

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(rows))
    } catch {
      // 저장 공간이 막혀 있으면 이번 실행 동안만
    }
  }, [rows])

  const used = useMemo(() => rows.filter((r) => !isBlankRow(r)), [rows])
  const total = totalOf(used)
  const rounding = useMemo(() => roundingOf(rows), [rows])

  const read = (): void => {
    const got = parseCart(paste)
    setUnread(got.unread)
    setNothing(!got.items.length && !got.unread.length)
    setSaved('')
    if (!got.items.length) return
    setRows((prev) => [...prev.filter((r) => !isBlankRow(r)), ...rowsFromCart(got.items)])
    setPaste('')
    toast(`${got.items.length}개 품목을 ${used.length ? '표 아래에 더했습니다' : '읽었습니다'}. 수량과 금액을 장바구니와 맞춰 보세요.`, 'ok')
  }

  const patch = (id: string, p: Partial<PumuiRow>): void => {
    setSaved('')
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r
        const next = { ...r, ...p }
        // 수량 · 단가를 손으로 고치면 장바구니 값과 더는 견주지 않는다
        if (next.qty !== r.qty || next.price !== r.price) delete next.cart
        return next
      })
    )
  }

  const add = (init: Partial<PumuiRow> = {}): void => {
    const row = { ...blankRow(), ...init }
    focusId.current = row.id
    setSaved('')
    setRows((prev) => [...prev, row])
  }

  const clear = async (): Promise<void> => {
    if (used.length && !(await ask({ title: '품목을 모두 지울까요?', body: `표에 있는 ${used.length}개 품목이 사라집니다. 저장해 둔 엑셀 파일은 그대로 있습니다.`, okText: '모두 지우기', danger: true }))) return
    setRows([])
    setUnread([])
    setSaved('')
  }

  const save = async (): Promise<void> => {
    const wrong = checkRows(rows)
    if (wrong) {
      toast(wrong, 'err')
      return
    }
    setSaving(true)
    try {
      const r = await window.api.pumui.save(used.map(({ name, spec, qty, unit, price }) => ({ name, spec, qty, unit, price })))
      if (r.ok && r.path) setSaved(r.path)
      if (r.message !== '취소했습니다.') toast(r.message, r.ok ? 'ok' : 'err')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>물품 품의 목록</h1>
        <p>쇼핑몰 장바구니를 붙여 넣으면 품목 표로 만들고, 학교 회계 시스템에 올릴 품목내역 엑셀로 저장합니다. AI 와 인터넷을 쓰지 않습니다.</p>
      </div>

      <section className="card pu-paste">
        <div className="card-title">1. 장바구니 붙여 넣기</div>
        <p className="hint" style={{ marginTop: 0 }}>
          쿠팡 장바구니 화면에서 <b>Ctrl+A → Ctrl+C</b> 로 모두 복사해 아래에 붙여 넣으세요. 다른 쇼핑몰은 모양이 달라 읽지 못할 수 있습니다. 그때는 아래 표에 직접 적으면 됩니다.
        </p>
        <textarea
          value={paste}
          onChange={(e) => {
            setPaste(e.target.value)
            setNothing(false)
          }}
          rows={6}
          placeholder={'여기에 붙여 넣기 (Ctrl+V)'}
          aria-label="장바구니 글"
        />
        <div className="row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-primary" onClick={read} disabled={!paste.trim()}>
            목록으로 만들기
          </button>
          {paste && (
            <button type="button" className="btn btn-ghost" onClick={() => setPaste('')}>
              비우기
            </button>
          )}
        </div>
        {nothing && (
          <div className="note note-warn" style={{ marginTop: 10 }} role="status">
            붙여 넣은 글에서 품목을 찾지 못했습니다. 쿠팡 <b>장바구니</b> 화면을 복사했는지 확인하거나, 아래 표에 직접 적어 주세요.
          </div>
        )}
        {unread.length > 0 && (
          <div className="note note-warn" style={{ marginTop: 10 }} role="status">
            <b>금액을 읽지 못해 표에 넣지 못한 품목이 {unread.length}개 있습니다.</b> 품절이 아닌지 보고, 필요하면 표에 직접 적어 주세요.
            <ul className="pu-unread">
              {unread.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
            <button type="button" className="btn btn-sm" onClick={() => setUnread([])}>
              확인했습니다
            </button>
          </div>
        )}
      </section>

      <section className="card pu-list">
        <div className="card-title">
          <span>
            2. 품목 <span className="badge">{used.length}개</span>
          </span>
          {rows.length > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void clear()}>
              모두 지우기
            </button>
          )}
        </div>
        {rows.length === 0 ? (
          <div className="empty">아직 품목이 없습니다. 장바구니를 붙여 넣거나 [＋ 품목] 으로 직접 적어 주세요.</div>
        ) : (
          <div className="pu-wrap">
            <table className="pu-table">
              <thead>
                <tr>
                  <th className="pu-no">순번</th>
                  <th>품명(내용)</th>
                  <th className="pu-spec">규격</th>
                  <th className="pu-qty">수량</th>
                  <th className="pu-unit">단위</th>
                  <th className="pu-price">단가(원)</th>
                  <th className="pu-amt">금액(원)</th>
                  <th className="pu-del" aria-label="지우기" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const at = `${i + 1}번`
                  return (
                    <tr key={r.id}>
                      <td className="pu-no">{i + 1}</td>
                      <td>
                        <input
                          type="text"
                          value={r.name}
                          ref={(el) => {
                            if (el && focusId.current === r.id) {
                              focusId.current = ''
                              el.focus()
                            }
                          }}
                          onChange={(e) => patch(r.id, { name: e.target.value })}
                          title={r.name}
                          aria-label={`${at} 품명`}
                        />
                      </td>
                      <td>
                        <input type="text" value={r.spec} onChange={(e) => patch(r.id, { spec: e.target.value })} title={r.spec} aria-label={`${at} 규격`} />
                      </td>
                      <td>
                        <input type="text" inputMode="numeric" className="pu-num" value={r.qty ? won(r.qty) : ''} onChange={(e) => patch(r.id, { qty: toCount(e.target.value) })} aria-label={`${at} 수량`} />
                      </td>
                      <td>
                        <input type="text" value={r.unit} onChange={(e) => patch(r.id, { unit: e.target.value })} aria-label={`${at} 단위`} />
                      </td>
                      <td>
                        <input type="text" inputMode="numeric" className="pu-num" value={r.price ? won(r.price) : ''} onChange={(e) => patch(r.id, { price: toCount(e.target.value) })} aria-label={`${at} 단가`} />
                      </td>
                      <td className="pu-amt">{won(amountOf(r))}</td>
                      <td className="pu-del">
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => {
                            setSaved('')
                            setRows((prev) => prev.filter((x) => x.id !== r.id))
                          }}
                          aria-label={`${at} 줄 지우기`}
                          title="이 줄 지우기"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6}>합계</td>
                  <td className="pu-amt">{won(total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-sm" onClick={() => add()}>
            ＋ 품목
          </button>
          <button type="button" className="btn btn-sm" onClick={() => add({ name: '배송비', unit: '건' })}>
            ＋ 배송비
          </button>
        </div>
        {rounding.rows.length > 0 && (
          <div className="note note-info" style={{ marginTop: 10 }} role="status">
            <b>합계가 장바구니보다 {won(rounding.diff)}원 많습니다.</b> 줄 합계가 수량으로 나누어떨어지지 않아 단가를 올림했습니다.
            <ul className="pu-unread">
              {rounding.rows.map((r) => (
                <li key={r.id}>
                  {r.name || '이름 없는 품목'}
                  {r.spec ? ` (${r.spec})` : ''} — 장바구니 {won(r.cart ?? 0)}원 → {won(r.price)}원 × {won(r.qty)} = {won(amountOf(r))}원
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card pu-save">
        <div className="card-title">3. 저장</div>
        <p className="hint" style={{ marginTop: 0 }}>
          쿠폰 할인 · 배송비는 장바구니 줄에 들어 있지 않습니다. 실제 결제 금액과 다르면 단가를 고치거나 줄을 더한 뒤 저장하세요.
        </p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving || !used.length}>
            {saving ? '저장하는 중…' : '엑셀로 저장'}
          </button>
          {saved && (
            <>
              <button type="button" className="btn" onClick={() => void window.api.hwp.open(saved)}>
                파일 열기
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void window.api.hwp.reveal(saved)}>
                폴더에서 보기
              </button>
            </>
          )}
        </div>
      </section>
    </>
  )
}
