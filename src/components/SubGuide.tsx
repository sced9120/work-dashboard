import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { LocalSettings } from '../../shared/types'
import type { SubProvider, SubStatus } from '../../shared/subscription'
import { SUB_FILE_NOTE, SUB_INFO, keyReady, subOn } from '../../shared/subscription'
import type { GuideStep } from '../../shared/subguide'
import { GEMINI_SCHOOL_NOTE, GEMINI_SCHOOL_URL, GUIDE_LABEL, GUIDE_READY, guideSteps, startStep, stepBlock, troublesAt } from '../../shared/subguide'
import { geminiReady } from '../../shared/gemini'
import { LOCAL_SAVED } from '../lib/subModels'
import { useToast } from '../lib/toast'

/** 저장한 값 — 부른 화면이 들고 있는 설정에 얹는다 */
export type SubSaved = Pick<LocalSettings, 'sub_login' | 'sub_use_model' | 'provider'>

interface Props {
  provider: SubProvider
  onSaved: (patch: SubSaved) => void
  onClose: () => void
}

const SERVICE: Record<SubProvider, string> = { gemini: 'Gemini', openai: 'ChatGPT', claude: 'Claude' }
const open = (url: string): void => void window.api.shell.open(url)

/**
 * 구독 연결 안내 (3.9.15~) — 한 화면에 한 단계. 단계마다 이 PC 의 실제 상태를 본다.
 * 설치 명령은 보여 주고 복사해 줄 뿐 대신 실행하지 않는다. 이 팝업에서 저장과 연결 확인까지 한다.
 */
