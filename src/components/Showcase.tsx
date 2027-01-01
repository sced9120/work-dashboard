import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'

/**
 * 둘러보기 (3.9.5~) — 지어낸 자료로 그린 여섯 장면. 아무것도 읽거나 저장하지 않는다.
 * 지금 프로그램이 실제로 하는 일만 적는다. 기능이 바뀌면 여기 글도 함께 고친다.
 */
const TODAY = (
  <div className="fr-two">
    <div className="fr-box">
      <div className="fr-box-t">오늘 · 3월 12일 (목) · 2교시</div>
      <div className="fr-strip">
        {['', '1-3', '1-5', '', '창체', '2-1', ''].map((c, i) => (
          <span key={i} className={i === 1 ? 'now' : c ? 'on' : ''}>
            <small>{i + 1}</small>
            {c || '·'}
          </span>
        ))}
      </div>
      <div className="fr-box-t">오늘 할 일</div>
      <ul className="fr-list">
        <li>
          <Icon name="check" size={14} /> 방과후 신청서 걷기
        </li>
        <li>
          <Icon name="check" size={14} /> 학년 협의회 <small>16:00</small>
        </li>
      </ul>
    </div>
    <div className="fr-box">
      <div className="fr-box-t">다가오는 기한</div>
      <ul className="fr-list">
        <li>
          <b className="fr-d">D-2</b> 방과후 강사 계약서 받기
        </li>
        <li>
          <b className="fr-d">D-6</b> 현장체험학습 계획 결재
        </li>
      </ul>
      <div className="fr-box-t">오늘 급식</div>
      <p className="fr-p">잡곡밥 · 미역국 · 불고기 · 배추김치</p>
    </div>
  </div>
)

const CAL: Record<number, { t: string; k: string }[]> = {
  2: [{ t: '개학식', k: 'a' }],
  5: [{ t: '교직원 회의', k: 'b' }],
  12: [{ t: '학년 협의회', k: 'b' }],
  13: [{ t: '강사 계약 기한', k: 'c' }],
  18: [{ t: '학부모 총회', k: 'a' }],
  20: [{ t: '계획서 결재', k: 'c' }]
}
const CALENDAR = (
  <div className="fr-two">
    <div className="fr-box">
      <div className="fr-box-t">이번 주</div>
      <ul className="fr-list">
        {[
          ['월', '수업 4시간'],
          ['화', '수업 3시간 · 동아리 계획 내기'],
          ['수', '수업 5시간'],
          ['목', '학년 협의회 16:00'],
          ['금', '강사 계약 기한']
        ].map(([d, t]) => (
          <li key={d}>
            <b className="fr-day">{d}</b> {t}
          </li>
        ))}
      </ul>
    </div>
    <div className="fr-box">
      <div className="fr-box-t">3월</div>
      <div className="fr-cal">
        {['월', '화', '수', '목', '금'].map((d) => (
          <b key={d}>{d}</b>
        ))}
        {[2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20].map((n) => (
          <span key={n} className={n === 12 ? 'today' : ''}>
            <small>{n}</small>
            {(CAL[n] ?? []).map((e) => (
              <i key={e.t} className={`k-${e.k}`} title={e.t}>
                {e.t}
              </i>
            ))}
          </span>
        ))}
      </div>
    </div>
  </div>
)

const LEARN = (
  <div className="fr-two fr-arrow">
    <div className="fr-box fr-paper">
      <div className="fr-box-t">받은 공문</div>
      <b>2026학년도 방과후학교 운영 계획 제출 안내</b>
      <p className="fr-p">1. 관련: ○○교육지원청 …</p>
      <p className="fr-p">
        2. 각 학교는 <mark>운영 계획</mark>을 세워 학교운영위원회 심의를 거친 뒤 <mark>3월 20일까지</mark> 제출하여 주시기 바랍니다.
      </p>
      <p className="fr-p">붙임 1. 계획서 서식 1부. 끝.</p>
    </div>
    <div className="fr-box">
      <div className="fr-box-t">AI 가 정리한 업무</div>
      <b>방과후학교 운영 계획 제출</b>
      <p className="fr-p">
        시기 <span className="badge badge-accent">3월</span>
      </p>
      <p className="fr-p">처리 절차</p>
      <ol className="fr-steps">
        <li>수요 조사 결과 정리</li>
        <li>운영 계획서 작성</li>
        <li>학교운영위원회 심의</li>
        <li>
          교육지원청에 제출 <small>3월 20일까지</small>
        </li>
      </ol>
    </div>
  </div>
)

