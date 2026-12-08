import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { ReactNode } from 'react'
import type { PageId } from '../App'
import type { NavPrefs } from '../lib/nav'
import { isShown, tabIdOf, visibleTabs, TABS } from '../lib/nav'
import type { TabId } from '../lib/nav'
import AskDock from './AskDock'
import Icon from './Icon'
import { OrbitMark } from './Brand'
import type { IconName } from './Icon'

/**
 * 새 화면 (설정 → 화면 구성 → 새 화면). 예전 화면과 같은 자료 · 같은 안쪽 화면을 쓰고, 바깥 틀만 다르다.
 *  - 위 탭: 오늘(위젯 판) · 이번 주(시간표 · 달력) · 내 업무(연간 업무 · 기한 · 워크플로우 · 가이드 · 도움자료 · 인수인계) · 담임(명단 · 상담 · 출결 · 학생부) · 세특 작성실
 *    탭 정의와 보이기는 lib/nav.ts (TABS · visibleTabs)
 *  - [＋ 만들기] 팝업: 담임, 자료 만들기 다섯 가지와 기록(메모장 · 일지)
 *  - 아래 떠 있는 물어보기 바: Enter 는 업무 도우미, 돋보기는 통합 검색 (Ctrl+K 로 커서가 온다)
 * 탭 밖의 화면(만들기 · 도우미 · 검색 · 설정)은 위에 [‹ 돌아가기] 를 달아 어디서 왔는지 돌아갈 수 있게 한다.
 */

interface MakeItem {
  page: PageId
  icon: IconName
  label: string
  desc: string
}

const MAKE: { title: string; items: MakeItem[]; always?: boolean }[] = [
  // 담임 탭을 꺼 둔 사람도 여기서는 늘 열 수 있다
  {
    title: '담임',
    always: true,
    items: [{ page: '담임', icon: 'class', label: '담임', desc: '학생 명단 · 상담 기록 · 출결 · 학생부 분석' }]
  },
  {
    title: '자료 만들기',
    items: [
      { page: '학습', icon: 'inbox', label: '문서로 업무 만들기', desc: '공문 · 계획서를 넣으면 업무로 정리' },
      { page: '문서작업실', icon: 'rocket', label: 'AI 문서 작업실', desc: '자료를 읽고 계획서를 한글 문서로 · 서식 붙임까지' },
      { page: '위원회', icon: 'doc', label: '학교 문서 만들기', desc: '한글 양식으로 계획서 · 회의록' },
      { page: '발표', icon: 'screen', label: '발표자료 만들기', desc: '연수 · 협의회 슬라이드' },
      { page: '진도계획', icon: 'bars', label: '교과진도 계획', desc: '학사일정으로 주별 진도표 · 평가 계획' },
      { page: '성취기준', icon: 'book', label: '성취기준 찾기', desc: '2022 개정 초 · 중 · 고 성취기준' },
      { page: 'OCR', icon: 'scan', label: '문서 스캔 · 정리', desc: '스캔 · 사진 속 표를 엑셀로' },
      { page: '변환', icon: 'file', label: 'PDF 변환', desc: '한글 · 오피스 · 사진을 한꺼번에 PDF 로' },
      { page: 'PDF편집', icon: 'edit', label: 'PDF 편집', desc: '합치기 · 쪽 정리 · 글 · 서명 · 가리기' },
      { page: '도구', icon: 'grid', label: '도구 모음', desc: '학교에서 자주 쓰는 사이트 · 도구' }
    ]
  },
  {
    title: '기록',
    items: [
      { page: '메신저', icon: 'chat', label: '메신저 정리', desc: '메신저 · 카톡 글에서 할 일 · 출결 뽑기' },
      { page: '메모장', icon: 'note', label: '자유 메모장', desc: '아무 메모나 적어 두기' },
      { page: '일지', icon: 'pen', label: '업무 일지', desc: '한 일 · 한 줄 기록' }
    ]
  }
]

const OTHER_LABEL: Partial<Record<PageId, string>> = { 도우미: '업무 도우미', 검색: '통합 검색', 설정: '설정' }

