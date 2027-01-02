import { Fragment, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { UpdateInfo } from '../shared/types'
import { ConfirmProvider, useConfirm } from './lib/confirm'
import BundleViewer from './components/BundleViewer'
import { ToastProvider } from './lib/toast'
import Home from './pages/Home'
import Roadmap from './pages/Roadmap'
import CalendarPage from './pages/CalendarPage'
import Search from './pages/Search'
import LearnBanner from './components/LearnBanner'
import UpdateNotice, { alreadySeen, markSeen, phaseOf } from './components/UpdateNotice'
import Icon from './components/Icon'
import TourHost from './components/Tour'
import NewShell, { focusAsk } from './components/NewShell'
import Week from './pages/Week'
import { OrbitMark } from './components/Brand'
import TodayBoard from './components/TodayBoard'
import { AppGuard, PageGuard } from './components/ErrorBoundary'
import { AI_ITEM, DATA_ITEM, isShown, pageOf, requestMenuEdit, sidebarNav, useNavPrefs } from './lib/nav'
import { setUiPrefs, useUiPrefs } from './lib/theme'
import { hasUnseenNew, loadCatalog, useCatalog } from './lib/catalog'
import { openFeedback } from './lib/feedback'
import { focusSearch } from './pages/Search'
import { setOcrNotifier, useOcrTabs } from './lib/ocrStore'
import { setBatchNotifier, useBatch } from './lib/batchStore'
import { setConvertNotifier, useConvert } from './lib/convertStore'
import { newChat, useChats } from './lib/chatStore'
import { eventsChanged } from './lib/events'
import { useToast } from './lib/toast'
import { PaneActive } from './lib/pane'
import { parentOf } from './lib/navTree'
import { requestRef, requestRoadmap } from './lib/roadmapNav'
import { closeWorkTab, isTaskPage, openWorkTab, useWorkTabs, TASKS } from './lib/workTabs'
import { useSetupEpoch, useSetupView } from './lib/setup'
import SetupCard from './components/SetupCard'
import HandoverCard from './components/HandoverCard'
import UpBar from './components/UpBar'
import WorkTabBar from './components/WorkTabBar'

/*
 * 자주 쓰지 않는 화면은 열 때 불러온다(3.8.0~) — 켜지는 시간을 줄이려고.
 * 첫 화면(홈 · 이번 주 · 달력)과 다른 곳에서 함께 쓰는 화면(로드맵 · 검색)은 처음부터 싣는다.
 * 켠 뒤 한가할 때 자주 쓰는 것부터 미리 받아 두어, 처음 열 때도 기다리지 않게 한다.
 */
const FirstRun = lazy(() => import('./pages/FirstRun'))
const Learn = lazy(() => import('./pages/Learn'))
const Chat = lazy(() => import('./pages/Chat'))
const Committee = lazy(() => import('./pages/Committee'))
const References = lazy(() => import('./pages/References'))
const YearFlow = lazy(() => import('./pages/YearFlow'))
const Timetable = lazy(() => import('./pages/Timetable'))
const Slides = lazy(() => import('./pages/Slides'))
const Deadlines = lazy(() => import('./pages/Deadlines'))
const Journal = lazy(() => import('./pages/Journal'))
const Data = lazy(() => import('./pages/Data'))
const Settings = lazy(() => import('./pages/Settings'))
const Tools = lazy(() => import('./pages/Tools'))
const Memos = lazy(() => import('./pages/Memos'))
const Seteuk = lazy(() => import('./pages/Seteuk'))
const Ocr = lazy(() => import('./pages/Ocr'))
import ScrollTop from './components/ScrollTop'
import { listenRaster } from './lib/pdfRaster'
import CopiesNotice from './components/CopiesNotice'
import { requestSettingsSection } from './lib/settingsNav'
const Convert = lazy(() => import('./pages/Convert'))
const PdfEdit = lazy(() => import('./pages/PdfEdit'))
const Messenger = lazy(() => import('./pages/Messenger'))
const Homeroom = lazy(() => import('./pages/Homeroom'))
const Standards = lazy(() => import('./pages/Standards'))
const MakeHub = lazy(() => import('./pages/MakeHub'))
const CoursePlan = lazy(() => import('./pages/CoursePlan'))
const Pumui = lazy(() => import('./pages/Pumui'))
const WARM = [() => import('./pages/Seteuk'), () => import('./pages/Chat'), () => import('./pages/Settings'), () => import('./pages/Homeroom'), () => import('./pages/Messenger')]
function warmPages(): void {
  const idle = (cb: () => void): void => {
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(cb, { timeout: 4000 })
    else setTimeout(cb, 1500)
  }
  setTimeout(() => WARM.forEach((f, i) => setTimeout(() => idle(() => void f().catch(() => undefined)), i * 400)), 3000)
}

const PageLoading = (): JSX.Element => (
  <div className="page-loading" role="status" aria-live="polite">
    <span className="page-loading-dot" />
    화면을 여는 중…
  </div>
)

export type PageId =
  | '홈'
  | '달력'
  | '시간표'
  | '로드맵'
  /** 3.9.6~ '워크플로우' · '가이드' 는 업무 화면('로드맵') 안으로 — 이 이름으로 와도 그 화면이 열린다(nav.ts pageOf) */
  | '워크플로우'
  | '가이드'
  /** 3.9.9~ '참고자료' 안으로 */
  | '도움자료'
  | '참고자료'
  | '한해흐름'
  | '학습'
  | '검색'
  | '도우미'
  | '위원회'
  | '발표'
  /** 3.8.6~ 학교 문서 만들기('위원회')와 합침 — 이 이름으로 와도 그 화면이 열린다(nav.ts pageOf) */
  | '문서작업실'
  | '기한'
  | '일지'
  | '데이터'
  | '설정'
  | '도구'
  | '메모장'
  | 'OCR'
  | '변환'
  | 'PDF편집'
  | '메신저'
  | '출결'
  | '담임'
  | '이번주'
  | '세특'
  | '성취기준'
  | '진도계획'
  | '품의'
  /** 3.9.0~ 문서 · 파일 도구 · 기록 화면들의 윗자리 (pages/MakeHub) */
  | '만들기'

function Shell(): JSX.Element {
  const ui = useUiPrefs()
  const navp = useNavPrefs()
  const cat = useCatalog()
  const toast = useToast()
  // 다른 화면에 있어도 읽는 중 · 답을 받는 중이면 메뉴에 표시한다
  const batchBusy = useBatch().busy
  const ocrBusy = useOcrTabs().tabs.some((t) => t.busy) || batchBusy
  const convertBusy = useConvert().busy
  const chatBusy = Object.keys(useChats().live).length > 0
  // 자주 쓰는 화면을 켠 뒤 한가할 때 미리 받아 둔다
  useEffect(() => warmPages(), [])
  // 학교 서버의 학사일정이 바뀌면 달력 · 오늘 할 일을 다시 그린다
  useEffect(() => window.api.neis.onSchool(eventsChanged), [])
  // ChatGPT · Claude 구독으로 PDF 를 보낼 때 쪽 그림을 그려 준다
  useEffect(() => listenRaster(), [])
  // 스캔 문서 → 엑셀 화면 밖에서 읽기가 끝나면 알린다
  useEffect(() => {
    setOcrNotifier((message, ok) => toast(message, ok ? 'ok' : 'err'))
    setBatchNotifier((message, ok) => toast(message, ok ? 'ok' : 'err'))
    setConvertNotifier((message, ok) => toast(message, ok ? 'ok' : 'err'))
    return () => {
      setOcrNotifier(null)
      setBatchNotifier(null)
      setConvertNotifier(null)
    }
  }, [toast])
  // 창에 파일을 떨어뜨려도 프로그램이 그 파일로 넘어가지 않게 (받는 곳은 data-drop 이 붙은 화면만).
  // 3.6.5 전에는 모든 끌기에 dropEffect='none' 을 걸어 달력 일정 끌어 옮기기가 놓이지 않았다
  useEffect(() => {
    const guard = (e: DragEvent): void => {
      // 화면 안의 끌기(달력 일정 옮기기 등)는 막지 않는다 — 바깥에서 끌어 온 파일만
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('[data-drop]')) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', guard)
    window.addEventListener('drop', guard)
    return () => {
      window.removeEventListener('dragover', guard)
      window.removeEventListener('drop', guard)
    }
  }, [])
  /** 따라 배우기 목록을 열었는지, 지금 어느 화면을 배우는 중인지 */
  const [learnHub, setLearnHub] = useState(false)
  const [learning, setLearning] = useState<PageId | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [jobTitle, setJobTitle] = useState('')
  /** 처음 설정 · 둘러보기 — 떠 있는 동안 뒤 화면의 단축키를 받지 않는다 */
  const setupView = useSetupView()
  const setupEpoch = useSetupEpoch()
  const blocked = !jobTitle || !!setupView
  const [schoolName, setSchoolName] = useState('')
  const [page, setPageRaw] = useState<PageId>('홈')
  const ask = useConfirm()
  const tasks = useWorkTabs()
  const toastRef = useRef(toast)
  toastRef.current = toast
  /** 지금 하는 중인 작업 화면 — 닫거나 밀어내면 안 된다 */
  const busyRef = useRef<(p: PageId) => boolean>(() => false)
  busyRef.current = (p) => (p === 'OCR' ? ocrBusy : p === '변환' ? convertBusy : p === '도우미' ? chatBusy : false)
  // 합친 화면(AI 문서 작업실 → 학교 문서 만들기)으로 옛 이름이 와도 새 화면을 연다 (3.8.6~)
  // 작업 화면이면 아래에 작업 탭이 생긴다 (3.9.0~)
  const setPage = useCallback((p: PageId): void => {
    const to = pageOf(p)
    // 옛 메뉴로 왔으면 어디로 옮겼는지 한 번 알린다
    if (p === '워크플로우') requestRoadmap({ note: '[워크플로우] 는 업무 안으로 옮겼습니다. 업무를 열어 [흐름도] 를 누르면 단계대로 그려지고, 그려 둔 것은 [참고 자료 → 흐름도] 에 모두 있습니다.' })
    if (p === '가이드') requestRoadmap({ note: '[업무 가이드] 에 적어 둔 요령과 본문은 업무마다 들어 있습니다. 업무를 누르면 아래 [내 요령] 에서 보고 고칩니다.' })
    if (p === '도움자료') requestRef({ view: '도움자료' })
    const r = openWorkTab(to, (x) => busyRef.current(x))
    // 탭이 여덟을 넘으면 오래 안 쓴 것부터 닫는데, 조용히 사라지면 작업을 잃은 줄 알므로 알린다
    if (r.dropped.length) toastRef.current(`열어 둔 작업이 많아 오래 안 쓴 「${r.dropped.map((d) => TASKS[d]?.label ?? d).join('」 「')}」 탭을 닫았습니다.`, 'ok')
    else if (r.first && !window.localStorage.getItem('wd_wt_hint')) {
      try {
        window.localStorage.setItem('wd_wt_hint', '1')
      } catch {
        // 이번 실행 동안만
      }
      toastRef.current('작업 화면은 아래 탭에 남습니다. 다른 화면에 다녀와도 하던 것이 그대로예요.', 'ok')
    }
    setPageRaw(to)
  }, [])
  /** 한 칸 위(윗자리)로 — 방금 있던 곳이 아니라 화면 구조의 위 (lib/navTree.ts) */
  const goUp = useCallback((): void => {
    // 화면 안에서 한 단계 들어가 있으면(업무 하나를 펼침) 그 화면이 먼저 받아 한 칸 나온다
    if (!window.dispatchEvent(new Event('wd:back', { cancelable: true }))) return
    setPageRaw((cur) => parentOf(cur) ?? cur)
  }, [])
  /** 작업 탭 닫기 — 뒤에 살려 둔 화면이 사라지니 한 번 묻는다. 지금 보는 탭이면 윗자리로 */
  const closeTask = useCallback(
    async (p: PageId): Promise<void> => {
      const ok = await ask({
        title: `「${TASKS[p]?.label ?? p}」 작업을 닫을까요?`,
        body: busyRef.current(p) ? '지금 하는 중입니다. 닫아도 하던 일은 끝까지 진행되지만, 화면에 적어 둔 것은 사라집니다.' : '화면에 적어 두거나 만들던 것이 사라집니다. 저장해 둔 자료는 그대로 있습니다.',
        okText: '닫기'
      })
      if (!ok) return
      closeWorkTab(p)
      setPageRaw((cur) => (cur === p ? (parentOf(p) ?? '홈') : cur))
    },
    [ask]
  )
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateHidden, setUpdateHidden] = useState(false)
  /** 무엇이 달라졌는지 보여 주는 팝업. 한 버전에 한 번만 뜬다. */
  const [updatePopup, setUpdatePopup] = useState(false)
  /** null이면 아직 안 받는 중, 숫자면 진행률, 'done'이면 받아 놓은 상태 */
  const [dlProgress, setDlProgress] = useState<number | 'done' | null>(null)
  const [dlError, setDlError] = useState('')
  /**
   * 다 받았는지를 곧바로 알 수 있게 따로 쥐고 있는다.
   * 상태(dlProgress)는 다음 그리기 때에야 바뀌므로, 그 사이에 늦게 도착한
   * 오류 신호가 "다 받음" 을 덮어쓰지 못하게 막는 데 쓴다.
   */
  const dlDone = useRef(false)

  const reloadProfile = useCallback(async () => {
    const [job, school] = await Promise.all([
      window.api.setting.get('job_title'),
      window.api.setting.get('school_name')
    ])
    setJobTitle(job)
    setSchoolName(school)
  }, [])

  useEffect(() => {
    void (async () => {
      await reloadProfile()
      setVersion(await window.api.appVersion())
      setLoaded(true)
    })()
    // 도구 모음 · 받은 테마 목록 (3시간 안에 받았으면 이 PC 에 둔 것)
    void loadCatalog()
  }, [reloadProfile])

  // 새 버전 확인. 실패해도 화면에 아무 것도 띄우지 않는다.
  // 학교망에서 막히는 일이 있어서, 못 물어본 것과 최신인 것을 구분해 보여 주지 않는다.
  useEffect(() => {
    void (async () => {
      const info = await window.api.update.check()
      if (!info.available) return
      setUpdate(info)
      // 이미 닫아 본 버전이면 위쪽 띠만 남기고 팝업은 띄우지 않는다.
      if (!alreadySeen(info.latest)) setUpdatePopup(true)
    })()
  }, [])

  useEffect(() => {
    // 한 번 "다 받음" 이 되면 뒤늦게 온 진행률이나 오류로 되돌리지 않는다.
    // 되돌리면 [다시 시작하고 설치] 가 사라져 설치할 길이 없어진다.
    const offProgress = window.api.update.onProgress((p) =>
      setDlProgress((prev) => (prev === 'done' ? prev : p))
    )
    const offDone = window.api.update.onDownloaded(() => {
      dlDone.current = true
      setDlProgress('done')
    })
    const offError = window.api.update.onError((msg) => {
      if (dlDone.current) return
      setDlError(msg)
      setDlProgress(null)
    })
    return () => {
      offProgress()
      offDone()
      offError()
    }
  }, [])

  /**
   * 새 버전을 받는다. 팝업과 위쪽 띠가 함께 쓴다.
   *
   * 받기가 끝나야 돌아오므로, ok 면 update:downloaded 신호를 기다리지 않고
   * 바로 "다 받음" 으로 바꾼다. 예전에는 그 신호 하나만 믿었는데, 그것을
   * 놓치면 100% 에서 멈춘 채 [다시 시작하고 설치] 가 끝내 뜨지 않았다.
   */
  const startDownload = useCallback(async (): Promise<void> => {
    dlDone.current = false
    setDlError('')
    setDlProgress(0)
    const res = await window.api.update.download()
    if (res.ok) {
      dlDone.current = true
      setDlProgress('done')
    } else {
      setDlError(res.error ?? '받지 못했습니다.')
      setDlProgress(null)
    }
  }, [])

  // 윈도우 기한 알림을 눌렀을 때 — 그 업무(또는 달력 · 기한)를 연다
  useEffect(
    () =>
      window.api.onNotifyOpen((t) => {
        if (t.task) requestRoadmap({ ids: [t.task] })
        setPage(t.page)
      }),
    [setPage]
  )

  // 뒤로 가기: Alt+← · 마우스 뒤로 단추 → 방금 있던 곳이 아니라 한 칸 위로 (3.9.0~)
  useEffect(() => {
    if (blocked) return
    const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    const onKey = (e: KeyboardEvent): void => {
      const back = (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowLeft') || e.key === 'BrowserBack'
      if (!back || (typing(e.target) && e.key === 'ArrowLeft')) return
      e.preventDefault()
      goUp()
    }
    const onMouse = (e: MouseEvent): void => {
      if (e.button !== 3) return
      e.preventDefault()
      goUp()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [goUp, blocked])

  // Ctrl+K 는 어디서든 통합 검색, F1 은 지금 화면 따라 배우기
  useEffect(() => {
    if (blocked) return
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        // 새 화면에서는 아래 물어보기 바로 (도우미 · 검색 화면에는 바가 없으니 검색으로)
        if (ui.shell === 'new' && page !== '도우미' && page !== '검색') {
          focusAsk()
          return
        }
        setPage('검색')
        // 이미 검색 화면이어도 찾을 낱말 칸으로 커서를 옮긴다
        window.setTimeout(focusSearch, 0)
      } else if (e.key === 'F1') {
        e.preventDefault()
        setLearnHub(false)
        setLearning(page)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page, ui.shell, blocked])

  if (!loaded) return <div className="onboard muted">불러오는 중…</div>

  const firstRun = (
    <Suspense fallback={<PageLoading />}>
      <FirstRun first={!jobTitle} onProfile={reloadProfile} onGo={setPage} />
    </Suspense>
  )
  // 업무명이 없으면 처음 설치한 것 — 고르는 화면부터. 업무명이 있는 사람에게는 부르지 않는 한 뜨지 않는다
  if (!jobTitle) return firstRun
  /** 처음 설정 · 둘러보기를 다시 열면 뒤 화면은 닫지 않고 숨긴다 (하던 작업 탭이 그대로 남게) */
  const withSetup = (shell: JSX.Element): JSX.Element => (
    <>
      <div style={{ display: setupView ? 'none' : 'contents' }}>{shell}</div>
      {setupView && firstRun}
    </>
  )

  const collapsed = ui.navCollapsed
  /** 접힌 메뉴에서는 이름이 안 보이므로 마우스를 올리면 뜨게 한다 */
  const tip = (label: string): string | undefined => (collapsed ? label : undefined)
  const newTools = hasUnseenNew(cat.catalog.tools)
  /** 바로가기 — 도구 모음에서 고정한 것은 지금 목록의 이름 · 주소를 따른다 */
  const links = navp.links.map((l) => {
    const t = l.tool ? cat.catalog.tools.find((x) => x.id === l.tool) : undefined
    return t ? { ...l, name: t.name, url: t.url, icon: t.icon || l.icon } : l
  })

  const banners = (
    <>
      {/* 학습이 도는 동안 어느 화면에 있든 붙어 있는 띠 */}
      <LearnBanner page={page} onGo={setPage} />

      {update && !updateHidden && (
        <div className="update-bar">
          <span className="update-dot" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>새 버전 {update.latest} 이 나왔습니다.</b>{' '}
            <span className="muted small">지금 쓰는 버전은 {update.current} 입니다.</span>
            <div className="small muted" style={{ marginTop: 2 }}>
              업데이트해도 정리해 둔 업무·공문·기한은 그대로 남습니다.
              {!update.canAutoInstall && ' 무설치(Portable)로 쓰고 계셔서 직접 받아 바꿔야 합니다.'}
            </div>
          </div>
          {/* 받아 놓은 뒤 */}
          {phaseOf(dlProgress) === '다 받음' && (
            <>
              <span className="small muted">끌 때 설치됩니다</span>
              <button
                className="btn btn-sm btn-primary"
                onClick={() => void window.api.update.install()}
              >
                다시 시작하고 설치
              </button>
            </>
          )}

          {/* 받는 중 · 확인 중 */}
          {(phaseOf(dlProgress) === '받는 중' || phaseOf(dlProgress) === '확인 중') && (
            <div className="update-bar-progress">
              <span className="small">
                {phaseOf(dlProgress) === '받는 중'
                  ? `받는 중… ${dlProgress as number}%`
                  : '받은 파일 확인 중…'}
              </span>
              <div className="progress">
                <div style={{ width: `${Math.min(100, dlProgress as number)}%` }} />
              </div>
            </div>
          )}

          {/* 아직 시작 안 함 */}
          {dlProgress === null && (
            <>
              {update.canAutoInstall && (
                <button className="btn btn-sm btn-primary" onClick={() => void startDownload()}>
                  지금 받아서 설치
                </button>
              )}
              <button
                className={`btn btn-sm ${update.canAutoInstall ? '' : 'btn-primary'}`}
                onClick={() => void window.api.shell.open(update.url)}
              >
                받으러 가기
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setUpdatePopup(true)}>
                무엇이 달라졌나
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setUpdateHidden(true)}>
                나중에
              </button>
            </>
          )}

          {dlError && (
            <div className="small" style={{ flexBasis: '100%', color: 'var(--danger)' }}>
              {dlError} — [받으러 가기]로 직접 내려받아 설치해 주세요.
            </div>
          )}
        </div>
      )}
    </>
  )

  /** 화면 하나를 그린다 — 지금 보는 화면과, 작업 탭으로 뒤에 살려 둔 화면이 같이 쓴다 */
  const renderPage = (id: PageId): JSX.Element => (
    <>
      {id === '홈' && <SetupCard />}
      {id === '홈' && <HandoverCard onGo={setPage} />}
      {id === '홈' && (ui.shell === 'new' ? <TodayBoard jobTitle={jobTitle} onGo={setPage} /> : <Home jobTitle={jobTitle} onGo={setPage} />)}
      {id === '달력' && <CalendarPage onGo={setPage} />}
      {id === '시간표' && <Timetable onGo={setPage} />}
      {id === '로드맵' && <Roadmap onGo={setPage} />}
      {id === '한해흐름' && <YearFlow onGo={setPage} />}
      {id === '참고자료' && <References onGo={setPage} />}
      {id === '검색' && <Search jobTitle={jobTitle} onGo={setPage} />}
      {id === '도우미' && <Chat jobTitle={jobTitle} onGo={setPage} />}
      {id === '학습' && <Learn jobTitle={jobTitle} onGo={setPage} />}
      {id === '위원회' && <Committee onGo={setPage} />}
      {id === '발표' && <Slides onGo={setPage} />}
      {id === '기한' && <Deadlines onGo={setPage} />}
      {id === '일지' && <Journal />}
      {id === '데이터' && <Data onChanged={reloadProfile} />}
      {id === '설정' && <Settings onProfileChanged={reloadProfile} />}
      {id === '도구' && <Tools />}
      {id === '메모장' && <Memos onGo={setPage} />}
      {id === 'OCR' && <Ocr onGo={setPage} />}
      {id === '변환' && <Convert />}
      {id === 'PDF편집' && <PdfEdit />}
      {id === '메신저' && <Messenger onGo={setPage} />}
      {/* 출결 은 담임 안의 칸으로 옮겼다 — 옛 링크 · 위젯이 '출결' 로 와도 출결 칸이 열린다 */}
      {id === '담임' && <Homeroom onGo={setPage} />}
      {id === '출결' && <Homeroom onGo={setPage} initial="출결" />}
      {id === '이번주' && <Week onGo={setPage} />}
      {id === '세특' && <Seteuk onGo={setPage} />}
      {id === '성취기준' && <Standards onGo={setPage} />}
      {id === '진도계획' && <CoursePlan onGo={setPage} />}
      {id === '품의' && <Pumui />}
      
      {id === '만들기' && <MakeHub onGo={setPage} />}
    </>
  )

  /*
   * 작업 탭(아래)이 된 화면은 뒤에서 살려 둔다 — 다른 화면에 다녀와도 쓰던 것이 그대로. 안 보이는 것은 숨기고(inert) 글쇠를 받지 않게 한다.
   * 탭이 아닌 화면은 예전처럼 볼 때만 그린다.
   */
  const pages = (
    <>
      {!isTaskPage(page) && (
        <PageGuard key={`${setupEpoch}:${page}`} page={page} onHome={() => setPage('홈')}>
          <Suspense fallback={<PageLoading />}>{renderPage(page)}</Suspense>
        </PageGuard>
      )}
      {tasks.map((t) => (
        <Fragment key={t}>
          <div className="wt-pane" hidden={t !== page} {...(t !== page ? { inert: '' as unknown as boolean } : {})}>
            <PaneActive.Provider value={t === page}>
              <PageGuard page={t} onHome={() => setPage('홈')}>
                <Suspense fallback={t === page ? <PageLoading /> : null}>{renderPage(t)}</Suspense>
              </PageGuard>
            </PaneActive.Provider>
          </div>
        </Fragment>
      ))}
      {/* 탭에서 닫은 작업 화면을 아직 보고 있는 틈(닫는 순간)에는 그냥 그린다 */}
      {isTaskPage(page) && !tasks.includes(page) && (
        <PageGuard page={page} onHome={() => setPage('홈')}>
          <Suspense fallback={<PageLoading />}>{renderPage(page)}</Suspense>
        </PageGuard>
      )}
    </>
  )

  const overlays = (
    <>
      <ScrollTop />
      <BundleViewer onGo={setPage} />
      <TourHost
        page={page}
        onGo={setPage}
        hub={learnHub}
        onHub={setLearnHub}
        running={learning}
        onRun={setLearning}
      />

      {/* 구독 프로그램 사본이 정해 둔 크기를 넘으면 (3.9.16~) */}
      <CopiesNotice
        onGo={() => {
          requestSettingsSection('ai')
          setPage('설정')
        }}
      />

      {/* 새 버전이 나오면 무엇이 달라졌는지 먼저 보여 준다 */}
      {update && updatePopup && (
        <UpdateNotice
          info={update}
          progress={dlProgress}
          error={dlError}
          onDownload={() => void startDownload()}
          onInstall={() => void window.api.update.install()}
          onOpenPage={() => void window.api.shell.open(update.url)}
          onLater={() => {
            markSeen(update.latest)
            setUpdatePopup(false)
          }}
          onClose={() => {
            markSeen(update.latest)
            setUpdatePopup(false)
          }}
        />
      )}
    </>
  )

  if (ui.shell === 'new') {
    return withSetup(
      <>
        <NewShell
          page={page}
          onGo={setPage}
          jobTitle={jobTitle}
          schoolName={schoolName}
          navp={navp}
          ocrBusy={ocrBusy}
          convertBusy={convertBusy}
          chatBusy={chatBusy}
          newTools={newTools}
          feedback={cat.catalog.feedback ?? ''}
          onLearn={() => setLearnHub(true)}
          onFeedback={() => void openFeedback(cat.catalog.feedback)}
          onCloseTask={(p) => void closeTask(p)}
          taskBusy={(p) => busyRef.current(p)}
        >
          {banners}
          {pages}
        </NewShell>
        {overlays}
      </>
    )
  }

  return withSetup(
    <div className={`shell ${collapsed ? 'nav-collapsed' : ''}`}>
      <nav className="sidebar" aria-label="메뉴">
        <div className="side-brand">
          <OrbitMark size={26} />
          <span className="side-label side-brand-text">
            <b>업무데스크 오르빗</b>
            <small>HSOrbit</small>
          </span>
        </div>
        {isShown(navp, AI_ITEM.id) && (
          <button
            className={`side-ai ${page === AI_ITEM.id ? 'active' : ''}`}
            onClick={() => {
              // 누를 때마다 새 대화로 — 지난 대화는 대화 목록에서 다시 연다
              newChat()
              setPage(AI_ITEM.id)
            }}
            title={tip(AI_ITEM.label)}
          >
            <span className="side-ai-ico">
              <Icon name="spark" size={20} />
              {chatBusy && <i className="nav-busy" aria-label="답을 받는 중" />}
            </span>
            <span className="side-label">업무 도우미</span>
          </button>
        )}

        <div className="side-dock">
          <div className="side-scroll">
            {sidebarNav(navp).map((group) => (
              <div className="nav-group" key={group.section}>
                <div className="nav-section">{group.section}</div>
                {group.items.map((n) => (
                  <button
                    key={n.id}
                    data-page={n.id}
                    className={`nav-btn ${page === n.id ? 'active' : ''}`}
                    onClick={() => setPage(n.id)}
                    title={tip(n.id === '도구' && newTools ? `${n.label} · 새 도구` : n.label)}
                  >
                    <span className="nav-icon">
                      <Icon name={n.icon} />
                      {n.id === '도구' && newTools && <i className="nav-new" aria-label="새 도구" />}
                      {n.id === 'OCR' && ocrBusy && <i className="nav-busy" aria-label="읽는 중" />}
                      {n.id === '변환' && convertBusy && <i className="nav-busy" aria-label="바꾸는 중" />}
                    </span>
                    <span className="side-label">{n.label}</span>
                  </button>
                ))}
              </div>
            ))}

            {links.length > 0 && (
              <div className="nav-group">
                <div className="nav-section">바로가기</div>
                {links.map((l) => (
                  <button
                    key={l.id}
                    className="nav-btn side-link"
                    onClick={() => void window.api.shell.open(l.url)}
                    title={collapsed ? `${l.name} ↗` : l.url}
                  >
                    <span className="nav-icon">
                      <Icon name="link" />
                    </span>
                    <span className="side-label">{l.name}</span>
                    <span className="side-label side-out">
                      <Icon name="out" size={13} />
                    </span>
                  </button>
                ))}
              </div>
            )}

            <button
              className="side-edit"
              onClick={() => {
                setPage('설정')
                requestMenuEdit()
              }}
              title={tip('메뉴 편집')}
            >
              <span className="nav-icon">
                <Icon name="sliders" size={15} />
              </span>
              <span className="side-label">메뉴 편집</span>
            </button>
          </div>

          <div className="sidebar-foot">
            <button className="nav-btn side-learn" onClick={() => setLearnHub(true)} title={tip('따라 배우기 (F1)')}>
              <span className="nav-icon">
                <Icon name="cap" />
              </span>
              <span className="side-label">따라 배우기</span>
            </button>
            {/* 설문지 주소는 remote/catalog.json 에서 — 없으면 단추를 숨긴다 */}
            {cat.catalog.feedback && (
              <button className="nav-btn side-feedback" onClick={() => void openFeedback(cat.catalog.feedback)} title={tip('의견 · 오류 보내기')}>
                <span className="nav-icon">
                  <Icon name="chat" />
                </span>
                <span className="side-label">의견 보내기</span>
              </button>
            )}
            {isShown(navp, DATA_ITEM.id) && (
              <button
                data-page={DATA_ITEM.id}
                className={`nav-btn ${page === DATA_ITEM.id ? 'active' : ''}`}
                onClick={() => setPage(DATA_ITEM.id)}
                title={tip(DATA_ITEM.label)}
              >
                <span className="nav-icon">
                  <Icon name={DATA_ITEM.icon} />
                </span>
                <span className="side-label">{DATA_ITEM.label}</span>
              </button>
            )}
            <button
              className={`side-me ${page === '설정' ? 'active' : ''}`}
              onClick={() => setPage('설정')}
              title={collapsed ? `${jobTitle} · 설정` : '설정'}
            >
              <span className="side-av">{jobTitle.trim().slice(0, 1) || '나'}</span>
              <span className="side-label side-me-text">
                <b>{jobTitle}</b>
                <small>{schoolName || '업무데스크 오르빗'}</small>
              </span>
              <span className="side-label side-me-gear">
                <Icon name="sliders" size={16} />
              </span>
            </button>
            <div className="side-ver side-label">버전 {version}</div>
          </div>
        </div>
      </nav>

      <button
        className="side-knob"
        onClick={() => setUiPrefs({ navCollapsed: !collapsed })}
        aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
        aria-expanded={!collapsed}
        title={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
      >
        <Icon name="chevron" size={16} />
      </button>

      {overlays}

      <main className={`main ${page === AI_ITEM.id ? 'main-chat' : ''}`}>
        {banners}
        {/* 예전 화면에도 한 칸 위로 가는 단추와 아래 작업 탭을 붙인다 (3.9.0~) */}
        {page !== '홈' && <UpBar page={page} onGo={setPage} />}
        {pages}
        <WorkTabBar page={page} onGo={setPage} onClose={(p) => void closeTask(p)} busy={(p) => busyRef.current(p)} />
      </main>
    </div>
  )
}

export default function App(): JSX.Element {
  return (
    <AppGuard>
      <ToastProvider>
        <ConfirmProvider>
          <Shell />
        </ConfirmProvider>
      </ToastProvider>
    </AppGuard>
  )
}
