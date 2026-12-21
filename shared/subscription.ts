/**
 * 구독 로그인 (3.9.0~) — API 키 대신, 이 PC 에 깔려 있는 각 회사의 공식 프로그램(CLI)에 로그인해 둔 구독으로 AI 를 쓴다.
 *  - OpenAI(ChatGPT 구독)  → codex
 *  - Claude(Pro · Max 구독) → claude
 *  - Gemini(Google 구독)    → agy (Antigravity)
 * 이 프로그램은 로그인 정보(토큰)를 직접 만지지 않는다. 공식 프로그램을 불러 질문만 넘기고 답을 받는다.
 * 화면(렌더러)과 메인이 함께 쓰므로 Node · Electron 을 부르지 않는 순수한 규칙만 둔다.
 */

export type SubProvider = 'openai' | 'claude' | 'gemini'

export const SUB_PROVIDERS: readonly SubProvider[] = ['gemini', 'openai', 'claude']

/** 서비스별 안내 — 어떤 구독이고 어떤 프로그램이 필요한지 */
export const SUB_INFO: Record<SubProvider, { plan: string; cli: string; bin: string; install: string; installUrl: string; login: string }> = {
  openai: {
    plan: 'ChatGPT Plus · Pro · Business 구독',
    cli: 'Codex',
    bin: 'codex',
    install: 'npm install -g @openai/codex',
    installUrl: 'https://developers.openai.com/codex/cli',
    login: 'codex login'
  },
  claude: {
    plan: 'Claude Pro · Max 구독',
    cli: 'Claude Code',
    bin: 'claude',
    install: 'npm install -g @anthropic-ai/claude-code',
    installUrl: 'https://docs.claude.com/en/docs/claude-code/setup',
    login: 'claude auth login'
  },
  gemini: {
    plan: 'Google AI Pro · Ultra 구독',
    cli: 'Antigravity (agy)',
    bin: 'agy',
    install: 'antigravity.google 에서 내려받아 설치',
    installUrl: 'https://antigravity.google',
    login: 'agy login'
  }
}

/** 구독 로그인으로 쓰기로 한 서비스 (이 PC 의 설정) */
export type SubLogin = Partial<Record<SubProvider, boolean>>

export interface SubSettings {
  sub_login?: SubLogin
}

export function isSubProvider(p: string): p is SubProvider {
  return p === 'openai' || p === 'claude' || p === 'gemini'
}

/** 이 서비스를 구독 로그인으로 쓰는가 */
export function subOn(l: SubSettings | null | undefined, p: string): boolean {
  return isSubProvider(p) && l?.sub_login?.[p] === true
}

/**
 * 모델 이름을 공식 프로그램에 넘겨도 되는 모양인가 — 명령줄에 들어가므로 낱말 · 숫자 · . _ : - / 만.
 * 이 밖의 글자가 섞이면 넘기지 않고 프로그램의 기본 모델로 둔다.
 */
export function safeModelArg(model: string | null | undefined): string {
  const m = (model ?? '').trim()
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/.test(m) ? m : ''
}

/** 글로 묻는 기능에서 OpenAI · Claude 를 쓸 수 있는가 — 키가 있거나 구독 로그인을 켰거나 */
export function keyReady(l: (SubSettings & { openai_key?: string; claude_key?: string }) | null | undefined, p: 'openai' | 'claude'): boolean {
  if (!l) return false
  return subOn(l, p) || !!(p === 'openai' ? l.openai_key : l.claude_key)?.trim()
}

/** 설정 화면 · 연결 확인이 보는 공식 프로그램 상태 */
export interface SubStatus {
  provider: SubProvider
  /** 프로그램이 이 PC 에 있는가 */
  installed: boolean
  /** 찾은 위치 (설치 안 됐으면 빈 글) */
  path: string
  /** true 로그인됨 · false 안 됨 · null 알 수 없음(상태 확인 명령이 없거나 실패) */
  loggedIn: boolean | null
  /** 사람이 읽을 한 줄 (남은 사용량 · 계정 · 안내) */
  detail: string
}

/** 모델 고르개 · 안내가 쓰는 한 줄 */
export function subBadge(l: SubSettings | null | undefined, p: string): string {
  return subOn(l, p) ? '구독 로그인' : ''
}
