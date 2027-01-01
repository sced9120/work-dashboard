/**
 * 구독 로그인 (3.9.0~) — API 키 대신, 이 PC 에 깔려 있는 각 회사의 공식 프로그램(CLI)에 로그인해 둔 구독으로 AI 를 쓴다.
 *  - OpenAI(ChatGPT 구독)  → codex
 *  - Claude(Pro · Max 구독) → claude
 *  - Gemini(Google 구독)    → agy (Antigravity)
 * 이 프로그램은 로그인 정보(토큰)를 직접 만지지 않는다. 공식 프로그램을 불러 질문만 넘기고 답을 받는다.
 * 화면(렌더러)과 메인이 함께 쓰므로 Node · Electron 을 부르지 않는 순수한 규칙만 둔다.
 */

import type { AiFeature, LocalSettings, ModelChoice, Provider } from './types'
import { DEFAULT_MODELS, isAutoModel } from './types'

export type SubProvider = 'openai' | 'claude' | 'gemini'

export const SUB_PROVIDERS: readonly SubProvider[] = ['gemini', 'openai', 'claude']

/** 서비스별 안내 — 어떤 구독이고 어떤 프로그램이 필요한지. install 은 윈도우 PowerShell 에 붙여 넣는 공식 설치 명령(Node.js 없이 된다) */
export const SUB_INFO: Record<SubProvider, { plan: string; cli: string; bin: string; install: string; installUrl: string; login: string }> = {
  openai: {
    plan: 'ChatGPT Plus · Pro · Business 구독',
    cli: 'Codex',
    bin: 'codex',
    install: 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"',
    installUrl: 'https://learn.chatgpt.com/docs/codex/cli',
    login: 'codex login'
  },
  claude: {
    plan: 'Claude Pro · Max 구독',
    cli: 'Claude Code',
    bin: 'claude',
    install: 'irm https://claude.ai/install.ps1 | iex',
    installUrl: 'https://code.claude.com/docs/en/setup',
    login: 'claude auth login'
  },
  gemini: {
    plan: 'Google AI Pro · Ultra 구독',
    cli: 'Antigravity (agy)',
    bin: 'agy',
    install: 'irm https://antigravity.google/cli/install.ps1 | iex',
    installUrl: 'https://antigravity.google/docs/cli',
    login: 'agy login'
  }
}

/** 구독으로 사진 · PDF 까지 보낼 수 있는 서비스 — 실제로 전달되는 것을 확인한 프로그램만 (agy) */
export const SUB_FILE_PROVIDER: SubProvider = 'gemini'
/** 구독으로 보낼 수 있는 파일 형식 → 임시 복사본의 확장자 */
export const SUB_FILE_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
/** 사진 · 스캔을 읽는 화면의 안내 — 공식 프로그램이 이 PC 에 남기는 것 */
export const SUB_FILE_NOTE =
  'Antigravity 프로그램은 주고받은 대화와 보낸 사진 · PDF 의 사본을 이 PC 의 사용자 폴더 안 .gemini/antigravity-cli 에 따로 남깁니다. 오르빗이 만든 임시 복사본은 바로 지우지만, 그쪽에 남은 것은 오르빗이 지우지 못합니다.'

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

/** 사진 · 스캔을 읽는 기능(문서 스캔 · 폴더째 정리)을 구독으로 할 것인가 — 쓸 수 있는 API 키가 하나도 없을 때만. 키가 있으면 지금처럼 키를 쓴다 */
export function filesViaSub(l: SubSettings | null | undefined, anyKey: boolean): boolean {
  return !anyKey && subOn(l, SUB_FILE_PROVIDER)
}

/** 이 모델로 보내면 사진 · PDF 가 구독 프로그램에 남는가 — 보내기 전에 SUB_FILE_NOTE 를 보일 때 */
export const filesGoSub = (c: ModelChoice | null | undefined): boolean => c?.sub === true && c.provider === SUB_FILE_PROVIDER