const DOCS = (
  <div className="fr-two fr-arrow">
    <div className="fr-box">
      <div className="fr-box-t">적는 것</div>
      <dl className="fr-dl">
        <dt>① 문서 제목</dt>
        <dd>과학의 날 행사 운영 계획</dd>
        <dt>② 양식 (선택)</dt>
        <dd>우리 학교 계획서.hwpx</dd>
        <dt>③ 문서 내용</dt>
        <dd>4월 21일 5~6교시, 과학실과 강당. 1 · 2학년 참가. 물로켓, 과학 퀴즈…</dd>
      </dl>
    </div>
    <div className="fr-box fr-paper">
      <div className="fr-box-t">만들어지는 한글 문서</div>
      <b className="fr-center">과학의 날 행사 운영 계획</b>
      <p className="fr-p">1. 목적</p>
      <i className="fr-line" />
      <i className="fr-line short" />
      <p className="fr-p">2. 운영 개요</p>
      <table className="fr-mini">
        <tbody>
          <tr>
            <th>일시</th>
            <td>4월 21일 5~6교시</td>
          </tr>
          <tr>
            <th>장소</th>
            <td>과학실 · 강당</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
)

const HOMEROOM = (
  <div className="fr-two">
    <div className="fr-box">
      <div className="fr-box-t">담임 — 우리 반</div>
      <table className="fr-mini">
        <thead>
          <tr>
            <th>번호</th>
            <th>이름</th>
            <th>상담</th>
            <th>출결</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>1</td>
            <td>가온</td>
            <td>3/9 진로</td>
            <td>—</td>
          </tr>
          <tr>
            <td>2</td>
            <td>나래</td>
            <td>예정</td>
            <td>병결 1</td>
          </tr>
          <tr>
            <td>3</td>
            <td>다솜</td>
            <td>3/11 교우</td>
            <td>지각 1</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div className="fr-box">
      <div className="fr-box-t">세특 작성실 — 나래</div>
      <p className="fr-p">
        <span className="badge">관찰 기록</span> 산과 염기 실험에서 지시약을 바꿔 다시 확인함
      </p>
      <p className="fr-p">
        <span className="badge badge-accent">AI 초안</span> 산과 염기 실험에서 결과가 예상과 다르자 지시약을 바꾸어 다시 확인하는 태도를 보임…
      </p>
      <p className="fr-p">
        <span className="badge">최종본</span> 선생님이 고쳐서 마무리합니다
      </p>
    </div>
  </div>
)

const HANDOVER = (
  <div className="fr-two fr-arrow">
    <div className="fr-box">
      <div className="fr-box-t">한 해 동안 쌓인 것</div>
      <ul className="fr-list">
        <li>
          <Icon name="flow" size={14} /> 업무 · 처리 절차
        </li>
        <li>
          <Icon name="file" size={14} /> 학습한 공문
        </li>
        <li>
          <Icon name="calendar" size={14} /> 일정
        </li>
      </ul>
      <p className="fr-p muted">시간표 · AI 키 · 세특 글은 넘어가지 않습니다.</p>
    </div>
    <div className="fr-box fr-file">
      <Icon name="box" size={34} />
      <b>인수인계 파일 하나</b>
      <span className="muted small">다음 담당자는 이 파일을 불러와 그대로 이어받습니다</span>
    </div>
  </div>
)

