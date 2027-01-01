import { spawn, execFile } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { SubProvider, SubStatus } from '../../shared/subscription'
import { SUB_CLAUDE_MODELS, SUB_GEMINI_MODELS, SUB_INFO, parseAgyModels, safeModelArg } from '../../shared/subscription'

/**
 * 구독 로그인 — 이 PC 의 공식 프로그램(codex · claude · agy)을 불러 AI 를 쓴다.
 *
 * 하는 일: 프로그램 찾기 · 로그인 상태 보기 · 로그인 창 열기 · 질문 한 번 보내고 답 받기.
 * 하지 않는 일: 로그인 토큰을 읽거나 복사하기. 로그인은 공식 프로그램이 맡고, 여기서는 질문과 답만 오간다.
 *
 * 안전: 질문은 명령줄이 아니라 표준입력으로 넘기고(길이 제한 · 글자 끼워 넣기를 피한다), 명령줄에 들어가는 것은
 * 고정 낱말과 safeModelArg 를 통과한 모델 이름뿐이다. 프로그램은 빈 임시 폴더에서 돌려 이 PC 의 파일을 건드리지 않게 한다.
 */

const IS_WIN = process.platform === 'win32'

/* ---------- 프로그램 찾기 ---------- */

function extraDirs(): string[] {
  const home = os.homedir()
  const out = [path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), path.join(home, '.bun', 'bin'), path.join(home, '.npm-global', 'bin')]
  if (IS_WIN) {
    const appData = process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming')
    const local = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local')
    out.push(path.join(appData, 'npm'), path.join(local, 'agy', 'bin'), path.join(local, 'Programs', 'OpenAI', 'Codex', 'bin'), path.join(local, 'Programs', 'Claude', 'bin'))
  } else {
    out.push('/usr/local/bin', '/opt/homebrew/bin', '/usr/bin')
  }
  return out
}

/** 이름으로 실행 파일 찾기 — PATH 와 흔한 설치 위치. 없으면 '' */
export function findBin(name: string): string {
  const dirs = [...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean), ...extraDirs()]
  const exts = IS_WIN ? ['.exe', '.cmd', '.bat'] : ['']
  for (const d of dirs) {
    for (const e of exts) {
      const p = path.join(d, name + e)
      try {
        if (fs.statSync(p).isFile()) return p
      } catch {
        // 다음 후보
      }
    }
  }
  return ''
}

/** API 키 환경변수는 빼고 돌린다 — 남겨 두면 공식 프로그램이 구독 대신 키(과금)로 붙는다 */
function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_USE_VERTEXAI', 'CODEX_API_KEY']) delete env[k]
  env.NO_COLOR = '1'
  env.FORCE_COLOR = '0'
  return env
}

/** .cmd · .bat 은 셸을 거쳐야 돌아간다(Node 의 보안 규칙). 그때만 셸을 쓰고, 경로는 따옴표로 감싼다 */
function launch(bin: string, args: string[], cwd: string): ChildProcess {
  const needShell = IS_WIN && /\.(cmd|bat)$/i.test(bin)
  return spawn(needShell ? `"${bin}"` : bin, args, { cwd, env: cleanEnv(), shell: needShell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
}

function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || !child.pid) return
  if (IS_WIN) {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => undefined)
  } else {
    try {
      child.kill('SIGKILL')
    } catch {
      // 이미 끝남
    }
  }
}

interface RunOut {
  code: number | null
  out: string
  err: string
}

/** 짧은 명령 한 번 (상태 보기용) — 시간이 지나면 끊는다 */
function runShort(bin: string, args: string[], ms = 15000): Promise<RunOut> {
  return new Promise((resolve) => {
    let out = ''
    let err = ''
    let done = false
    let child: ChildProcess
    const finish = (code: number | null): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ code, out, err })
    }
    try {
      child = launch(bin, args, os.tmpdir())
    } catch (e) {
      resolve({ code: null, out: '', err: e instanceof Error ? e.message : String(e) })
      return
    }
    const timer = setTimeout(() => {
      killTree(child)
      finish(null)
    }, ms)
    child.stdout?.on('data', (b: Buffer) => (out += b.toString('utf8')))
    child.stderr?.on('data', (b: Buffer) => (err += b.toString('utf8')))
    child.on('error', (e) => {
      err += e.message
      finish(null)
    })
    child.on('close', (c) => finish(c))
    child.stdin?.end()
  })
}