/**
 * agy 의 read_file 한 번에 실제로 열리는 PDF 쪽 [처음, 끝] (1.6.7 에서 재어 봄).
 * 처음 · 끝을 다 적으면 100쪽까지. 하나만 적으면 그쪽에서 10쪽(끝만 적으면 그 끝까지의 10쪽), 안 적으면 앞 10쪽.
 */
export function agyPagesOpened(pages: number, start?: number, end?: number): [number, number] {
  const from = Math.max(1, start ?? (end ? end - 9 : 1))
  const to = Math.min(pages, end ?? from + 9, from + 99)
  return [from, to]
}

/** 나머지도 똑같이 실패할 구독 오류인가 — 한도 · 로그인 · 설치 (여러 건을 차례로 읽을 때 여기서 멈춘다) */
export const subHalts = (message: string): boolean => /구독 사용량 한도|로그인되어 있지 않습니다|이 PC 에 없습니다|안전하게 묶는 설정/.test(message)

/**
 * 모델 이름을 공식 프로그램에 넘겨도 되는 모양인가 — 명령줄에 들어가므로 낱말 · 숫자 · . _ : - / 만.
 * 이 밖의 글자가 섞이면 넘기지 않고 프로그램의 기본 모델로 둔다.
 */
export function safeModelArg(model: string | null | undefined): string {
  const m = (model ?? '').trim()
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/.test(m) ? m : ''
}

/* ---------- 구독에서 쓸 수 있는 모델 (3.9.14~) ---------- */

/** agy 에 물어보지 못했을 때의 Gemini 목록. 앞의 것이 기본 */
export const SUB_GEMINI_MODELS = ['gemini-4-neon', 'gemini-helium', 'gemini-4-hydrogen'] as const
/** Claude Code 의 공식 별칭 — 그 등급의 최신 모델로 알아서 이어진다 */
export const SUB_CLAUDE_MODELS = ['opus', 'sonnet', 'haiku', 'fable'] as const

/** agy 모델 이름 끝의 생각 정도 */
const AGY_EFFORT = /-(minimal|low|medium|high|xhigh|max)$/i

/**
 * `agy models` 가 적은 글 → 기본 이름들(적힌 차례 · 중복 없음). 한 줄이 "gemini-4-neon-high<탭>Gemini Neon (High)" 모양이다.
 * 생각 정도(-high …)는 떼고 Gemini 만 남긴다. Carbon 은 목록에 나와도 Pro 구독에서는 쓸 수 없어 뺀다.
 */
export function parseAgyModels(text: string): string[] {
  const out: string[] = []
  for (const line of String(text ?? '').replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    const id = line.trim().split(/\s+/)[0].toLowerCase()
    if (!/^gemini-[a-z0-9][a-z0-9.-]{0,60}$/.test(id) || /orchestrator|carbon/.test(id)) continue
    const base = id.replace(AGY_EFFORT, '')
    if (!out.includes(base)) out.push(base)
  }
  return out
}

type Models = Pick<LocalSettings, 'provider' | 'openai_model' | 'gemini_model' | 'claude_model' | 'exaone_model' | 'feature_models' | 'sub_login' | 'sub_models' | 'sub_feature_models'>

const claudeAlias = (m: string): string => /(opus|sonnet|haiku|fable)/i.exec(m)?.[1].toLowerCase() ?? ''

/** 구독 프로그램만 아는 이름인가 — API · Vertex 로 보내면 안 된다 */
function subOnlyName(p: Provider, m: string): boolean {
  if (p === 'claude') return (SUB_CLAUDE_MODELS as readonly string[]).includes(m.toLowerCase())
  return p === 'gemini' && AGY_EFFORT.test(m)
}

