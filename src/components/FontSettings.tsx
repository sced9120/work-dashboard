import { useState } from 'react'
import { FONTS, fontStack, sortFamilies } from '../../shared/fonts'
import type { WeightId } from '../../shared/fonts'
import { setUiPrefs, useUiPrefs } from '../lib/theme'

const WEIGHTS: { id: WeightId; label: string }[] = [
  { id: 'clear', label: '또렷하게' },
  { id: 'thin', label: '가늘게' }
]

/** 이 PC 에 깔린 글꼴 이름 (Chromium Local Font Access). 못 읽으면 빈 목록 */
async function localFamilies(): Promise<string[]> {
  const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
  if (!q) return []
  try {
    return (await q.call(window)).map((f) => f.family)
  } catch {
    return []
  }
}

type Families = { korean: string[]; other: string[] }
/** 한 번 읽은 목록 — 다른 화면에 다녀와도 다시 찾지 않는다 */
let found: Families | null = null

/** 설정 → 화면 테마 → 글꼴. 고르는 즉시 프로그램 전체가 바뀐다. 이 PC 에만 저장한다. */
export default function FontSettings(): JSX.Element {
  const ui = useUiPrefs()
  const [list, setList] = useState<Families | null>(found)
  const [busy, setBusy] = useState(false)
  const empty = !!list && !list.korean.length && !list.other.length

  const load = async (): Promise<void> => {
    setBusy(true)
    const got = sortFamilies(await localFamilies())
    if (got.korean.length || got.other.length) found = got
    setList(got)
    setBusy(false)
  }

  return (
    <>
      <div className="field theme-field">
        <label>글꼴</label>
        <div className="font-picks" role="radiogroup" aria-label="글꼴">
          {FONTS.map((f) => (
            <button key={f.id} role="radio" aria-checked={ui.font === f.id} className={`font-pick ${ui.font === f.id ? 'on' : ''}`} onClick={() => setUiPrefs({ font: f.id })}>
              <span className="font-sample" style={{ fontFamily: f.css }}>
                오늘 할 일 123
              </span>
              <span className="theme-name">
                {f.name}
                {ui.font === f.id && <span className="theme-on">쓰는 중</span>}
              </span>
              <span className="theme-desc">{f.desc}</span>
            </button>
          ))}
          {ui.font === 'custom' && (
            <div className="font-pick on">
              <span className="font-sample" style={{ fontFamily: fontStack('custom', ui.fontName) ?? undefined }}>
                오늘 할 일 123
              </span>
              <span className="theme-name">
                {ui.fontName}
                <span className="theme-on">쓰는 중</span>
              </span>
              <span className="theme-desc">이 PC 에 깔린 글꼴</span>
            </div>
          )}
        </div>
        <div className="font-local">
          {!list || empty ? (
            <button className="btn btn-sm" onClick={() => void load()} disabled={busy}>
              {busy ? '글꼴을 찾는 중…' : '이 PC에 깔린 글꼴에서 고르기'}
            </button>
          ) : (
            <select
              aria-label="이 PC에 깔린 글꼴"
              value={ui.font === 'custom' ? ui.fontName : ''}
              onChange={(e) => e.target.value && setUiPrefs({ font: 'custom', fontName: e.target.value })}
            >
              <option value="">이 PC에 깔린 글꼴에서 고르세요</option>
              {list.korean.length > 0 && (
                <optgroup label="한글 글꼴">
                  {list.korean.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </optgroup>
              )}
              {list.other.length > 0 && (
                <optgroup label="그 밖의 글꼴 (한글은 프리텐다드로 보임)">
                  {list.other.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
          {ui.font !== 'keris' && (
            <button className="btn btn-sm btn-ghost" onClick={() => setUiPrefs({ font: 'keris' })}>
              기본 글꼴로
            </button>
          )}
        </div>
        <div className="hint">
          {empty ? '이 PC의 글꼴 목록을 읽지 못했습니다. 위에서 골라 주세요.' : '프로그램 화면 전체에 바로 적용됩니다. 저장하는 한글 · 엑셀 · PDF 문서의 글꼴은 바뀌지 않습니다.'}
        </div>
      </div>

      <div className="field theme-field">
        <label>글자 굵기</label>
        <div className="theme-seg" role="radiogroup" aria-label="글자 굵기">
          {WEIGHTS.map((w) => (
            <button key={w.id} role="radio" aria-checked={ui.weight === w.id} className={ui.weight === w.id ? 'on' : ''} onClick={() => setUiPrefs({ weight: w.id })}>
              {w.label}
            </button>
          ))}
        </div>
        <div className="hint">본문 글자의 굵기입니다. 맑은 고딕처럼 중간 굵기가 없는 글꼴은 차이가 없을 수 있습니다.</div>
      </div>
    </>
  )
}