/* ---------- 상태 · 로그인 ---------- */

const BINS: Record<SubProvider, string> = { openai: 'codex', claude: 'claude', gemini: 'agy' }

export async function subStatus(p: SubProvider): Promise<SubStatus> {
  const bin = findBin(BINS[p])
  const info = SUB_INFO[p]
  if (!bin) return { provider: p, installed: false, path: '', loggedIn: null, detail: `${info.cli} 가 이 PC 에 없습니다. 먼저 설치해 주세요.` }

  if (p === 'openai') {
    const r = await runShort(bin, ['login', 'status'])
    const text = `${r.out}\n${r.err}`.trim()
    if (r.code === 0) return { provider: p, installed: true, path: bin, loggedIn: true, detail: text.split('\n')[0] || '로그인됨' }
    if (r.code === null) return { provider: p, installed: true, path: bin, loggedIn: null, detail: '로그인 상태를 확인하지 못했습니다.' }
    return { provider: p, installed: true, path: bin, loggedIn: false, detail: '아직 로그인하지 않았습니다.' }
  }

  if (p === 'claude') {
    const r = await runShort(bin, ['auth', 'status'])
    const text = `${r.out}\n${r.err}`
    try {
      const j = JSON.parse(r.out.trim()) as { loggedIn?: boolean; email?: string; subscriptionType?: string; authMethod?: string }
      if (j.loggedIn === true) {
        const who = [j.email, j.subscriptionType].filter(Boolean).join(' · ')
        return { provider: p, installed: true, path: bin, loggedIn: true, detail: who || '로그인됨' }
      }
      if (j.loggedIn === false) return { provider: p, installed: true, path: bin, loggedIn: false, detail: '아직 로그인하지 않았습니다.' }
    } catch {
      // JSON 이 아닌 옛 버전 — 아래에서 글자로 본다
    }
    if (r.code === 0 && /logged in|로그인/i.test(text) && !/not logged/i.test(text)) return { provider: p, installed: true, path: bin, loggedIn: true, detail: '로그인됨' }
    if (/not logged|no active|로그인하지/i.test(text)) return { provider: p, installed: true, path: bin, loggedIn: false, detail: '아직 로그인하지 않았습니다.' }
    return { provider: p, installed: true, path: bin, loggedIn: null, detail: '로그인 상태를 확인하지 못했습니다. [로그인] 을 한 번 눌러 보세요.' }
  }

  // gemini → agy. usage 가 계정의 남은 사용량을 보여 준다 — 로그인돼 있어야 나온다
  const r = await runShort(bin, ['usage'], 25000)
  if (r.code === 0 && r.out.trim()) {
    const first = r.out
      .split('\n')
      .map((s) => s.trim())
      .find((s) => /Gemini/i.test(s) && /Five Hour/i.test(s))
    const m = first ? /(\d+%)/.exec(first) : null
    return { provider: p, installed: true, path: bin, loggedIn: true, detail: m ? `로그인됨 · 5시간 한도 ${m[1]} 남음` : '로그인됨' }
  }
  if (r.code === null) return { provider: p, installed: true, path: bin, loggedIn: null, detail: '로그인 상태를 확인하지 못했습니다.' }
  return { provider: p, installed: true, path: bin, loggedIn: false, detail: '아직 로그인하지 않았습니다.' }
}

/* ---------- 구독에서 쓸 수 있는 모델 ---------- */

/** agy 목록은 오래 들고 있고(6시간), 실패하면 잠시(5분) 다시 묻지 않는다 */
const LIST_KEEP = 6 * 60 * 60 * 1000
const LIST_RETRY = 5 * 60 * 1000
let agyList: string[] = [...SUB_GEMINI_MODELS]
let agyUntil = 0
let agyAsking: Promise<string[]> | null = null

async function askAgyModels(): Promise<string[]> {
  const bin = findBin(BINS.gemini)
  const r = bin ? await runShort(bin, ['models'], 15000) : null
  const list = r?.code === 0 ? parseAgyModels(r.out) : []
  if (list.length) agyList = list
  agyUntil = Date.now() + (list.length ? LIST_KEEP : LIST_RETRY)
  return agyList
}

/** 그 구독으로 고를 수 있는 모델. Codex 는 목록을 알려 주지 않아 빈 목록(화면이 지금 목록을 쓴다) */
export async function subModels(p: SubProvider): Promise<string[]> {
  if (p === 'claude') return [...SUB_CLAUDE_MODELS]
  if (p === 'openai') return []
  if (Date.now() < agyUntil) return agyList
  agyAsking ??= askAgyModels().finally(() => (agyAsking = null))
  return agyAsking
}

