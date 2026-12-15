/* 학교 문서 만들기 — 만들기 — 문서 종류 고르기 (Committee.tsx 에서 나눔, 3.8.0) */
import Mono from '../../components/Mono'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DocField, DocForm } from '../../../shared/docforms'
import {
  CUSTOM_PREFIX,
  DOC_FORMS,
  DOC_GROUPS,
  SLOT_KIND,
  customId,
  isCustom,
  parseCustomForm
} from '../../../shared/docforms'
import type { HwpForm } from '../../../shared/hwpform'
import type { AliasPair, ModelChoice, Template, TemplateInput } from '../../../shared/types'
import { ROLES } from '../../../shared/types'
import type { PageId } from '../../App'
import { useConfirm } from '../../lib/confirm'
import { useToast } from '../../lib/toast'
import { todayStr } from '../../lib/util'
import ModelPicker from '../../components/ModelPicker'
import FormFillCard from '../../components/FormFillCard'
import { HwpFormMaker, HwpFormShelf, PersonalNote, pickHwpForms } from '../../components/HwpForms'
import type { Method, PersonalWarn } from '../../components/HwpForms'
import { takeCommitteeTab } from '../../lib/chatBridge'
import type { CommitteeState } from './core'
import { BLANK_FORM_EDITOR, BLANK_TEMPLATE, fieldLines, parseFieldLines } from './core'

export default function CommitteePick({ c }: { c: CommitteeState }): JSX.Element {
  const { mode, templates, openWork, hwpForms, personal, setPersonal, allForms, work, groups, directForm, docName, chooseForm, openDirect, addHwp, openFormEditor } = c
  return (
    <>
        {mode === '만들기' && !work && !directForm && (
          <>
            <div className="note note-info" style={{ marginBottom: 14 }}>
              <b>만들 문서를 누르세요.</b> 작업 화면이 열립니다 — <b>① 문서 제목 ② 양식 등록 ③ 문서 내용 ④ 설계도 ⑤ 미리보기</b>.
              내용은 칸칸이 나눠 적지 않고 한 칸에 아무렇게나 적으면 됩니다. 우리 학교 한글 양식을 ②에 넣으면 <b>그 양식의
              제목 · 구성 · 표 · 글꼴을 그대로 두고 내용만 바꿔</b> 만들고, 양식이 없으면 AI가 짜임새를 세워 한글 문서로 짭니다.
              <div style={{ marginTop: 6 }}>
                [양식 · 예시 보관함] 에서 양식을 어느 문서의 것인지 묶어 두면, 그 문서를 누를 때 <b>그 양식이 먼저 골라집니다</b>.
                AI 없이 쓰려면 위의 <b>[빈칸 채우기 (AI 안 씀)]</b> 를 쓰세요.
              </div>
            </div>

            <div className="card">
              <div className="card-title">주제를 정해 바로 쓰기</div>
              <div className="pickgrid">
                <button className="pickcard" onClick={() => openWork(null)}>
                  <Mono name="자유" size={34} className="pickcard-icon" />
                  <span className="pickcard-body">
                    <span className="pickcard-name">주제 자유 문서</span>
                    <span className="pickcard-sum">계획서 · 안내문 · 보고서 — 아래 목록에 없는 문서도 제목과 내용만 적으면 됩니다</span>
                  </span>
                </button>
              </div>
            </div>

            {groups.map((g) => {
              const list = allForms.filter((f) => f.group === g)
              if (!list.length) return null
              return (
                <div className="card" key={g}>
                  <div className="card-title">{g}</div>
                  <div className="pickgrid">
                    {list.map((f) => {
                      const n = templates.filter((t) => t.kind === f.id).length
                      const h = hwpForms.filter((x) => x.doc_kind === f.id).length
                      return (
                        <button key={f.id} className="pickcard" onClick={() => chooseForm(f)}>
                          <Mono name={f.name} size={34} className="pickcard-icon" />
                          <span className="pickcard-body">
                            <span className="pickcard-name">{f.name}</span>
                            <span className="pickcard-sum">{f.summary || '직접 만든 서식'}</span>
                          </span>
                          <span className="pickcard-badges">
                            {isCustom(f) && <span className="badge">내가 만든</span>}
                            {h > 0 && <span className="badge badge-accent">양식 {h}</span>}
                            {n > 0 && <span className="badge">예시 {n}</span>}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            <div className="card">
              <div className="card-title">
                <span>우리 학교 한글 양식으로 바로 만들기</span>
                <button className="btn btn-sm" onClick={() => void addHwp()}>
                  ＋ 한글 양식 넣기
                </button>
              </div>
              <PersonalNote list={personal} onClose={() => setPersonal([])} />
              {hwpForms.length === 0 ? (
                <p className="hint" style={{ margin: 0 }}>
                  위에 맞는 문서가 없어도, 학교에서 쓰던 한글 파일(.hwp · .hwpx)을 넣으면 그 양식을 틀로 바로 새 문서를
                  만들 수 있습니다. 넣은 양식을 누르면 그 양식을 고른 작업 화면이 열립니다.
                </p>
              ) : (
                <div className="pickgrid">
                  {hwpForms.map((h) => (
                    <button key={h.id} className="pickcard" onClick={() => openDirect(h)}>
                      <Mono name="양식" size={34} className="pickcard-icon" />
                      <span className="pickcard-body">
                        <span className="pickcard-name">{h.name}</span>
                        <span className="pickcard-sum">
                          .{h.kind}
                          {docName(h.doc_kind) ? ` · ${docName(h.doc_kind)} 양식` : ' · 이 양식을 골라 작업 화면 열기'}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-title">
                <span>맡으신 업무에 필요한 문서가 없나요?</span>
                <button className="btn btn-sm btn-primary" onClick={() => openFormEditor()}>
                  ＋ 문서 종류 직접 만들기
                </button>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                학교 업무는 부서마다, 학교마다 다릅니다. 위에 없는 문서는 <b>쓰시던 문서를
                붙여넣으면 항목을 뽑아</b> 서식으로 만들어 드립니다. 만든 서식은{' '}
                <b>인수인계 파일에 함께 넘어가</b> 다음 담당자도 그대로 씁니다.
              </p>
            </div>
          </>
        )}
    </>
  )
}