/** 서비스의 기본 모델. 구독을 켠 서비스는 구독용 기본 모델. api 면 구독을 켰어도 API 용(사진 · PDF 를 읽는 기능) */
export function defaultModelOf(l: Models, p: Provider, api = false): string {
  const own = p === 'openai' ? l.openai_model : p === 'claude' ? l.claude_model : p === 'exaone' ? l.exaone_model : l.gemini_model
  if (!api && isSubProvider(p) && subOn(l, p)) {
    const sub = l.sub_models?.[p]
    if (sub) return sub
    if (p === 'gemini') return SUB_GEMINI_MODELS[0]
    if (p === 'claude') return claudeAlias(own ?? '') || 'sonnet'
  }
  return own && !subOnlyName(p, own) ? own : DEFAULT_MODELS[p]
}

/**
 * 고른 모델을 지금 연결(구독 · API)에 맞춘다. 구독을 켜고 끄는 사이 열려 있던 화면이 들고 있던 이름이나
 * 예전에 저장한 이름이 다른 쪽으로 새지 않게, 맞지 않으면 그 서비스의 기본 모델로 바꾼다.
 */
export function fitChoice(l: Models, c: ModelChoice, api = false): ModelChoice {
  const { provider: p, model } = c
  if (api || !subOn(l, p)) return { provider: p, model: c.sub || subOnlyName(p, model) ? defaultModelOf(l, p, api) : model }
  // 자동 모델은 API 로 쓸 때만 있다
  if (isAutoModel(model)) return { provider: p, model: defaultModelOf(l, p), sub: true }
  if (c.sub || p === 'openai') return { provider: p, model, sub: true }
  return { provider: p, model: (p === 'claude' && claudeAlias(model)) || defaultModelOf(l, p), sub: true }
}

/** 이 기능에 저장해 둔 선택 — 구독에서 고른 것이 있고 그 구독을 쓰고 있으면 그것, 아니면 API 용 선택. 없으면 null */
export function savedChoice(l: Models, feature: AiFeature, api = false): ModelChoice | null {
  const s = l.sub_feature_models?.[feature]
  if (!api && s?.model && subOn(l, s.provider)) return fitChoice(l, { ...s, sub: true })
  const f = l.feature_models?.[feature]
  return f?.model ? fitChoice(l, f, api) : null
}

/** 화면에서 고른 것을 저장할 모양으로. 구독에서 고른 것은 API 용 선택을 덮어쓰지 않는다 */
export function withChoice<T extends Models>(l: T, feature: AiFeature, c: ModelChoice): T {
  const sub = { ...(l.sub_feature_models ?? {}) }
  if (c.sub) return { ...l, sub_feature_models: { ...sub, [feature]: { provider: c.provider, model: c.model } } }
  delete sub[feature]
  return { ...l, sub_feature_models: sub, feature_models: { ...(l.feature_models ?? {}), [feature]: { provider: c.provider, model: c.model } } }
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

/** 저장된 PATH 를 다시 읽은 결과를 앞서 안 것에 더한다 — 이번에 답이 늦어 빈 것이 와도 잊지 않는다 */
export const addDirs = (have: string[], got: string[]): string[] => [...new Set([...have, ...got])]

/** 프로그램을 돌릴 환경 — 새로 안 폴더를 PATH 뒤에 붙인다(오르빗을 켠 뒤에 설치한 것끼리도 서로 찾게) */
export function withDirs(env: Record<string, string | undefined>, dirs: string[], sep: string): Record<string, string | undefined> {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const now = (env[key] ?? '').split(sep).filter(Boolean)
  const more = dirs.filter((d) => !now.some((n) => n.toLowerCase() === d.toLowerCase()))
  return more.length ? { ...env, [key]: [...now, ...more].join(sep) } : env
}

/** `reg query … /v Path` 의 글에서 폴더들 — %이름% 은 env 로 푼다 */
export function savedPathDirs(text: string, env: Record<string, string | undefined>): string[] {
  const names = new Map(Object.entries(env).map(([k, v]) => [k.toUpperCase(), v]))
  return (/REG_(?:EXPAND_)?SZ[ \t]+(.+)/.exec(text)?.[1] ?? '')
    .split(';')
    .map((d) => d.trim().replace(/^"|"$/g, '').replace(/%([^%]+)%/g, (all, k: string) => names.get(k.toUpperCase()) ?? all))
    .filter(Boolean)
}
