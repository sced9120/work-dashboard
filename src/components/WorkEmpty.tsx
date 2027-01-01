import type { ReactNode } from 'react'
import type { PageId } from '../App'
import { requestUpload, requestYearImport } from '../lib/learnNav'

/** 업무가 하나도 없을 때 — 업무 · 한 해 흐름 · 참고 자료가 함께 쓴다 */
export default function WorkEmpty({ onGo, children }: { onGo: (p: PageId) => void; children?: ReactNode }): JSX.Element {
  return (
    <div className="empty">
      아직 업무가 없습니다. 공문을 올려 업무로 만들거나, 직접 적어 시작하세요.
      <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
        <button
          className="btn btn-sm btn-primary"
          onClick={() => {
            requestUpload()
            onGo('학습')
          }}
        >
          공문 · 기안문 올리기
        </button>
        <button
          className="btn btn-sm"
          onClick={() => {
            requestYearImport()
            onGo('학습')
          }}
        >
          전임자 공문으로 1년 흐름 만들기
        </button>
        {children}
      </div>
    </div>
  )
}