/** 로그인 창 열기 — 공식 프로그램의 로그인을 터미널 창에서 직접 하게 한다(브라우저가 열려 계정을 고른다) */
export function subLogin(p: SubProvider): { ok: boolean; error?: string } {
  const bin = findBin(BINS[p])
  if (!bin) return { ok: false, error: `${SUB_INFO[p].cli} 가 이 PC 에 없습니다. 먼저 설치해 주세요.` }
  const sub = p === 'claude' ? 'auth login' : 'login'
  try {
    if (IS_WIN) {
      // start "" cmd /k "<경로> login" — 새 창에서 로그인이 끝난 뒤에도 결과를 볼 수 있게 /k
      const child = spawn('cmd.exe', ['/d', '/c', `start "" cmd.exe /k ""${bin}" ${sub}"`], { detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true })
      child.unref()
    } else if (process.platform === 'darwin') {
      const cmd = `'${bin.replace(/'/g, `'\\''`)}' ${sub}`
      const script = `tell application "Terminal" to do script "${cmd.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
      const child = spawn('osascript', ['-e', script, '-e', 'tell application "Terminal" to activate'], { detached: true, stdio: 'ignore' })
      child.unref()
    } else {
      const line = `'${bin.replace(/'/g, `'\\''`)}' ${sub}; echo; read -p "끝났으면 Enter 를 누르세요" _`
      const tries: [string, string[]][] = [
        ['x-terminal-emulator', ['-e', 'bash', '-c', line]],
        ['gnome-terminal', ['--', 'bash', '-c', line]],
        ['konsole', ['-e', 'bash', '-c', line]],
        ['xterm', ['-e', 'bash', '-c', line]]
      ]
      const t = tries.find(([c]) => findBin(c))
      if (!t) return { ok: false, error: `터미널 프로그램을 찾지 못했습니다. 터미널에서 직접 "${SUB_INFO[p].login}" 를 실행해 주세요.` }
      spawn(t[0], t[1], { detached: true, stdio: 'ignore' }).unref()
    }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/* ---------- 질문 한 번 ---------- */

export interface SubTurn {
  role: 'user' | 'assistant'
  text: string
  /** 사진 · PDF 처럼 글이 아닌 첨부가 있었는데 못 실은 개수 */
  dropped?: number
}

export interface SubRun {
  provider: SubProvider
  /** 쓸 모델. 빈 글이면 프로그램의 기본 모델 */
  model: string
  system: string
  turns: SubTurn[]
  json: boolean
  signal?: AbortSignal
  /** 지금까지 받은 답 전체 (받는 대로) */
  onText?: (full: string) => void
  /** 인터넷 검색을 써도 되면 — 찾을 때마다 부른다(찾는 말 · 다 찾았는지) */
  web?: (query: string, done: boolean) => void
  /** 최대 기다림(ms) */
  timeoutMs?: number
}

/** 대화를 프로그램에 넘길 한 덩어리 글로 — 공식 프로그램은 대화 목록이 아니라 한 질문을 받는다 */
export function flattenPrompt(system: string, turns: SubTurn[], json: boolean, web = false): string {
  const parts: string[] = []
  parts.push(
    web
      ? '당신은 글을 쓰는 도우미입니다. 도구는 웹 검색만 쓸 수 있고, 파일 · 명령 · 그 밖의 도구는 쓰지 마세요. 아래 요청에 대한 최종 답만 쓰고, 작업 과정이나 "무엇을 하겠다" 는 말은 쓰지 않습니다. 웹에서 찾은 내용 뒤에는 [누리집 이름](주소) 로 출처를 답니다.'
      : '당신은 글만 쓰는 도우미입니다. 파일 · 명령 · 웹 검색 · 그 밖의 도구를 쓰지 말고, 아래 요청에 대한 최종 답만 바로 쓰세요. 작업 과정이나 "무엇을 하겠다" 는 말은 쓰지 않습니다.'
  )
  if (system.trim()) parts.push(`[지시]\n${system.trim()}`)
  const last = turns[turns.length - 1]
  if (turns.length > 1) {
    const hist = turns
      .slice(0, -1)
      .map((t) => `${t.role === 'user' ? '사용자' : '도우미'}: ${t.text}`)
      .join('\n\n')
    parts.push(`[지금까지의 대화]\n${hist}`)
  }
  const dropped = turns.reduce((n, t) => n + (t.dropped ?? 0), 0)
  if (dropped) parts.push(`(참고: 사진 · PDF 첨부 ${dropped}개는 구독 로그인으로는 전달되지 않았습니다. 첨부를 볼 수 없다고 먼저 알려 주세요.)`)
  parts.push(`[이번 요청]\n${last?.text ?? ''}`)
  if (json) parts.push('반드시 유효한 JSON 객체 하나만 출력하세요. 설명이나 코드블록 표시(```)를 붙이지 마세요.')
  return parts.join('\n\n')
}

function tidyError(p: SubProvider, raw: string): string {
  const s = raw.replace(/\u001b\[[0-9;]*m/g, '').trim()
  const info = SUB_INFO[p]
  if (/not (logged|signed)|log ?in|sign ?in|unauthor|401|credential|auth/i.test(s) && !/model/i.test(s)) return `${info.cli} 에 로그인되어 있지 않습니다. 설정 → AI 연결에서 [로그인] 을 눌러 주세요.`
  if (/rate.?limit|quota|usage limit|429|exhaust|too many/i.test(s)) return `${info.cli} 구독 사용량 한도에 걸렸습니다. 한도가 풀린 뒤 다시 하거나 다른 서비스를 골라 주세요.`
  if (/model/i.test(s) && /(not found|not recognized|unknown|invalid|unsupported|not supported|does not exist|not available)/i.test(s)) return `${info.cli} 가 이 모델을 모릅니다. 설정 → AI 연결에서 "아래 [기본 모델] 이름을 그대로 넘기기" 를 끄고 [저장] 을 눌러 주세요. (${s.slice(0, 160)})`
  return `${info.cli} 오류: ${s.slice(0, 400) || '알 수 없는 오류'}`
}

/** agy 가 --model 로 넘긴 이름을 모른다고 거절함 — 답을 시작하기 전이라 모델 없이 다시 물어도 된다 */
class ModelRefused extends Error {}

/** agy 1.6: 'invalid model selection (--model "…"): model … is not recognized as a known model …' */
const AGY_MODEL_REFUSED = /invalid model selection|model\b.{0,120}\bis not recognized/i

/** agy 가 어떤 도구에도 내주지 않을 것 — 사용자의 agy 설정에서 허용해 두었어도 막기가 이긴다 */
const AGY_DENY = ['command(*)', 'read_file(*)', 'write_file(*)', 'mcp(*)', 'execute_url(*)', 'read_url(*)']
const AGY_AGENT = 'orbit-writer'

/**
 * agy 를 글만 쓰게 묶는다. 빈 임시 폴더에 이번 실행에만 쓰는 두 파일을 적고, 그것을 가리키는 인수를 돌려준다(사용자의 ~/.gemini 는 건드리지 않는다).
 *  - 에이전트: 쓸 수 있는 도구를 적은 것만으로 줄인다(검색을 켜면 search_web, 끄면 없음). 이미지 만들기 · 하위 에이전트 · 브라우저는 막기 규칙이 없어 이렇게 뺀다
 *  - 설정: 명령 · 파일 · 주소 열기 · MCP 막기
 * 파일을 못 쓰면 던진다 — 묶지 않은 채로 돌리지 않는다. agy 도 둘 중 하나를 못 찾으면 시작하지 않고 끝난다.
 */
function agyLock(cwd: string, web: boolean): string[] {
  const dir = path.join(cwd, '.agents', 'agents')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, `${AGY_AGENT}.md`),
    `---\nname: ${AGY_AGENT}\ndescription: Writes the final answer only.\ntools: [${web ? 'search_web' : ''}]\nexcludeDefaultComponents: true\nsubagent: false\nmainAgent: true\n---\nYou write the final answer to the request.\n`
  )
  fs.writeFileSync(path.join(cwd, 'settings.json'), JSON.stringify({ permissions: { deny: AGY_DENY }, toolPermission: 'request-review', agentMode: '' }))
  // 경로에 빈칸이 있어도 되게 작업 폴더 기준 이름으로 넘긴다
  return ['--agent', AGY_AGENT, '--settings', 'settings.json', '--sandbox', '--no-server', '--disable-slash-commands']
}

