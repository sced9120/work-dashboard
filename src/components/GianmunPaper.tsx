import { useMemo } from 'react'
import { parseGianmun } from '../../shared/gianmun'

/**
 * 기안문을 한글 문서처럼 — 종이 위에 함초롬바탕, 항목마다 두 칸 들여쓰기, 둘째 줄은 글 첫머리에 맞춘다.
 * 회색으로 보이는 머리글(기관 이름 · 수신)은 업무관리시스템이 채우는 자리라 복사에는 들어가지 않는다.
 */
export default function GianmunPaper({ text, school, to }: { text: string; school: string; to: string }): JSX.Element {
  const g = useMemo(() => parseGianmun(text), [text])
  return (
    <div className="gm-paper" aria-label="한글 문서 미리보기">
      <div className="gm-auto gm-org">{school || '○○학교'}</div>
      <div className="gm-auto gm-row">
        <span>수신</span>
        <span>{to}</span>
      </div>
      <div className="gm-auto gm-row">
        <span>(경유)</span>
        <span />
      </div>
      <div className="gm-row gm-title">
        <span>제목</span>
        <b>{g.title || '(첫 줄에 제목을 적어 주세요)'}</b>
      </div>
      {g.lines.map((l, i) =>
        !l.text && !l.mark ? (
          <div key={i} className="gm-gap" />
        ) : (
          <div key={i} className="gm-line" style={{ marginLeft: l.depth < 0 ? '3.4em' : `${l.depth}em` }}>
            {l.mark && <span className={l.mark === '붙임' ? 'gm-mark gm-attach' : 'gm-mark'}>{l.mark}</span>}
            <span>{l.text}</span>
          </div>
        )
      )}
    </div>
  )
}
