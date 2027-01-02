import { useCallback, useEffect, useState } from 'react'
import type { CopiesInfo } from '../../shared/copies'
import { COPIES_LIMITS, COPIES_LIMIT_DEFAULT, fmtSize } from '../../shared/copies'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'

/**
 * 구독 프로그램 사본 (3.9.16~) — Gemini 구독(Antigravity)이 이 PC 에 남긴 대화 · 사진 · PDF 사본.
 * 크기를 보여 주고, 알림 기준을 고르고, 누르면 오르빗이 만든 대화만 비운다. 세특 · 오르빗 자료 · 로그인 정보는 그대로.
 */
export default function CopiesCard(): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  const [info, setInfo] = useState<CopiesInfo | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (): Promise<void> => setInfo(await window.api.copies.info()), [])
  useEffect(() => {
    void load()
  }, [load])

  const setLimit = async (mb: number): Promise<void> => {
    // 아직 저장하지 않은 다른 칸은 건드리지 않게 방금 읽은 것 위에 이 칸만 얹는다
    const latest = await window.api.local.load()
    await window.api.local.save({ ...latest, copies_limit_mb: mb })
    await load()
  }

  const clean = async (): Promise<void> => {
    if (!info) return
    const ok = await ask({
      title: `오르빗이 만든 사본 ${fmtSize(info.mine)}을(를) 비울까요?`,
      body: `Gemini 구독 프로그램이 오르빗의 질문마다 남긴 대화 ${info.count}개(보낸 사진 · PDF 사본 포함)를 지웁니다. 세특 · 오르빗 자료 · 로그인 정보는 그대로 남고, 선생님이 Antigravity 를 직접 쓴 대화 ${info.others}개도 건드리지 않습니다. 지운 사본은 되돌릴 수 없습니다.`,
      okText: '사본 비우기',
      danger: true
    })
    if (!ok) return
    setBusy(true)
    try {
      const r = await window.api.copies.clean()
      setInfo(r.info)
      toast(r.ok ? `사본 ${fmtSize(r.freed)}을(를) 비웠습니다.` : (r.error ?? '비우지 못했습니다.'), r.ok ? 'ok' : 'err')
    } finally {
      setBusy(false)
    }
  }

  const limit = info?.limitMb ?? COPIES_LIMIT_DEFAULT
  return (
    <div className="field copies-card" id="copies-card">
      <label>구독 프로그램 사본</label>
      <div className="hint" style={{ marginBottom: 8 }}>
        Gemini 구독 프로그램(Antigravity)은 보낸 사진 · PDF 와 대화의 사본을 이 PC 에 따로 남깁니다. ChatGPT · Claude 구독은 3.9.16 부터 사본을 남기지 않게 부릅니다.
        정해 둔 크기를 넘으면 알려 드리고, 비우기는 선생님이 누르실 때만 합니다.
      </div>
      {!info ? (
        <p className="muted small">크기를 재는 중입니다…</p>
      ) : (
        <div className="row" style={{ alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>
            오르빗이 만든 사본 <b>{fmtSize(info.mine)}</b>
            {info.count > 0 && ` (대화 ${info.count}개)`}
            <span className="muted small"> · 폴더 전체 {fmtSize(info.total)}</span>
          </span>
          {info.over && <span className="chip">기준을 넘었습니다</span>}
          <button type="button" className="btn btn-sm" onClick={() => void clean()} disabled={busy || info.count === 0}>
            {busy ? '비우는 중…' : '사본 비우기'}
          </button>
          <label className="row" style={{ gap: 6, margin: 0, alignItems: 'center' }}>
            <span className="small">알림 기준</span>
            <select value={limit} onChange={(e) => void setLimit(Number(e.target.value))} disabled={busy} style={{ width: 'auto' }}>
              {COPIES_LIMITS.map((o) => (
                <option key={o.mb} value={o.mb}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {info && info.others > 0 && (
        <div className="hint" style={{ marginTop: 6 }}>
          선생님이 Antigravity 를 직접 쓴 대화 {info.others}개는 비우지 않습니다.
        </div>
      )}
    </div>
  )
}