/** 한 줄씩 JSON 으로 읽는 도우미 */
function lineReader(onLine: (line: string) => void): { push: (chunk: string) => void; end: () => void } {
  let buf = ''
  return {
    push(chunk) {
      buf += chunk
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (line) onLine(line)
      }
    },
    end() {
      const line = buf.trim()
      buf = ''
      if (line) onLine(line)
    }
  }
}

/**
 * 질문 한 번을 보내고 답을 받는다. 멈추기(signal)로 끊으면 받은 데까지 돌려준다(stopped).
 * 프로그램이 없거나 로그인이 안 됐으면 알아듣기 쉬운 글로 던진다.
 */
export async function runSub(r: SubRun): Promise<{ text: string; stopped: boolean }> {
  const until = Date.now() + (r.timeoutMs ?? 10 * 60 * 1000)
  try {
    return await runOnce(r, until)
  } catch (e) {
    // 앱의 모델 이름을 agy 가 모르면 프로그램의 기본 모델로 한 번만 더
    if (!(e instanceof ModelRefused)) throw e
    if (r.signal?.aborted) return { text: '', stopped: true }
    return runOnce({ ...r, model: '' }, until)
  }
}

/** 프로그램을 한 번 돌린다. until 은 기다릴 수 있는 마지막 때(ms) */
async function runOnce(r: SubRun, until: number): Promise<{ text: string; stopped: boolean }> {
  const bin = findBin(BINS[r.provider])
  const info = SUB_INFO[r.provider]
  if (!bin) throw new Error(`${info.cli} 가 이 PC 에 없습니다. 설정 → AI 연결에서 설치 방법을 확인해 주세요.`)
  const model = safeModelArg(r.model)
  const prompt = flattenPrompt(r.system, r.turns, r.json, !!r.web)
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-sub-'))

  let args: string[]
  if (r.provider === 'claude') {
    args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--no-session-persistence', `--disallowedTools=Bash,Edit,Write,NotebookEdit,WebFetch,${r.web ? '' : 'WebSearch,'}Task,Read,Glob,Grep`]
    if (r.web) args.push('--allowedTools=WebSearch')
    if (model) args.push('--model', model)
  } else if (r.provider === 'openai') {
    args = ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--json']
    if (model) args.push('-m', model)
    if (r.web) args.push('-c', 'web_search=live')
    args.push('-') // 질문은 표준입력으로
  } else {
    args = ['--print=', '--input-format', 'stream-json', '--output-format', 'stream-json']
    try {
      args.push(...agyLock(cwd, !!r.web))
    } catch (e) {
      fs.rm(cwd, { recursive: true, force: true }, () => undefined)
      throw new Error(`${info.cli} 를 안전하게 묶는 설정을 만들지 못해 실행하지 않았습니다: ${e instanceof Error ? e.message : String(e)}`)
    }
    if (model) args.push('--model', model)
  }

  return new Promise((resolve, reject) => {
    let child: ChildProcess
    let timer: NodeJS.Timeout | undefined
    try {
      child = launch(bin, args, cwd)
    } catch (e) {
      cleanup()
      reject(new Error(`${info.cli} 를 실행하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`))
      return
    }
    let shown = '' // 화면에 보이는 답
    let final = '' // 끝났을 때 확정된 답
    let errText = ''
    let bareError = false // 까닭 없이 상태만 온 오류 — 까닭은 stderr 에 있을 수 있다
    let stderr = ''
    let stopped = false
    let settled = false

    function cleanup(): void {
      clearTimeout(timer)
      r.signal?.removeEventListener('abort', onAbort)
      fs.rm(cwd, { recursive: true, force: true }, () => undefined)
    }
    const settle = (fn: () => void): void => {
      if (settled) return
      settled = true
      cleanup()
      fn()
    }
    const show = (full: string): void => {
      shown = full
      r.onText?.(full)
    }
    const onAbort = (): void => {
      stopped = true
      killTree(child)
    }
    timer = setTimeout(() => {
      killTree(child)
      settle(() => reject(new Error(`${info.cli} 가 오래 답하지 않아 멈췄습니다.`)))
    }, Math.max(0, until - Date.now()))
    if (r.signal?.aborted) onAbort()
    else r.signal?.addEventListener('abort', onAbort)

    // 한 줄(JSON) 마다 — 프로그램마다 모양이 다르다
    const agyStep = new Map<number, string>()
    let agyCur = -1
    const lines = lineReader((line) => {
      let j: Record<string, unknown>
      try {
        j = JSON.parse(line) as Record<string, unknown>
      } catch {
        return
      }
      if (r.provider === 'claude') {
        if (j.type === 'stream_event') {
          const ev = j.event as { type?: string; delta?: { type?: string; text?: string } } | undefined
          if (ev?.type === 'message_start') show('')
          else if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') show(shown + (ev.delta.text ?? ''))
        } else if (j.type === 'assistant' && r.web) {
          const parts = (j.message as { content?: { type?: string; name?: string; input?: { query?: string } }[] } | undefined)?.content
          for (const p of Array.isArray(parts) ? parts : []) if (p.type === 'tool_use' && p.name === 'WebSearch') r.web(p.input?.query ?? '', false)
        } else if (j.type === 'result') {
          if (j.is_error === true) errText = String(j.result ?? j.error ?? '')
          else final = String(j.result ?? '')
        }
      } else if (r.provider === 'openai') {
        const item = j.item as { type?: string; text?: string; query?: string } | undefined
        if (r.web && item?.type === 'web_search') r.web(item.query ?? '', j.type === 'item.completed')
        if (j.type === 'item.completed' && item?.type === 'agent_message' && item.text) {
          final = item.text
          show(item.text)
        } else if (j.type === 'turn.failed' || j.type === 'error') {
          const m = (j.error as { message?: string } | undefined)?.message ?? (j.message as string | undefined)
          if (m) errText = m
        }
      } else if (j.event === 'step_update') {
        const s = j.step_update as { step_index?: number; step_type?: string; text_delta?: string; state?: string; tool_name?: string; tool_info?: { parameters?: { query?: string } } } | undefined
        if (r.web && s?.step_type === 'tool' && s.tool_name === 'search_web') r.web(s.tool_info?.parameters?.query ?? '', s.state !== 'ACTIVE')
        if (s?.step_type === 'agent_response' && typeof s.step_index === 'number' && s.text_delta) {
          // 도구를 쓰기 전 중얼거림이 섞이지 않게, 가장 새 응답 마디만 화면에 보인다
          agyStep.set(s.step_index, (agyStep.get(s.step_index) ?? '') + s.text_delta)
          // 새 마디에 아직 빈칸만 왔으면 앞 마디의 글을 그대로 둔다
          if (s.step_index > agyCur && agyStep.get(s.step_index)?.trim()) agyCur = s.step_index
          show((agyStep.get(agyCur) ?? '').trimStart())
        }
      } else if (j.event === 'result') {
        const res = j.result as { status?: string; response?: string; error?: string } | undefined
        if (res?.status && res.status !== 'SUCCESS') {
          errText = res.error || res.status
          bareError = !res.error
        } else final = res?.response ?? ''
        // 질문 하나에 답이 끝났으니 입력을 닫아 프로그램이 끝나게 한다
        child.stdin?.end()
      }
    })

    child.stdout?.on('data', (b: Buffer) => lines.push(b.toString('utf8')))
    child.stderr?.on('data', (b: Buffer) => {
      stderr = (stderr + b.toString('utf8')).slice(-4000)
    })
    child.on('error', (e) => settle(() => reject(new Error(`${info.cli} 를 실행하지 못했습니다: ${e.message}`))))
    child.on('close', (code) => {
      lines.end()
      settle(() => {
        const text = final.trim() || shown.trim()
        if (bareError && stderr.trim()) errText = stderr
        if (stopped) return resolve({ text, stopped: true })
        if (r.provider === 'gemini' && model && !text && AGY_MODEL_REFUSED.test(errText || stderr)) return reject(new ModelRefused(tidyError(r.provider, errText || stderr)))
        if (errText) return reject(new Error(tidyError(r.provider, errText)))
        if (!text) return reject(new Error(code === 0 ? `${info.cli} 가 빈 답을 보냈습니다.` : tidyError(r.provider, stderr || `종료 코드 ${code}`)))
        resolve({ text, stopped: false })
      })
    })

    // 질문 보내기
    try {
      if (r.provider === 'gemini') {
        // 모델을 거절하면 질문을 다 읽기 전에 끝날 수 있다 — 그때의 쓰기 오류는 close 에서 정리된다
        child.stdin?.on('error', () => undefined)
        // agy 는 표준입력으로 JSON 한 줄을 받는다. 닫지 않고 두면 계속 기다리므로 result 를 받으면 닫는다
        child.stdin?.write(JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n')
      } else {
        child.stdin?.end(prompt)
      }
    } catch {
      // 닫힌 입력 — close 에서 정리된다
    }
  })
}