export function tabOf(page: PageId): TabId | null {
  return tabIdOf(page)
}

/** Ctrl+K — 물어보기 바로 커서를 옮긴다 */
export function focusAsk(): void {
  window.dispatchEvent(new Event('wd:focus-ask'))
}

interface Props {
  page: PageId
  onGo: (p: PageId) => void
  jobTitle: string
  schoolName: string
  navp: NavPrefs
  ocrBusy: boolean
  convertBusy: boolean
  chatBusy: boolean
  newTools: boolean
  feedback: string
  onLearn: () => void
  onFeedback: () => void
  children: ReactNode
}

/**
 * 아래로 내리면 아래 내용이 물 위로 떠오르듯 나타난다 — 처음 화면 밖에 있던 판(.card · 위젯)만.
 * 처음부터 보이는 것은 그대로 두고, 화면에 들어오면 아래에서 떠오르며 흐림이 걷힌다. 움직임 줄이기를 켠 PC 는 끈다.
 */
const SURF = '.card, .hw, .wk-day'

function useSurface(ref: RefObject<HTMLElement>, page: PageId): void {
  useEffect(() => {
    const root = ref.current
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          e.target.classList.add('surfaced')
          io.unobserve(e.target)
        }
      },
      { root, rootMargin: '0px 0px -6% 0px', threshold: 0.06 }
    )
    const scan = (): void => {
      const bottom = root.getBoundingClientRect().bottom
      root.querySelectorAll<HTMLElement>(SURF).forEach((el) => {
        if (el.classList.contains('surf') || el.parentElement?.closest('.surf')) return
        // 끌어 옮기는 판 · 편집 중인 위젯은 건드리지 않는다
        if (el.closest('.tb-board.editing')) return
        el.classList.add('surf')
        if (el.getBoundingClientRect().top < bottom - 8) el.classList.add('surfaced')
        else io.observe(el)
      })
    }
    scan()
    const mo = new MutationObserver(() => scan())
    mo.observe(root, { childList: true, subtree: true })
    return () => {
      io.disconnect()
      mo.disconnect()
    }
  }, [ref, page])
}

