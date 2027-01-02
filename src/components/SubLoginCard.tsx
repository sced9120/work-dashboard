import { useCallback, useEffect, useRef, useState } from 'react'
import type { LocalSettings } from '../../shared/types'
import type { SubProvider, SubStatus } from '../../shared/subscription'
import { SUB_FILE_NOTE, SUB_INFO, SUB_PROVIDERS, subOn } from '../../shared/subscription'
import { mergeSaved, needsGuide } from '../../shared/subguide'
import { useToast } from '../lib/toast'
import SubGuide from './SubGuide'

/**
 * 설정 → AI 연결의 [구독 로그인] 카드 (3.9.0~).
 * ChatGPT · Claude · Google 구독을 이미 쓰는 사람이 API 키 없이, 그 서비스의 공식 프로그램에 로그인해 둔 것으로 AI 를 쓴다.
 * 로그인 정보는 공식 프로그램이 따로 보관한다 — 이 프로그램은 질문과 답만 주고받고 토큰은 보지 않는다.
 */

const NAME: Record<SubProvider, string> = { openai: 'ChatGPT (OpenAI)', claude: 'Claude', gemini: 'Google Gemini' }

interface Props {
  local: LocalSettings
  onChange: (next: LocalSettings) => void
}

export default function SubLoginCard({ local, onChange }: Props): JSX.Element {
  const toast = useToast()
  const [status, setStatus] = useState<Partial<Record<SubProvider, SubStatus | 'loading'>>>({})

  /** 연결 안내 팝업을 연 서비스 */
  const [guide, setGuide] = useState<SubProvider | null>(null)

  const check = useCallback(async (p: SubProvider): Promise<SubStatus | null> => {
    setStatus((s) => ({ ...s, [p]: 'loading' }))
    const st = await window.api.sub.status(p)
    setStatus((s) => ({ ...s, [p]: st ?? undefined }))
    return st
  }, [])

  // 팝업이 저장한 값을 지금 화면의 값 위에 얹는다 (아직 저장하지 않은 다른 칸을 지우지 않게)
  const now = useRef(local)
  now.current = local
  const latest = useRef(onChange)
  latest.current = onChange

  // 처음 열 때 세 가지 모두 한 번 본다 (프로그램이 없으면 곧바로 끝난다)
  useEffect(() => {
    SUB_PROVIDERS.forEach((p) => void check(p))
  }, [check])

  const toggle = async (p: SubProvider, on: boolean): Promise<void> => {
    onChange({ ...local, sub_login: { ...(local.sub_login ?? {}), [p]: on } })
    if (!on) return
    // 켰는데 프로그램이 없거나 로그인 전이면 안내를 저절로 연다
    const seen = status[p]
    const st = seen && seen !== 'loading' ? seen : await check(p)
    if (needsGuide(st)) setGuide(p)
  }

  const login = async (p: SubProvider): Promise<void> => {
    const r = await window.api.sub.login(p)
    if (!r.ok) toast(r.error ?? '로그인 창을 열지 못했습니다.', 'err')
    else toast('열린 창에서 로그인을 마친 뒤 [상태 다시 보기] 를 눌러 주세요.', 'ok')
  }

  return (
    <div className="field sub-login">
      <label>구독 로그인 (API 키 없이)</label>
      <div className="hint" style={{ marginBottom: 8 }}>
        ChatGPT · Claude · Google AI 구독이 있으면 API 키 없이 그 구독으로 쓸 수 있습니다. 각 회사의 <b>공식 프로그램</b>이 이 컴퓨터에 설치되어 있고 로그인되어 있어야 합니다.
        로그인 정보는 그 프로그램이 따로 보관하며, 이 프로그램은 질문과 답만 주고받습니다. 글로 묻는 기능도, 사진 · 스캔 PDF 를 읽는 기능도 셋 다 됩니다(3.9.16~). ChatGPT · Claude 구독은 PDF 를 쪽마다 그림으로 바꿔 보냅니다. 문서 스캔 · 폴더째 정리는 넣어 둔 API 키가 있으면 키를 먼저 씁니다.
        <br />
        {SUB_FILE_NOTE}
      </div>

      {SUB_PROVIDERS.map((p) => {
        const info = SUB_INFO[p]
        const st = status[p]
        const loading = st === 'loading'
        const s = st && st !== 'loading' ? st : null
        const on = subOn(local, p)
        return (
          <div key={p} className="sub-row" style={{ border: '1px solid var(--line, #d8dde6)', borderRadius: 10, padding: '10px 12px', marginBottom: 8 }}>
            <div className="row" style={{ alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontWeight: 600 }}>
                <input type="checkbox" checked={on} onChange={(e) => void toggle(p, e.target.checked)} />
                {NAME[p]} — {info.plan}으로 쓰기
              </label>
              {loading && <span className="badge">확인 중…</span>}
              {s && !s.installed && <span className="badge">{info.cli} 없음</span>}
              {s?.installed && s.loggedIn === true && <span className="badge badge-accent">로그인됨</span>}
              {s?.installed && s.loggedIn === false && <span className="badge">로그인 필요</span>}
              {s?.installed && s.loggedIn === null && <span className="badge">상태 모름</span>}
            </div>
            <div className="hint" style={{ marginTop: 6 }}>
              {s ? s.detail : loading ? '' : `${info.cli} 상태를 보지 못했습니다.`}
            </div>
            <div className="row" style={{ marginTop: 6, gap: 6 }}>
              <button className={`btn btn-sm ${needsGuide(s) ? 'btn-primary' : ''}`} onClick={() => setGuide(p)}>
                연결 방법 보기
              </button>
              {s?.installed && (
                <button className="btn btn-sm" onClick={() => void login(p)}>
                  {s.loggedIn ? '다른 계정으로 로그인' : '로그인'}
                </button>
              )}
              <button className="btn btn-sm btn-ghost" onClick={() => void check(p)} disabled={loading}>
                상태 다시 보기
              </button>
            </div>
          </div>
        )
      })}

      {guide && (
        <SubGuide
          provider={guide}
          onSaved={(patch) => latest.current(mergeSaved(now.current, patch))}
          onClose={() => {
            void check(guide)
            setGuide(null)
          }}
        />
      )}

      <div className="sub-pass">
        <label>
          <input type="checkbox" checked={local.sub_use_model === true} onChange={(e) => onChange({ ...local, sub_use_model: e.target.checked })} />
          아래 [기본 모델] 이름을 그대로 넘기기
        </label>
        <span className="sub-tip">
          <button type="button" aria-label="모델 이름을 넘기면 어떻게 되는지 보기" aria-describedby="sub-pass-tip" onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}>
            ?
          </button>
          <span className="sub-tip-box" role="tooltip" id="sub-pass-tip">
            <table>
              <thead>
                <tr>
                  <th>이 확인란</th>
                  <th>고른 모델</th>
                  <th>실제로 답하는 모델</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>켜짐</td>
                  <td>Gemini Neon</td>
                  <td>
                    <b>Gemini Neon</b>
                  </td>
                </tr>
                <tr>
                  <td>켜짐</td>
                  <td>구독에 없는 모델</td>
                  <td>
                    <b>구독 프로그램의 기본 모델</b>
                  </td>
                </tr>
                <tr>
                  <td>꺼짐 (권장)</td>
                  <td>Neon 을 골라도</td>
                  <td>
                    <b>구독 프로그램의 기본 모델</b>
                  </td>
                </tr>
              </tbody>
            </table>
            <span>Gemini 의 기본 모델은 agy 가 정합니다(보통 Gemini Neon).</span>
            <span>Pro 구독에서는 Gemini Carbon 을 쓸 수 없습니다.</span>
          </span>
        </span>
      </div>
      <div className="hint">
        끄면(권장) 각 공식 프로그램이 구독에 맞는 모델을 알아서 고릅니다. 켜면 고른 모델로 답합니다.
        <b> 바꾼 값은 아래 [저장] 을 눌러야 적용됩니다.</b>
      </div>
    </div>
  )
}
