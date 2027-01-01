/**
 * 처음 설치했을 때 (3.9.5~) — ① 둘러보기 / 설정 고르기 ② 둘러보기 여섯 장면 ③ 처음 설정 다섯 단계.
 * 단계마다 [다음] 을 누르면 바로 저장하고, 어느 단계든 건너뛸 수 있다.
 * [설정] 의 '처음 설정 다시 하기 · 둘러보기 다시 보기' 와 홈의 '이어서 하기' 도 이 화면을 쓴다. 자료는 지우지 않는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PageId } from '../App'
import { LEVEL_KEY, MY_HELP_KEY, SCHOOL_LEVELS, guessLevel, parseMine } from '../../shared/helpdocs'
import type { SetupStepId } from '../../shared/setup'
import { DEFAULT_JOB, SETUP_STEPS, doneSteps, stepAfter } from '../../shared/setup'
import type { SubProvider } from '../../shared/subscription'
import { subOn } from '../../shared/subscription'
import { mergeSaved } from '../../shared/subguide'
import type { LocalSettings, Provider } from '../../shared/types'
import { OrbitMark } from '../components/Brand'
import HelpPicker from '../components/HelpPicker'
import Icon from '../components/Icon'
import MyNameSelect from '../components/MyNameSelect'
import NeisSettings from '../components/NeisSettings'
import Showcase from '../components/Showcase'
import SubGuide from '../components/SubGuide'
import { PROVIDERS } from '../lib/providers'
import { pickRosterText } from '../lib/rosterFile'
import { closeSetup, confirmStep, homeroomShown, loadSetup, saveSetup, setHomeroom, setupFacts, useSetupView } from '../lib/setup'
import { useTimetable } from '../lib/timetable'
import { useToast } from '../lib/toast'

interface Props {
  /** 업무명이 아직 없다 — 처음 설치 */
  first: boolean
  /** 업무명 · 학교를 다시 읽는다 */
  onProfile: () => Promise<void>
  onGo: (p: PageId) => void
}

type Screen = { at: 'choose' } | { at: 'look' } | { at: 'setup'; step: number; resume: boolean }