export default function NewShell(props: Props): JSX.Element {
  const { page, onGo, navp } = props
  const tab = tabOf(page)
  const [makeOpen, setMakeOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  useSurface(mainRef, page)
  const makeRef = useRef<HTMLDivElement>(null)
  const makeBtn = useRef<HTMLButtonElement>(null)
  /** 탭마다 마지막에 본 칸 · 탭 밖 화면에서 돌아갈 곳 */
  const lastSub = useRef<Partial<Record<TabId, PageId>>>({})
  const back = useRef<PageId>('홈')
  if (tab) {
    lastSub.current[tab] = page
    back.current = page
  }

  // 만들기 팝업: 바깥을 누르거나 Esc 면 닫고, 열면 첫 항목에 커서
  useEffect(() => {
    if (!makeOpen) return
    makeRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const onDown = (e: PointerEvent): void => {
      const t = e.target as Node
      if (makeRef.current?.contains(t) || makeBtn.current?.contains(t)) return
      setMakeOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      setMakeOpen(false)
      makeBtn.current?.focus()
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [makeOpen])

  const go = (p: PageId): void => {
    setMakeOpen(false)
    onGo(p)
  }

  const curTab = TABS.find((t) => t.id === tab)
  const subs = curTab ? curTab.subs.filter((s) => s.page === '홈' || isShown(navp, s.page)) : []
  const makeItem = MAKE.flatMap((g) => g.items).find((m) => m.page === page)
  const crumb = !tab ? (makeItem ? `만들기 › ${makeItem.label}` : OTHER_LABEL[page] ?? page) : ''
  const showAsk = page !== '도우미' && page !== '검색'

  return (
    <div className="nshell">
      <header className="ns-top">
        <div className="ns-brand">
          <span className="ns-logo" aria-hidden="true">
            <OrbitMark size={30} />
          </span>
          <span className="ns-brand-text">
            <b>{props.schoolName || '업무데스크 오르빗'}</b>
            <small>{props.jobTitle}</small>
          </span>
        </div>

        <nav className="ns-tabs" aria-label="화면">
          {visibleTabs(navp).map((t) => (
            <button
              key={t.id}
              data-page={t.subs[0].page}
              className={tab === t.id ? 'on' : ''}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => go(lastSub.current[t.id] ?? t.subs[0].page)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="ns-tools">
          <button
            ref={makeBtn}
            className={`ns-make ${makeOpen ? 'on' : ''}`}
            aria-haspopup="dialog"
            aria-expanded={makeOpen}
            onClick={() => setMakeOpen((v) => !v)}
          >
            <Icon name="plus" size={16} />
            만들기
            {(props.ocrBusy || props.convertBusy) && <i className="nav-busy" aria-label={props.ocrBusy ? '읽는 중' : '바꾸는 중'} />}
            {!props.ocrBusy && !props.convertBusy && props.newTools && <i className="nav-new" aria-label="새 도구" />}
          </button>
          <button className="ns-icon" onClick={props.onLearn} aria-label="따라 배우기 (F1)" title="따라 배우기 (F1)">
            <Icon name="cap" size={18} />
          </button>
          {props.feedback && (
            <button className="ns-icon" onClick={props.onFeedback} aria-label="의견 · 오류 보내기" title="의견 · 오류 보내기">
              <Icon name="chat" size={18} />
            </button>
          )}
          <button
            data-page="설정"
            className={`ns-icon ${page === '설정' ? 'on' : ''}`}
            onClick={() => go('설정')}
            aria-label="설정"
            title="설정"
          >
            <Icon name="sliders" size={18} />
          </button>
        </div>

        {makeOpen && (
          <div ref={makeRef} className="ns-pop" role="dialog" aria-label="만들기">
            {MAKE.map((g) => {
              const items = g.always ? g.items : g.items.filter((m) => isShown(navp, m.page))
              if (!items.length) return null
              return (
                <div key={g.title} className="ns-pop-group">
                  <div className="ns-pop-title">{g.title}</div>
                  <div className="ns-pop-grid">
                    {items.map((m) => (
                      <button key={m.page} data-page={m.page} className={`ns-pop-item ${page === m.page ? 'on' : ''}`} onClick={() => go(m.page)}>
                        <span className="ns-pop-ico">
                          <Icon name={m.icon} size={20} />
                          {m.page === 'OCR' && props.ocrBusy && <i className="nav-busy" aria-label="읽는 중" />}
                          {m.page === '변환' && props.convertBusy && <i className="nav-busy" aria-label="바꾸는 중" />}
                          {m.page === '도구' && props.newTools && <i className="nav-new" aria-label="새 도구" />}
                        </span>
                        <span className="ns-pop-text">
                          <b>{m.label}</b>
                          <small>{m.desc}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </header>

      {subs.length > 1 && (
        <div className="ns-subs" aria-label={`${curTab!.label} 안의 화면`}>
          {subs.map((s) => (
            <button key={s.page} data-page={s.page} className={page === s.page ? 'on' : ''} aria-current={page === s.page ? 'page' : undefined} onClick={() => go(s.page)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {!tab && (
        <div className="ns-crumb">
          <button className="ns-back" onClick={() => go(back.current)}>
            <Icon name="chevron" size={14} />
            돌아가기
          </button>
          <span>{crumb}</span>
        </div>
      )}

      <main ref={mainRef} className={`main ns-main ${page === '도우미' ? 'main-chat' : ''} ${showAsk ? 'has-ask' : ''}`}>
        {/* 화면이 바뀔 때마다 새로 그려 들어오는 움직임을 다시 튼다 (오늘 판은 위젯이 제 자리로 펼쳐지는 움직임이 따로 있다) */}
        <div key={page} className={`ns-page ${page === '홈' || page === '도우미' ? '' : 'ns-enter'}`}>
          {props.children}
        </div>
      </main>

      <AskDock page={page} onGo={onGo} jobTitle={props.jobTitle} />
    </div>
  )
}
