/*
 * 학교 문서 만들기 — 화면 틀. 상태 · 동작은 committee/core.tsx 의 useCommittee, 화면 조각은 committee/*.tsx
 * 3.8.6~ AI 문서 작업실과 합쳤다: 문서를 고르면 작업 화면(committee/CommitteeWorkspace.tsx)이 열린다.
 */
import { openBundle } from '../lib/originals'
import { openTask } from '../lib/dueSteps'
import { useCommittee } from './committee/core'
import CommitteePick from './committee/CommitteePick'
import CommitteeFormEditor from './committee/CommitteeFormEditor'
import CommitteeWorkspace from './committee/CommitteeWorkspace'
import CommitteeDirect from './committee/CommitteeDirect'
import CommitteeTemplates from './committee/CommitteeTemplates'
import CommitteeArchiveHead from './committee/CommitteeArchiveHead'
import CommitteeArchive from './committee/CommitteeArchive'

type Props = Parameters<typeof useCommittee>[0]

export default function Committee(props: Props): JSX.Element {
  const c = useCommittee(props)
  const { onGo, mode, setMode, templates, hwpForms, work, link, unlink } = c
  return (
    <>
      <div className="page-head">
        <h1>학교 문서 만들기</h1>
        <p>
          만들 문서를 고르고 제목 · 내용을 적으면 AI가 설계도를 짜고, 미리 본 뒤 한글 파일(.hwpx)로 저장합니다. 우리 학교 한글
          양식을 등록하면 그 양식의 구성 · 표 · 글꼴 그대로 내용만 바꿔 만들고, 근거 자료 · 붙임 서식도 넣을 수 있습니다.
        </p>
      </div>

      <div className="tabs">
        <button className={`tab ${mode === '만들기' ? 'active' : ''}`} onClick={() => setMode('만들기')}>
          문서 만들기
        </button>
        <button className={`tab ${mode === '보관함' ? 'active' : ''}`} onClick={() => setMode('보관함')}>
          양식 · 예시 보관함
          {hwpForms.length + templates.length > 0 && (
            <span className="badge" style={{ marginLeft: 6 }}>
              {hwpForms.length + templates.length}
            </span>
          )}
        </button>
        <button className={`tab ${mode === '서식' ? 'active' : ''}`} onClick={() => setMode('서식')}>
          빈칸 채우기 (AI 안 씀)
        </button>
        <button
          className="tab tab-link"
          onClick={() => onGo('도우미')}
          title="업무 도우미에게 말로 부탁해 문서를 만듭니다. 넣어 둔 한글 양식에 맞춰 파일로도 만들어 줍니다."
        >
          도우미와 대화로 만들기
        </button>
      </div>

      {mode === '만들기' && link && (
        <div className="note note-info moved-note" style={{ marginBottom: 14 }}>
          <span>
            {!link.taskId ? (
              <>「{link.taskTitle}」 공문과 첨부를 근거로 만드는 문서입니다.</>
            ) : (
              <>
                「{link.taskTitle}」 업무{link.stepTitle ? <>의 <b>{link.stepTitle}</b> 단계</> : ''}에서 만드는 문서입니다. 저장하면 그 업무의 자료로 붙습니다.
              </>
            )}
          </span>
          {link.docId > 0 && (
            <button className="btn btn-sm" onClick={() => openBundle({ docId: link.docId, ...(link.taskId ? { task: { id: link.taskId, title: link.taskTitle, stepId: link.stepId, stepTitle: link.stepTitle } } : {}) })}>
              원본 · 첨부 보기
            </button>
          )}
          {link.taskId > 0 && (
            <button className="btn btn-sm" onClick={() => openTask(onGo, link.taskId)}>
              업무로 돌아가기
            </button>
          )}
          <button className="btn btn-sm btn-ghost" title="이 업무와 상관없는 문서를 만들 때" onClick={() => void unlink()}>
            잇지 않기
          </button>
        </div>
      )}

      {/* ══════════ 문서 만들기 — 고르기 ══════════ */}
      <CommitteePick c={c} />

      {/* ── 문서 종류 만들기 · 고치기 ── */}
      <CommitteeFormEditor c={c} />

      {/* ══════════ 작업 화면 — ① 제목 ② 양식 ③ 내용 ④ 설계도 ⑤ 미리보기 ══════════ */}
      {mode === '만들기' && work && <CommitteeWorkspace key={work.key} c={c} />}

      {/* ══════════ 양식 하나로 AI 없이 빈칸만 채우기 ══════════ */}
      <CommitteeDirect c={c} />

      {/* ══════════ 빈칸 채우기 ══════════ */}
      <CommitteeTemplates c={c} />

      {/* ══════════ 양식 · 예시 보관함 ══════════ */}
      <CommitteeArchiveHead c={c} />
      <CommitteeArchive c={c} />
    </>
  )
}