export default function FirstRun({ first, onProfile, onGo }: Props): JSX.Element {
  const toast = useToast()
  const view = useSetupView()
  const [screen, setScreen] = useState<Screen>(() =>
    first || !view ? { at: 'choose' } : view.screen === 'look' ? { at: 'look' } : { at: 'setup', step: view.at, resume: view.resume }
  )
  const [busy, setBusy] = useState(false)

  const toSetup = (): void => {
    if (first && !loadSetup()) saveSetup({ confirm: [], dismissed: false })
    setScreen({ at: 'setup', step: 0, resume: false })
  }

  const leave = async (go?: PageId): Promise<void> => {
    if (!(await window.api.setting.get('job_title')).trim()) await window.api.setting.set('job_title', DEFAULT_JOB)
    await onProfile()
    if (go) onGo(go)
    closeSetup()
  }

  /** 전임자 파일 — 업무명 · 학교가 함께 들어오므로 1 · 2단계를 채워서 확인받는다 */
  const restore = async (): Promise<void> => {
    setBusy(true)
    try {
      const res = await window.api.data.import()
      if (!res.ok) {
        if (res.message !== '취소했습니다.') toast(res.message, 'err')
        return
      }
      toast(res.message, 'ok')
      if (!(await window.api.setting.get('job_title'))) await window.api.setting.set('job_title', '인수인계 업무')
      saveSetup({ confirm: ['me', 'duty'], dismissed: false })
      setScreen({ at: 'setup', step: 0, resume: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fr">
      {screen.at === 'choose' && (
        <div className="fr-inner fr-choose">
          <OrbitMark size={52} />
          <h1>업무데스크 오르빗</h1>
          <p className="fr-lead">일정과 기한 알림, 학교 문서와 세특 작성, 1년 업무 흐름까지 한곳에서 처리하는 선생님의 업무 프로그램입니다. 어떻게 시작할까요?</p>
          <div className="fr-pick">
            <button type="button" className="fr-big" onClick={() => setScreen({ at: 'look' })} disabled={busy}>
              <Icon name="compass" size={30} />
              <b>먼저 가볍게 둘러보고 순서대로 설정하기</b>
              <span>예시 화면 6장을 본 뒤 설정으로 넘어갑니다</span>
            </button>
            <button type="button" className="fr-big" onClick={toSetup} disabled={busy}>
              <Icon name="check" size={30} />
              <b>설정 먼저 하러가기</b>
              <span>5단계를 하나씩, 건너뛰어도 됩니다</span>
            </button>
          </div>
          <button type="button" className="link fr-import" onClick={() => void restore()} disabled={busy}>
            {busy ? '불러오는 중…' : '전임자에게 받은 파일이나 기존 자료 불러오기'}
          </button>
        </div>
      )}
      {screen.at === 'look' && <Showcase first={first} onSetup={toSetup} onClose={() => (first ? setScreen({ at: 'choose' }) : closeSetup())} />}
      {screen.at === 'setup' && <Setup key={screen.resume ? 'r' : 's'} first={first} start={screen.step} resume={screen.resume} onBack={() => setScreen({ at: 'choose' })} onLeave={leave} />}
    </div>
  )
}

/* ================= 처음 설정 ================= */

/** 단계마다 받는 것 */
interface StepProps {
  /** 저장을 마치고 다음으로 */
  next: () => void
  /** 저장하지 않고 다음으로 */
  skip: () => void
  /** 첫 단계의 처음이면 없음 */
  back?: () => void
  /** 전임자 파일에 적혀 있던 값 */
  fromFile: boolean
}

function Setup({ first, start, resume, onBack, onLeave }: { first: boolean; start: number; resume: boolean; onBack: () => void; onLeave: (go?: PageId) => Promise<void> }): JSX.Element {
  const [step, setStep] = useState(start)
  const [done, setDone] = useState<SetupStepId[] | null>(null)
  /** 지나온 단계 — [이전] 이 건너뛴 단계로 가지 않게 */
  const [trail, setTrail] = useState<number[]>([])
  /** 마침 화면에서 한 단계만 고치러 왔다 — 고치면 마침 화면으로 */
  const [single, setSingle] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const head = useRef<HTMLHeadingElement>(null)
  const ready = done !== null

  const refresh = useCallback(async (): Promise<SetupStepId[]> => {
    const d = doneSteps(await setupFacts(), loadSetup())
    setDone(d)
    return d
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    head.current?.focus()
    head.current?.closest('.fr')?.scrollTo(0, 0)
  }, [step, ready])

  const move = async (saved: boolean): Promise<void> => {
    const id = SETUP_STEPS[step].id
    if (saved) confirmStep(id)
    // 업무명을 건너뛰면 '내 업무' 로 — 이미 있으면 그대로
    if (id === 'me' && !(await window.api.setting.get('job_title')).trim()) await window.api.setting.set('job_title', DEFAULT_JOB)
    const d = await refresh()
    setTrail((t) => [...t, step])
    setStep(single ? SETUP_STEPS.length : stepAfter(step, resume, d))
    setSingle(false)
  }
  const goBack = (): void => {
    setSingle(false)
    if (!trail.length) onBack()
    else {
      setStep(trail[trail.length - 1])
      setTrail(trail.slice(0, -1))
    }
  }
  const leave = (go?: PageId): void => {
    setLeaving(true)
    void onLeave(go)
  }

  if (!done) return <div className="fr-inner muted">불러오는 중…</div>

  const finished = step >= SETUP_STEPS.length
  const cur = SETUP_STEPS[step]
  const p: StepProps = {
    next: () => void move(true),
    skip: () => void move(false),
    // 처음 설치에서 자료를 불러온 뒤(resume)에는 고르는 화면으로 돌아가지 않는다
    back: trail.length || (first && !resume) ? goBack : undefined,
    fromFile: !!cur && !!loadSetup()?.confirm.includes(cur.id)
  }

  return (
    <div className="fr-inner">
      <div className="fr-top">
        <ol className="fr-dots" aria-label="처음 설정 단계">
          {SETUP_STEPS.map((s, i) => (
            <li key={s.id} className={`${i === step ? 'now' : ''} ${done.includes(s.id) ? 'done' : ''}`} aria-current={i === step ? 'step' : undefined}>
              <span className="fr-dot">{done.includes(s.id) ? '✓' : i + 1}</span>
              <span className="fr-dot-label">{s.label}</span>
            </li>
          ))}
        </ol>
        {!finished && (
          <button type="button" className="btn btn-ghost" onClick={() => leave(first ? '홈' : undefined)} disabled={leaving} title="[다음] 을 누른 단계까지 저장되어 있습니다">
            {first ? '나중에 하고 홈으로' : '그만하고 닫기'}
          </button>
        )}
      </div>

      {finished ? (
        <>
          <h1 ref={head} tabIndex={-1}>
            준비를 마쳤습니다
          </h1>
          <p className="fr-lead">
            {done.length === SETUP_STEPS.length ? '다섯 단계를 모두 마쳤습니다.' : `${SETUP_STEPS.length}단계 가운데 ${done.length}단계를 마쳤습니다. 나머지는 언제든 이어서 할 수 있습니다.`}
          </p>
          <ul className="fr-sum">
            {SETUP_STEPS.map((s, i) => (
              <li key={s.id}>
                <span className={`badge ${done.includes(s.id) ? 'badge-accent' : ''}`}>{done.includes(s.id) ? '마침' : '아직'}</span>
                <span>{s.label}</span>
                <span className="spacer" />
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setTrail((t) => [...t, step])
                    setSingle(true)
                    setStep(i)
                  }}
                >
                  {done.includes(s.id) ? '고치기' : '지금 하기'}
                </button>
              </li>
            ))}
          </ul>
          {!done.includes('ai') && <div className="note note-info">AI 를 연결하지 않아도 [빠른 정리] 로 공문의 마감 · 날짜를 뽑아 업무를 만들 수 있습니다. 연결하면 단계까지 문서에 맞춰 나눕니다.</div>}
          <div className="fr-foot">
            <span className="spacer" />
            <button type="button" className="btn" onClick={() => leave('홈')} disabled={leaving}>
              홈으로
            </button>
            <button type="button" className="btn btn-primary" onClick={() => leave('학습')} disabled={leaving}>
              첫 공문 올려 보기
            </button>
          </div>
        </>
      ) : (
        <>
          <h1 ref={head} tabIndex={-1}>
            {step + 1}. {cur.label}
          </h1>
          {p.fromFile && <div className="note note-info">전임자 파일에 적혀 있던 값입니다. 선생님께 맞게 고치고 [다음] 을 눌러 주세요.</div>}
          {cur.id === 'me' && <StepMe {...p} />}
          {cur.id === 'duty' && <StepDuty {...p} />}
          {cur.id === 'neis' && <StepNeis {...p} onChanged={() => void refresh()} />}
          {cur.id === 'tt' && <StepTt {...p} />}
          {cur.id === 'ai' && <StepAi {...p} />}
        </>
      )}
    </div>
  )
}

function Foot({ next, skip, back, canNext, nextText = '다음', busy }: Pick<StepProps, 'skip' | 'back'> & { next: () => void; canNext: boolean; nextText?: string; busy?: boolean }): JSX.Element {
  return (
    <div className="fr-foot">
      {back && (
        <button type="button" className="btn" onClick={back} disabled={busy}>
          이전
        </button>
      )}
      <span className="spacer" />
      <button type="button" className="btn btn-ghost" onClick={skip} disabled={busy}>
        건너뛰기
      </button>
      <button type="button" className="btn btn-primary" onClick={next} disabled={busy || !canNext}>
        {nextText}
      </button>
    </div>
  )
}

/** 1 — 담당 업무명 · 학교 · 담임 여부 */
function StepMe({ next, skip, back, fromFile }: StepProps): JSX.Element {
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState('')
  const [school, setSchool] = useState('')
  const [level, setLevel] = useState('')
  const [touched, setTouched] = useState(false)
  /** null = 아직 안 골랐다 (메뉴를 건드리지 않는다) */
  const [home, setHome] = useState<boolean | null>(null)

  useEffect(() => {
    void (async () => {
      const [j, s, l] = await Promise.all([window.api.setting.get('job_title'), window.api.setting.get('school_name'), window.api.setting.get(LEVEL_KEY)])
      const real = j === DEFAULT_JOB ? '' : j
      setJob(real)
      setSchool(s)
      setLevel(l)
      setTouched(!!l)
      setHome(!homeroomShown() ? false : real && !fromFile ? true : null)
      setLoaded(true)
    })()
  }, [fromFile])

  const save = async (): Promise<void> => {
    setBusy(true)
    if (job.trim()) await window.api.setting.set('job_title', job.trim())
    await window.api.setting.set('school_name', school.trim())
    await window.api.setting.set(LEVEL_KEY, level)
    if (home !== null) setHomeroom(home)
    next()
  }

  if (!loaded) return <p className="muted">불러오는 중…</p>
  return (
    <>
      <p className="fr-lead">AI 가 문서를 읽을 때 이 업무를 기준으로 정리합니다. 비워 두면 업무명은 '{DEFAULT_JOB}' 로 시작합니다.</p>
      <div className="card">
        <div className="field">
          <label htmlFor="fr-job">담당 업무명</label>
          <input id="fr-job" type="text" value={job} onChange={(e) => setJob(e.target.value)} placeholder="예: 정보부장, 학년부장, 방과후 담당" onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && void save()} />
        </div>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <div className="field" style={{ flex: 2, minWidth: 200 }}>
            <label htmlFor="fr-school">학교명</label>
            <input
              id="fr-school"
              type="text"
              value={school}
              onChange={(e) => {
                setSchool(e.target.value)
                if (!touched) setLevel(guessLevel(e.target.value))
              }}
              placeholder="예: ○○고등학교"
            />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 150 }}>
            <label htmlFor="fr-level">학교급</label>
            <select
              id="fr-level"
              value={level}
              onChange={(e) => {
                setLevel(e.target.value)
                setTouched(true)
              }}
            >
              <option value="">— 고르세요 —</option>
              {SCHOOL_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label id="fr-home">올해 담임을 맡으셨나요?</label>
          <div className="row" role="radiogroup" aria-labelledby="fr-home">
            <button type="button" role="radio" aria-checked={home === true} className={`btn ${home === true ? 'btn-primary' : ''}`} onClick={() => setHome(true)}>
              담임입니다
            </button>
            <button type="button" role="radio" aria-checked={home === false} className={`btn ${home === false ? 'btn-primary' : ''}`} onClick={() => setHome(false)}>
              담임이 아닙니다
            </button>
          </div>
          <div className="hint">담임이 아니면 메뉴에서 [담임] · [출결] 을 숨깁니다. 적어 둔 자료는 그대로이고, [설정] → 메뉴에서 다시 켤 수 있습니다.</div>
        </div>
      </div>
      <Foot next={() => void save()} skip={skip} back={back} canNext busy={busy} />
    </>
  )
}