const SCENES: { title: string; body: string; note?: string; art: JSX.Element }[] = [
  { title: '아침에 켜면 오늘이 보입니다', body: '지금 몇 교시인지, 오늘 할 일, 다가오는 기한, 오늘 급식을 첫 화면에서 봅니다.', note: '시간표 파일과 나이스 학교를 연결하면 채워집니다. 기한 알림은 [설정]에서 켭니다.', art: TODAY },
  { title: '이번 주 일정과 달력', body: '한 주 수업과 할 일을 요일마다 모아 보고, 달력에서는 일정 · 학사일정 · 업무 기한을 함께 봅니다.', art: CALENDAR },
  { title: '공문으로 1년 업무 흐름을 봅니다', body: '전임자에게 받은 공문 폴더나 공문 목록 엑셀을 넣으면 몇 월에 무슨 일을 하는지 [한 해 흐름] 에 정리되고, 매달 되풀이되는 일은 하나로 묶입니다. 새로 받은 공문은 할 일과 날짜가 있는 업무가 됩니다.', note: '1년 흐름과 빠른 정리는 AI 없이 됩니다. AI 를 쓸 때는 이름 · 연락처를 가명으로 바꿔 보냅니다.', art: LEARN },
  { title: '학교 문서를 한글 파일로', body: '제목과 내용만 적으면 계획서 · 회의록 · 안내문 초안을 한글 파일로 만듭니다. 우리 학교 양식을 넣으면 그 모양을 따릅니다.', note: 'AI 연결이 필요합니다. 빈칸 채우기는 AI 없이도 됩니다.', art: DOCS },
  { title: '담임 기록과 세특 작성', body: '명단 · 상담 · 출결을 한곳에 적고, 관찰 기록으로 세특 초안을 받아 다듬습니다.', note: '학생 명단과 글은 이 PC 에 저장됩니다. AI 초안을 받을 때는 이름을 가명으로 바꿔 보내고 답에서 되돌립니다.', art: HOMEROOM },
  { title: '업무를 넘길 때는 파일 하나로', body: '한 해 동안 정리한 업무 · 공문 · 일정을 [자료 · 인수인계] 에서 파일 하나로 내보낼 수 있습니다. 받은 사람은 불러오기만 하면 이어서 씁니다.', art: HANDOVER }
]

interface Props {
  /** 설정으로 넘어간다 */
  onSetup: () => void
  /** 처음이면 고르는 화면으로, 다시 보는 중이면 닫기 */
  onClose: () => void
  first: boolean
}

export default function Showcase({ onSetup, onClose, first }: Props): JSX.Element {
  const [at, setAt] = useState(0)
  const head = useRef<HTMLHeadingElement>(null)
  const last = at === SCENES.length - 1
  const s = SCENES[at]

  useEffect(() => head.current?.focus(), [at])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowRight') setAt((n) => Math.min(SCENES.length - 1, n + 1))
      else if (e.key === 'ArrowLeft') setAt((n) => Math.max(0, n - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="fr-inner fr-look">
      <div className="fr-top">
        <span className="badge">보기용 예시 — 저장되지 않습니다</span>
        <span className="muted small">
          {at + 1} / {SCENES.length}
        </span>
        <span className="spacer" />
        {!last && (
          <button type="button" className="btn btn-ghost" onClick={first ? onSetup : onClose}>
            {first ? '건너뛰고 설정' : '닫기'}
          </button>
        )}
      </div>
      <h1 ref={head} tabIndex={-1}>
        {s.title}
      </h1>
      <p className="fr-lead">{s.body}</p>
      <div className="fr-art">{s.art}</div>
      <p className="fr-note muted small">{s.note ?? ' '}</p>
      <div className="fr-foot">
        <button type="button" className="btn" onClick={() => (at ? setAt(at - 1) : onClose())} disabled={!at && !first}>
          이전
        </button>
        <span className="spacer" />
        {last && !first && (
          <button type="button" className="btn" onClick={onSetup}>
            처음 설정 열기
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => (last ? (first ? onSetup() : onClose()) : setAt(at + 1))}>
          {last ? (first ? '이제 설정하기' : '닫기') : '다음'}
        </button>
      </div>
    </div>
  )
}
