import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { ReactNode } from 'react'
import type { PageId } from '../App'
import type { NavPrefs } from '../lib/nav'
import { DATA_ITEM, isShown, tabIdOf, visibleTabs, TABS } from '../lib/nav'
import type { TabId } from '../lib/nav'
import AskDock from './AskDock'
import Icon from './Icon'
import { OrbitMark } from './Brand'
import UpBar from './UpBar'
import WorkTabBar from './WorkTabBar'
import { makeGroups } from '../lib/makeMenu'
import { isTaskPage, useWorkTabs } from '../lib/workTabs'

/**
 * 새 화면 (설정 → 화면 구성 → 새 화면). 예전 화면과 같은 자료 · 같은 안쪽 화면을 쓰고, 바깥 틀만 다르다.
 *  - 위 탭: 오늘(위젯 판) · 이번 주(시간표 · 달력) · 내 업무(업무 · 한 해 흐름 · 기한 · 참고 자료) · 담임(명단 · 상담 · 출결 · 학생부) · 세특 작성실
 *    탭 정의와 보이기는 lib/nav.ts (TABS · visibleTabs)
 *  - [＋ 만들기] 팝업: 문서 · 파일 도구 · 기록. 담임은 탭을 꺼 둔 사람에게만 (lib/makeMenu.ts)
 *  - 오른쪽 위: 따라 배우기 · 의견 · 자료 · 인수인계 · 설정
 *  - 아래 떠 있는 물어보기 바: Enter 는 업무 도우미, 돋보기는 통합 검색 (Ctrl+K 로 커서가 온다). 본문은 바 위에서 끝나 입력칸을 가리지 않는다
 * 탭 밖의 화면(만들기 · 도우미 · 검색 · 설정)은 위에 [‹ 돌아가기] 를 달아 어디서 왔는지 돌아갈 수 있게 한다.
 */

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
  /** 아래 작업 탭 — 닫기 · 하는 중인 탭 표시 */
  onCloseTask: (p: PageId) => void
  taskBusy: (p: PageId) => boolean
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
  // 담임 탭을 꺼 둔 사람이 만들기에서 담임을 열면 탭 밖 화면으로 본다
  const own = tabOf(page)
  const tab = visibleTabs(navp).some((t) => t.id === own) ? own : null
  const [makeOpen, setMakeOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  useSurface(mainRef, page)
  const makeRef = useRef<HTMLDivElement>(null)
  const makeBtn = useRef<HTMLButtonElement>(null)
  /** 탭마다 마지막에 본 칸 */
  const lastSub = useRef<Partial<Record<TabId, PageId>>>({})
  if (tab) lastSub.current[tab] = page
  const hasTasks = useWorkTabs().length > 0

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
  const showAsk = page !== '도우미' && page !== '검색'

  return (
    <div className={`nshell ${hasTasks ? 'has-wt' : ''}`}>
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
              onClick={() => go(lastSub.current[t.id] ?? (t.subs.find((s) => isShown(navp, s.page)) ?? t.subs[0]).page)}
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
          <button className="ns-icon ns-named wide" onClick={props.onLearn} aria-label="따라 배우기 (F1)" title="따라 배우기 (F1)">
            <Icon name="cap" size={18} />
            <span>따라 배우기</span>
          </button>
          {props.feedback && (
            <button className="ns-icon ns-named wide" onClick={props.onFeedback} aria-label="의견 · 오류 보내기" title="의견 · 오류 보내기">
              <Icon name="chat" size={18} />
              <span>의견</span>
            </button>
          )}
          {!showAsk && page !== '검색' && (
            <button className="ns-icon" onClick={() => go('검색')} aria-label="통합 검색" title="통합 검색">
              <Icon name="search" size={18} />
            </button>
          )}
          {isShown(navp, '데이터') && (
            <button data-page="데이터" className={`ns-icon ns-named ns-data ${page === '데이터' ? 'on' : ''}`} onClick={() => go('데이터')} aria-label={DATA_ITEM.label} title={DATA_ITEM.label}>
              <Icon name={DATA_ITEM.icon} size={18} />
              <span>{DATA_ITEM.label}</span>
            </button>
          )}
          <button
            data-page="설정"
            className={`ns-icon ns-named ${page === '설정' ? 'on' : ''}`}
            onClick={() => go('설정')}
            aria-label="설정"
            title="설정"
          >
            <Icon name="sliders" size={18} />
            <span>설정</span>
          </button>
        </div>

        {makeOpen && (
          <div ref={makeRef} className="ns-pop" role="dialog" aria-label="만들기">
            <button className="link" style={{ margin: '0 0 6px auto', display: 'block' }} onClick={() => go('만들기')}>
              만들기 화면에서 모두 보기 ›
            </button>
            {makeGroups(navp).map((g) => (
                <div key={g.title} className="ns-pop-group">
                  <div className="ns-pop-title">{g.title}</div>
                  <div className="ns-pop-grid">
                    {g.items.map((m) => (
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
            ))}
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
      {/* 탭 밖 화면 — 한 칸 위(윗자리)로 가는 단추와 길 표시줄. 위 탭 화면은 탭과 칸이 그 일을 한다 */}
      {!tab && <UpBar page={page} onGo={go} />}

      <main ref={mainRef} className={`main ns-main ${page === '도우미' ? 'main-chat' : ''} ${showAsk ? 'has-ask' : ''}`}>
        {/* 여기에 key 를 달면 뒤에 살려 둔 작업 탭까지 새로 만들어져 하던 것이 사라진다 — 화면마다 새로 그리는 것은 App 의 PageGuard 가 한다 */}
        <div className={`ns-page ${page === '홈' || isTaskPage(page) ? '' : 'ns-enter'}`}>
          {props.children}
        </div>
      </main>
      <WorkTabBar page={page} onGo={go} onClose={props.onCloseTask} busy={props.taskBusy} />

      <AskDock page={page} onGo={onGo} jobTitle={props.jobTitle} />
    </div>
  )
}