/** 2 — 업무분장표 · 도움자료 */
function StepDuty({ next, skip, back }: StepProps): JSX.Element {
  const toast = useToast()
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [level, setLevel] = useState('')
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string[]>([])

  useEffect(() => {
    void (async () => {
      const [r, h, l] = await Promise.all([window.api.setting.get('duty_roster'), window.api.setting.get(MY_HELP_KEY, '[]'), window.api.setting.get(LEVEL_KEY)])
      setText(r)
      setPicked(parseMine(h))
      setLevel(l)
      setLoaded(true)
    })()
  }, [])

  const save = async (): Promise<void> => {
    setBusy(true)
    await window.api.setting.set('duty_roster', text.trim())
    await window.api.setting.set(MY_HELP_KEY, JSON.stringify(picked))
    next()
  }
  const load = async (): Promise<void> => {
    const got = await pickRosterText(toast, setReading)
    if (got) setText((prev) => [prev, got].filter(Boolean).join('\n\n'))
  }

  if (!loaded) return <p className="muted">불러오는 중…</p>
  return (
    <>
      <p className="fr-lead">
        맡은 일을 적거나 업무분장표 파일을 불러오세요. 교육청 <b>학교업무 도움자료</b> 가운데 맞는 것을 찾아 드립니다.
      </p>
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={reading}>
            {reading ? '읽는 중…' : '업무분장표 파일에서 불러오기'}
          </button>
          <span className="muted small">한글 · 엑셀 · PDF</span>
        </div>
        <HelpPicker level={level} text={text} onText={setText} selected={picked} onSelected={setPicked} />
        <div className="hint">적어 두면 전임자 자료 가운데 내 분장에 없는 것을 갈라서 보여 줍니다. 나중에 [설정] 과 [참고 자료 → 도움자료] 에서 고칠 수 있습니다.</div>
      </div>
      <Foot next={() => void save()} skip={skip} back={back} canNext={!reading} busy={busy} />
    </>
  )
}