export default function SubGuide({ provider: p, onSaved, onClose }: Props): JSX.Element {
  const toast = useToast()
  const info = SUB_INFO[p]
  const steps = guideSteps(p)
  const [step, setStep] = useState<GuideStep | null>(null)
  const [st, setSt] = useState<SubStatus | null>(null)
  const [looking, setLooking] = useState(false)
  const [local, setLocal] = useState<LocalSettings | null>(null)
  const [use, setUse] = useState(true)
  const [pass, setPass] = useState(false)
  const [main, setMain] = useState(true)
  const [testing, setTesting] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [opened, setOpened] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLHeadingElement>(null)
  const from = useRef(document.activeElement as HTMLElement | null)
  const live = useRef(true)
  const asking = useRef(false)

  const check = useCallback(async (): Promise<SubStatus | null> => {
    if (asking.current) return null
    asking.current = true
    setLooking(true)
    try {
      const got = await window.api.sub.status(p)
      if (live.current) setSt(got)
      return got
    } finally {
      asking.current = false
      if (live.current) setLooking(false)
    }
  }, [p])

  useEffect(() => {
    live.current = true
    void (async () => {
      const [l, got] = await Promise.all([window.api.local.load(), check()])
      if (!live.current) return
      setLocal(l)
      // 지금 기본 서비스를 쓸 수 있으면 그대로 두고, 아니면 이 구독을 기본으로
      const ready = l.provider === 'gemini' ? geminiReady(l) : l.provider === 'exaone' ? !!l.exaone_key?.trim() : keyReady(l, l.provider)
      setMain(l.provider === p || !ready)
      setStep(startStep(got, subOn(l, p)))
    })()
    const back = from.current
    return () => {
      live.current = false
      back?.focus?.()
    }
  }, [p, check])

  // 설치 · 로그인을 하고 이 창으로 돌아오면 저절로 다시 본다
  useEffect(() => {
    if (step !== 'install' && step !== 'check' && step !== 'login') return
    const again = (): void => void check()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [step, check])

  useEffect(() => {
    body.current?.scrollTo(0, 0)
    head.current?.focus()
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      } else if (e.key === 'Tab' && box.current) {
        // 팝업 밖으로 나가지 않게
        const list = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), summary')].filter((x) => x.offsetParent !== null)
        const first = list[0]
        const last = list[list.length - 1]
        const at = document.activeElement
        if (!first) return
        if (!box.current.contains(at)) {
          e.preventDefault()
          first.focus()
        } else if (e.shiftKey && (at === first || at === head.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && at === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const saved = subOn(local, p)
  const at = step ? steps.indexOf(step) : 0
  const block = step ? stepBlock(p, step, st, saved) : ''

  const copy = async (): Promise<void> => {
    await window.api.clipboard.write(info.install)
    toast('명령을 복사했습니다. PowerShell 창에 붙여 넣으세요.', 'ok')
  }
  const login = async (): Promise<void> => {
    const r = await window.api.sub.login(p)
    if (!r.ok) toast(r.error ?? '로그인 창을 열지 못했습니다.', 'err')
    else setOpened(true)
  }
  const save = async (): Promise<void> => {
    setTesting(true)
    setMsg(null)
    try {
      // 다른 화면에서 바꾼 값을 덮지 않게 방금 읽은 것 위에 얹는다
      const latest = await window.api.local.load()
      const patch: SubSaved = { sub_login: { ...(latest.sub_login ?? {}), [p]: use }, sub_use_model: pass, provider: main && use ? p : latest.provider }
      await window.api.local.save({ ...latest, ...patch })
      window.dispatchEvent(new Event(LOCAL_SAVED))
      if (live.current) setLocal({ ...latest, ...patch })
      onSaved(patch)
      if (!use) return
      const r = await window.api.ai.test(p)
      if (live.current) setMsg({ ok: r.ok, text: r.message })
    } catch (e) {
      if (live.current) setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      if (live.current) setTesting(false)
    }
  }

  const state = looking ? '확인하는 중입니다…' : !st ? '상태를 보지 못했습니다.' : !st.installed ? `${info.cli} 가 아직 없습니다.` : st.loggedIn === true ? `설치됨 · ${st.detail}` : st.loggedIn === false ? '설치됨 · 로그인 필요' : '설치됨 · 로그인 상태를 알 수 없음'
  const good = step === 'login' ? st?.loggedIn === true : !!st?.installed
  const look = (text: string): JSX.Element => (
    <div className="sg-state">
      <button type="button" className="btn" onClick={() => void check()} disabled={looking}>
        {looking ? '확인하는 중…' : text}
      </button>
      <span role="status" className={good && !looking ? 'sg-ok' : ''}>
        {good && !looking ? '✓ ' : ''}
        {state}
      </span>
    </div>
  )

  return createPortal(
    <div className="cw-back">
      <div className="cw sg" role="dialog" aria-modal="true" aria-labelledby="sg-title" ref={box}>
        <header className="cw-head">
          <b id="sg-title">{SERVICE[p]} 구독으로 연결하기</b>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            닫기
          </button>
        </header>
        <ol className="cw-steps" aria-label="연결 단계">
          {steps.map((s, i) => (
            <li key={s} className={s === step ? 'on' : i < at ? 'done' : ''}>
              <button type="button" aria-label={`${i + 1}. ${GUIDE_LABEL[s]}`} disabled={!step || i > at} onClick={() => setStep(s)} aria-current={s === step ? 'step' : undefined}>
                <i>{i < at ? '✓' : i + 1}</i>
                <span>{GUIDE_LABEL[s]}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="cw-body sg-body" ref={body}>
          {!step && <p className="muted" role="status">이 PC 의 상태를 확인하는 중입니다…</p>}

          {step === 'ready' && (
            <>
              <h3 ref={head} tabIndex={-1}>계정과 구독을 확인해 주세요</h3>
              <ul className="sg-list">
                {GUIDE_READY[p].map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              {p === 'gemini' && (
                <div className="note note-warn">
                  <b>{GEMINI_SCHOOL_NOTE}</b>{' '}
                  <button type="button" className="link" onClick={() => open(GEMINI_SCHOOL_URL)}>
                    구글의 안내 보기
                  </button>
                </div>
              )}
              <p className="sg-p">{SERVICE[p]} 구독은 {info.cli} 라는 공식 프로그램을 거쳐 씁니다. 다음 단계에서 설치합니다.</p>
            </>
          )}

          {step === 'install' && (
            <>
              <h3 ref={head} tabIndex={-1}>{info.cli} 를 설치합니다</h3>
              {st?.installed ? (
                <div className="note note-info">이미 설치되어 있습니다. [다음] 을 눌러 주세요.</div>
              ) : (
                <>
                  <ol className="sg-list">
                    <li>
                      먼저 명령을 복사합니다.
                      <div className="sg-cmd">
                        <code>{info.install}</code>
                        <button type="button" className="btn btn-primary" onClick={() => void copy()}>
                          명령 복사
                        </button>
                      </div>
                    </li>
                    <li>
                      키보드의 <b>윈도우 키</b>(또는 화면 아래 시작 단추)를 누르고 <b>PowerShell</b> 이라고 친 뒤, 맨 위에 나온 <b>Windows PowerShell</b> 을 엽니다.
                    </li>
                    <li>
                      열린 창을 한 번 누르고 <kbd>Ctrl</kbd> + <kbd>V</kbd> 로 붙여 넣은 다음 <kbd>Enter</kbd> 를 누릅니다.
                    </li>
                    <li>글이 멈추고 다시 입력할 수 있게 되면 끝난 것입니다. 창을 닫고 여기로 돌아오세요.</li>
                  </ol>
                  <p className="hint">
                    오르빗이 대신 설치하지 않습니다. 이 명령은 공식 안내에 적힌 것입니다.{' '}
                    <button type="button" className="link" onClick={() => open(info.installUrl)}>
                      공식 안내 페이지 열기
                    </button>
                    {p === 'gemini' && ' 설치되는 곳은 내 사용자 폴더의 AppData\\Local\\agy\\bin 입니다.'}
                  </p>
                </>
              )}
              {p !== 'gemini' && look('설치됐는지 확인')}
            </>
          )}

          {step === 'check' && (
            <>
              <h3 ref={head} tabIndex={-1}>설치됐는지 확인합니다</h3>
              <p className="sg-p">PowerShell 의 글이 다 끝났으면 아래 단추를 눌러 주세요. 오르빗을 껐다 켜지 않아도 됩니다.</p>
              {look('설치됐는지 확인')}
            </>
          )}

          {step === 'login' && (
            <>
              <h3 ref={head} tabIndex={-1}>구독을 쓰는 계정으로 로그인합니다</h3>
              <ol className="sg-list">
                <li>
                  [로그인] 을 누르면 검은 창과 브라우저가 열립니다. 검은 창은 닫지 마세요.
                  <div className="sg-cmd">
                    <button type="button" className={`btn ${st?.loggedIn === true ? '' : 'btn-primary'}`} onClick={() => void login()} disabled={!st?.installed}>
                      {st?.loggedIn === true ? '다른 계정으로 로그인' : '로그인'}
                    </button>
                    <span role="status" className="muted">{opened ? '창을 열었습니다. 브라우저에서 이어서 해 주세요.' : ''}</span>
                  </div>
                </li>
                <li>
                  브라우저에서 {p === 'gemini' ? <><b>개인 구글 계정</b>을 고르고 허용합니다. 학교 계정은 쓸 수 없습니다.</> : '구독을 쓰는 계정으로 로그인하고 허용합니다.'}
                </li>
                <li>마쳤다는 화면이 나오면 여기로 돌아와 확인합니다.</li>
              </ol>
              {look('로그인됐는지 확인')}
              <p className="hint">로그인 정보는 {info.cli} 가 따로 보관합니다. 오르빗은 비밀번호나 로그인 정보를 보지 않습니다.</p>
            </>
          )}

          {step === 'on' && (
            <>
              <h3 ref={head} tabIndex={-1}>오르빗에서 켭니다</h3>
              <div className="sg-checks">
                <label>
                  <input type="checkbox" checked={use} onChange={(e) => setUse(e.target.checked)} />
                  <span>
                    <b>{SERVICE[p]} 를 구독으로 쓰기</b>
                  </span>
                </label>
                <label>
                  <input type="checkbox" checked={main} disabled={!use} onChange={(e) => setMain(e.target.checked)} />
                  <span>
                    <b>오르빗의 기본 서비스로 쓰기</b>
                    <small>끄면 모델을 고르는 칸에서 골랐을 때만 씁니다.</small>
                  </span>
                </label>
                <label>
                  <input type="checkbox" checked={pass} disabled={!use} onChange={(e) => setPass(e.target.checked)} />
                  <span>
                    <b>기본 모델 이름을 그대로 넘기기</b>
                    <small>꺼 두는 것을 권합니다. 끄면 {info.cli} 가 구독에 맞는 모델을 알아서 고릅니다. 세 구독에 함께 적용됩니다.</small>
                  </span>
                </label>
              </div>
              <div className="sg-state">
                <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={testing}>
                  {testing ? '확인하는 중…' : use ? '저장하고 연결 확인' : '저장'}
                </button>
                <span role="status">{testing ? '짧은 글을 보내 답이 오는지 봅니다. 길면 1분쯤 걸립니다.' : ''}</span>
              </div>
              {msg && (
                <div className={`note ${msg.ok ? 'note-info' : 'note-warn'}`} role="status">
                  {msg.ok ? `✓ ${msg.text}` : `저장은 했지만 연결을 확인하지 못했습니다. ${msg.text}`}
                </div>
              )}
            </>
          )}

          {step === 'done' && (
            <>
              <h3 ref={head} tabIndex={-1}>{SERVICE[p]} 구독을 쓰고 있습니다</h3>
              <div className="sg-two">
                <div>
                  <b>되는 일</b>
                  <ul className="sg-list">
                    <li>업무 도우미, 공문 정리, 학교 문서, 세특 초안처럼 글로 묻는 일</li>
                    {p === 'gemini' && <li>사진 · 스캔 PDF 읽기 (문서 스캔, 폴더째 정리)</li>}
                  </ul>
                </div>
                <div>
                  <b>안 되는 일</b>
                  <ul className="sg-list">
                    {p !== 'gemini' && <li>사진 · 스캔 PDF 읽기. Gemini 구독이나 API 키가 필요합니다</li>}
                    <li>구독 한도를 넘겨 쓰는 일. 한도는 구독의 것을 그대로 따릅니다</li>
                    {p === 'gemini' && <li>HEIC 사진 읽기. JPG 로 바꿔서 올려 주세요</li>}
                  </ul>
                </div>
              </div>
              {p === 'gemini' && <div className="note note-warn">{SUB_FILE_NOTE}</div>}
            </>
          )}

          {step && step !== 'ready' && (
            <section className="sg-help" aria-label="막혔을 때">
              <b>막혔을 때</b>
              {troublesAt(p, step).map((t) => (
                <details key={`${step}-${t.q}`}>
                  <summary>{t.q}</summary>
                  <ul className="sg-list">
                    {t.a.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </details>
              ))}
            </section>
          )}
        </div>

        <footer className="cw-foot">
          <button type="button" className="btn" onClick={() => setStep(steps[at - 1])} disabled={!step || at === 0}>
            이전
          </button>
          <span className="cw-why small muted" id="sg-why">{block}</span>
          {step === 'done' ? (
            <button type="button" className="btn btn-primary" onClick={onClose}>
              마침
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setStep(steps[at + 1])} disabled={!step || !!block} aria-describedby="sg-why">
              다음
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  )
}