/** 3 — 나이스 학교 찾기 */
function StepNeis({ next, skip, back, onChanged }: StepProps & { onChanged: () => void }): JSX.Element {
  const [school, setSchool] = useState<{ name: string; level: string } | null>(null)
  const [linked, setLinked] = useState(false)
  useEffect(() => {
    void (async () => {
      const [name, level, facts] = await Promise.all([window.api.setting.get('school_name'), window.api.setting.get(LEVEL_KEY), setupFacts()])
      setSchool({ name, level })
      setLinked(facts.neis)
    })()
  }, [])
  if (!school) return <p className="muted">불러오는 중…</p>
  return (
    <>
      <p className="fr-lead">학교를 찾아 연결하면 홈에 오늘 급식이 뜹니다. 인터넷이 필요합니다.</p>
      <NeisSettings
        brief
        schoolName={school.name}
        level={school.level}
        onApplyProfile={async (name, level) => {
          await window.api.setting.set('school_name', name)
          await window.api.setting.set(LEVEL_KEY, level)
          setSchool({ name, level })
        }}
        onLinked={(on) => {
          setLinked(on)
          onChanged()
        }}
      />
      <Foot next={next} skip={skip} back={back} canNext={linked} />
    </>
  )
}

/** 4 — 시간표 파일 */
function StepTt({ next, skip, back }: StepProps): JSX.Element {
  const T = useTimetable()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async (): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      const r = await window.api.tt.import()
      if (r.ok) await T.reload()
      else if (r.error) setError(r.canAi ? `${r.error} 지금은 건너뛰고 나중에 [시간표] 에서 AI 로 읽거나 직접 적을 수 있습니다.` : r.error)
    } finally {
      setBusy(false)
    }
  }
  if (!T.loaded) return <p className="muted">불러오는 중…</p>
  const manual = Object.keys(T.manual).length > 0
  return (
    <>
      <p className="fr-lead">학교 시간표 파일을 불러오고 내 이름을 고르면 오늘 수업이 홈에 뜹니다.</p>
      <div className="card">
        <div className="row">
          <button type="button" className={`btn ${T.tt ? '' : 'btn-primary'}`} onClick={() => void load()} disabled={busy}>
            {busy ? '읽는 중…' : T.tt ? '다른 파일로 바꾸기' : '시간표 파일 고르기'}
          </button>
          {T.tt && (
            <span className="small">
              반 {T.tt.classes.length}개 · 선생님 {T.tt.teachers.length}분을 읽었습니다.
            </span>
          )}
        </div>
        {error && (
          <div className="note note-warn" style={{ marginTop: 10 }} role="alert">
            {error}
          </div>
        )}
        {T.tt && (
          <div className="field" style={{ marginTop: 14 }}>
            <label>내 이름</label>
            <MyNameSelect T={T} />
          </div>
        )}
        <div className="hint" style={{ marginTop: 10 }}>
          파일이 없으면 건너뛰세요. [시간표] 에서 칸을 눌러 직접 적을 수도 있습니다.
        </div>
      </div>
      <Foot next={next} skip={skip} back={back} canNext={!busy && ((!!T.tt && !!T.me) || manual)} />
    </>
  )
}

const KEY_FIELD: Record<Provider, 'gemini_key' | 'openai_key' | 'claude_key' | 'exaone_key'> = { gemini: 'gemini_key', openai: 'openai_key', claude: 'claude_key', exaone: 'exaone_key' }

/** 5 — AI 키 · 연결 확인 */
function StepAi({ next, skip, back }: StepProps): JSX.Element {
  const [local, setLocal] = useState<LocalSettings | null>(null)
  const [other, setOther] = useState(false)
  const [provider, setProvider] = useState<Provider>('gemini')
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [guide, setGuide] = useState<SubProvider | null>(null)

  useEffect(() => {
    void (async () => {
      const [l, f] = await Promise.all([window.api.local.load(), setupFacts()])
      setLocal(l)
      setProvider(l.provider)
      setKey(l[KEY_FIELD[l.provider]] ?? '')
      // 구독 로그인 · Vertex 처럼 키가 아닌 방법으로 이미 연결해 두었다
      setOther(f.ai && !(l[KEY_FIELD[l.provider]] ?? '').trim())
    })()
  }, [])

  if (!local) return <p className="muted">불러오는 중…</p>
  const info = PROVIDERS[provider]
  const typed = key.trim()

  const save = async (): Promise<void> => {
    if (!typed) return
    // 다른 화면에서 바꾼 값을 덮지 않게 방금 읽은 것 위에 이 칸만 얹는다
    const latest = await window.api.local.load()
    const now: LocalSettings = { ...latest, provider, [KEY_FIELD[provider]]: typed }
    if (provider === 'gemini' && latest.gemini_key !== typed) now.gemini_mode = 'key'
    await window.api.local.save(now)
    setLocal(now)
  }
  const test = async (): Promise<void> => {
    setBusy(true)
    setMsg(null)
    try {
      await save()
      const r = await window.api.ai.test()
      setMsg({ ok: r.ok, text: r.message })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="fr-lead">AI 키를 넣으면 공문 정리 · 문서 만들기를 쓸 수 있습니다. 키가 없어도 일정 · 시간표 · 기록은 모두 됩니다.</p>
      <div className="card">
        {other && <div className="note note-info">이미 다른 방법(구독 로그인 등)으로 연결되어 있습니다. 바꾸지 않으려면 그대로 [다음] 을 누르세요.</div>}
        <div className="field">
          <label id="fr-prov">사용할 서비스</label>
          <div className="row" role="radiogroup" aria-labelledby="fr-prov">
            {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={provider === p}
                className={`btn ${provider === p ? 'btn-primary' : ''}`}
                onClick={() => {
                  setProvider(p)
                  setKey(local[KEY_FIELD[p]] ?? '')
                  setMsg(null)
                }}
              >
                {PROVIDERS[p].label}
              </button>
            ))}
          </div>
          <div className="hint">
            {info.keyHint}{' '}
            <button type="button" className="link" onClick={() => void window.api.shell.open(info.keyUrl)}>
              키 발급 페이지 열기
            </button>
          </div>
        </div>
        {provider !== 'exaone' && (
          <div className="field">
            <label id="fr-sub">이미 구독을 쓰고 있다면</label>
            <div className="row">
              <button type="button" className="btn" aria-describedby="fr-sub" onClick={() => setGuide(provider)}>
                구독으로 연결하는 방법 보기
              </button>
            </div>
            <div className="hint">{info.label} 구독이 있으면 API 키 없이 쓸 수 있습니다. 설치부터 로그인까지 한 단계씩 안내합니다.</div>
          </div>
        )}
        {guide && (
          <SubGuide
            provider={guide}
            onSaved={(patch) => {
              setLocal((l) => (l ? mergeSaved(l, patch) : l))
              setOther(subOn(patch, guide))
            }}
            onClose={() => setGuide(null)}
          />
        )}
        <div className="field">
          <label htmlFor="fr-key">API 키</label>
          <div className="row">
            <input
              id="fr-key"
              type={show ? 'text' : 'password'}
              value={key}
              onChange={(e) => {
                setKey(e.target.value)
                setMsg(null)
              }}
              placeholder={info.placeholder}
              autoComplete="off"
              spellCheck={false}
              style={{ flex: 1, minWidth: 200 }}
            />
            <button type="button" className="btn btn-ghost" onClick={() => setShow(!show)}>
              {show ? '가리기' : '보기'}
            </button>
            <button type="button" className="btn" onClick={() => void test()} disabled={busy || !typed}>
              {busy ? '확인하는 중…' : '저장하고 연결 확인'}
            </button>
          </div>
          <div className="hint">키는 이 PC 에만 저장하고 인수인계 파일에 넣지 않습니다. 구독 로그인 · Vertex AI · 모델 고르기는 [설정] → AI 연결에 있습니다.</div>
          {msg && (
            <div className={`note ${msg.ok ? 'note-info' : 'note-warn'}`} style={{ marginTop: 10 }} role="status">
              {msg.text}
            </div>
          )}
        </div>
      </div>
      <Foot
        next={() => {
          setBusy(true)
          void save().then(next)
        }}
        skip={skip}
        back={back}
        canNext={!!typed || other}
        nextText="마침"
        busy={busy}
      />
    </>
  )
}
