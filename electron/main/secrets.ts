import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type {
  AiFeature,
  CustomModels,
  FeatureModels,
  HiddenModels,
  LocalSettings,
  ModelChoice,
  Provider
} from '../../shared/types'
import { cleanWords } from '../../shared/privacy'
import { DEFAULT_MODELS, MODEL_UPGRADES, isAutoModel } from '../../shared/types'

/** 자동 모델 이름은 업무 도우미 전용 — 설정의 기본 모델로는 받지 않는다 */
const concrete = (m: string | undefined, d: string): string => (m && !isAutoModel(m) ? m : d)

/**
 * 모델 기본값을 몇 번째로 바꿨는지. 저장된 값이 이보다 낮으면 예전 기본 모델을 같은 등급의 새 모델로 한 번 바꾼다.
 * 2 = v3.3.1 (GPT-6 · Claude 5.5) · 4 = v3.9.14 (GPT-6.2 · Claude 5.6 · K-EXAONE, Gemini 도 함께). 저장할 때 늘 이 값을 적으므로, 그 뒤에 사람이 고른 예전 모델은 건드리지 않는다.
 */
const MODELS_REV = 4

/**
 * API 키는 인수인계 DB가 아니라 이 PC에만 저장한다.
 * 가능하면 OS 키체인(Windows DPAPI / macOS Keychain)으로 암호화하고,
 * 그게 불가능한 환경이면 평문으로 떨어뜨리되 그 사실을 앱에서 알려 준다.
 */

const DEFAULTS: LocalSettings = {
  provider: 'gemini',
  openai_key: '',
  gemini_key: '',
  gemini_mode: 'key',
  vertex_project: '',
  vertex_location: 'global',
  vertex_email: '',
  vertex_sa: '',
  vertex_express_key: '',
  claude_key: '',
  exaone_key: '',
  openai_model: DEFAULT_MODELS.openai,
  gemini_model: DEFAULT_MODELS.gemini,
  claude_model: DEFAULT_MODELS.claude,
  exaone_model: DEFAULT_MODELS.exaone,
  feature_models: {},
  custom_models: {},
  hidden_models: {},
  // 알림·트레이·자동실행은 기본으로 꺼 둔다.
  // 학교 PC에서 모르는 사이에 뭔가 상주하고 있으면 당황스럽기 때문이다.
  notify_deadlines: false,
  notify_days: 3,
  keep_in_tray: false,
  open_at_login: false,
  // 자동 실행으로 켜져도 창을 띄운다. 트레이에만 숨어 있으면 켜진 줄 모르고 지나치기 쉽다.
  start_hidden: false,
  neis_key: '',
  gcal_url: '',
  relay_url: '',
  relay_key: '',
  relay_nkey: ''
}

interface StoredShape {
  provider?: string
  gemini_mode?: string
  vertex_project?: string
  vertex_location?: string
  vertex_email?: string
  models_rev?: number
  openai_model?: string
  gemini_model?: string
  claude_model?: string
  exaone_model?: string
  feature_models?: Record<string, { provider?: string; model?: string }>
  sub_login?: Record<string, unknown>
  sub_use_model?: boolean
  ai_intro_hidden?: boolean
  copies_limit_mb?: number
  sub_models?: Record<string, unknown>
  sub_feature_models?: Record<string, { provider?: string; model?: string }>
  custom_models?: Record<string, unknown>
  hidden_models?: Record<string, unknown>
  notify_deadlines?: boolean
  notify_days?: number
  keep_in_tray?: boolean
  open_at_login?: boolean
  start_hidden?: boolean
  /** base64로 인코딩된 암호문 */
  enc?: { openai_key?: string; gemini_key?: string; claude_key?: string; exaone_key?: string; neis_key?: string; gcal_url?: string; relay_url?: string; relay_key?: string; relay_nkey?: string; privacy_words?: string; vertex_sa?: string; vertex_express_key?: string }
  /** 암호화를 못 쓰는 환경일 때만 사용 */
  plain?: { openai_key?: string; gemini_key?: string; claude_key?: string; exaone_key?: string; neis_key?: string; gcal_url?: string; relay_url?: string; relay_key?: string; relay_nkey?: string; privacy_words?: string; vertex_sa?: string; vertex_express_key?: string }
}

/** 구독 로그인 표시 — 알려진 서비스의 true 만 남긴다 */
function coerceSubLogin(raw: Record<string, unknown> | undefined): NonNullable<LocalSettings['sub_login']> {
  const out: NonNullable<LocalSettings['sub_login']> = {}
  if (raw && typeof raw === 'object') for (const p of ['openai', 'claude', 'gemini'] as const) if (raw[p] === true) out[p] = true
  return out
}

/** 구독용 기본 모델 — 알려진 서비스의 이름만 남긴다 */
function coerceSubModels(raw: Record<string, unknown> | undefined): NonNullable<LocalSettings['sub_models']> {
  const out: NonNullable<LocalSettings['sub_models']> = {}
  if (raw && typeof raw === 'object')
    for (const p of ['openai', 'claude', 'gemini'] as const) {
      const m = raw[p]
      if (typeof m === 'string' && m.trim()) out[p] = m.trim().slice(0, 100)
    }
  return out
}

function coerceProvider(p: string | undefined): Provider {
  return p === 'openai' || p === 'claude' || p === 'exaone' ? p : 'gemini'
}

/** 저장된 값 중 형식이 맞는 것만 남긴다. 잘못된 항목은 조용히 무시. */
function coerceFeatureModels(raw: StoredShape['feature_models']): FeatureModels {
  if (!raw || typeof raw !== 'object') return {}
  const out: FeatureModels = {}
  const keys: AiFeature[] = ['analyze', 'summary', 'scenario', 'chat', 'batch', 'seteuk']
  for (const k of keys) {
    const v = raw[k]
    if (v && typeof v.model === 'string' && v.model.trim()) {
      const choice: ModelChoice = { provider: coerceProvider(v.provider), model: v.model.trim() }
      out[k] = choice
    }
  }
  return out
}

/**
 * 서비스별 문자열 배열만 남긴다. 빈 값·중복은 버리고, 지나치게 길면 자른다.
 * custom_models 와 hidden_models 가 같은 모양이라 둘 다 이걸로 검사한다.
 */
function coerceModelList(raw: Record<string, unknown> | undefined): CustomModels & HiddenModels {
  if (!raw || typeof raw !== 'object') return {}
  const out: CustomModels = {}
  for (const p of ['gemini', 'openai', 'claude', 'exaone'] as Provider[]) {
    const list = raw[p]
    if (!Array.isArray(list)) continue
    const names: string[] = []
    for (const item of list) {
      if (typeof item !== 'string') continue
      const m = item.trim().slice(0, 100)
      if (m && !names.includes(m)) names.push(m)
    }
    if (names.length) out[p] = names.slice(0, 50)
  }
  return out
}

function filePath(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

export function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

function read(): StoredShape {
  try {
    return JSON.parse(fs.readFileSync(filePath(), 'utf-8')) as StoredShape
  } catch {
    return {}
  }
}

function decrypt(value: string | undefined): string {
  if (!value) return ''
  try {
    return safeStorage.decryptString(Buffer.from(value, 'base64'))
  } catch {
    return ''
  }
}

/**
 * 마지막으로 읽어 둔 설정.
 *
 * 이 함수는 한 번 저장할 때마다 네 번 넘게 불린다(저장 → 반영 → 트레이 → 알림).
 * 그때마다 파일을 읽고 키 3개를 복호화하면 모델을 고르는 것만으로도 눈에 띄게 느리다.
 * settings.json 을 쓰는 것은 이 프로그램뿐이므로 읽은 값을 그대로 들고 있어도 된다.
 * 저장할 때 비우고, 다음 읽기에서 한 번만 다시 만든다.
 *
 * 돌려주는 객체는 읽기 전용으로 다뤄야 한다. 고치려면 복사해서 saveLocalSettings 로 넘긴다.
 */
let cached: LocalSettings | null = null

export function loadLocalSettings(): LocalSettings {
  if (cached) return cached
  cached = readLocalSettings()
  return cached
}

/** 예전 기본 모델이면 새 모델로 (아직 바꾸지 않은 설정 파일만) */
function upgradeModels(raw: StoredShape): StoredShape {
  if ((raw.models_rev ?? 0) >= MODELS_REV) return raw
  const up = (m: string | undefined): string | undefined => (m && MODEL_UPGRADES[m]) || m
  const upAll = (f: StoredShape['feature_models']): StoredShape['feature_models'] =>
    f && typeof f === 'object' ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v && typeof v === 'object' ? { ...v, model: up(v.model) } : v])) : undefined
  return {
    ...raw,
    openai_model: up(raw.openai_model),
    gemini_model: up(raw.gemini_model),
    claude_model: up(raw.claude_model),
    exaone_model: up(raw.exaone_model),
    feature_models: upAll(raw.feature_models)
  }
}

function readLocalSettings(): LocalSettings {
  const raw = upgradeModels(read())
  const useEnc = encryptionAvailable()

  const openai_key = useEnc ? decrypt(raw.enc?.openai_key) : (raw.plain?.openai_key ?? '')
  const gemini_key = useEnc ? decrypt(raw.enc?.gemini_key) : (raw.plain?.gemini_key ?? '')
  const claude_key = useEnc ? decrypt(raw.enc?.claude_key) : (raw.plain?.claude_key ?? '')
  const exaone_key = useEnc ? decrypt(raw.enc?.exaone_key) : (raw.plain?.exaone_key ?? '')
  const neis_key = useEnc ? decrypt(raw.enc?.neis_key) : (raw.plain?.neis_key ?? '')
  const gcal_url = useEnc ? decrypt(raw.enc?.gcal_url) : (raw.plain?.gcal_url ?? '')
  const relay_url = useEnc ? decrypt(raw.enc?.relay_url) : (raw.plain?.relay_url ?? '')
  const relay_key = useEnc ? decrypt(raw.enc?.relay_key) : (raw.plain?.relay_key ?? '')
  const relay_nkey = useEnc ? decrypt(raw.enc?.relay_nkey) : (raw.plain?.relay_nkey ?? '')
  const vertex_sa = useEnc ? decrypt(raw.enc?.vertex_sa) : (raw.plain?.vertex_sa ?? '')
  const vertex_express_key = useEnc ? decrypt(raw.enc?.vertex_express_key) : (raw.plain?.vertex_express_key ?? '')

  return {
    provider: coerceProvider(raw.provider),
    openai_key,
    gemini_key,
    gemini_mode: raw.gemini_mode === 'vertex' || raw.gemini_mode === 'express' ? raw.gemini_mode : 'key',
    vertex_project: (raw.vertex_project ?? '').trim(),
    vertex_location: (raw.vertex_location ?? '').trim() || DEFAULTS.vertex_location,
    vertex_email: raw.vertex_email ?? '',
    vertex_sa,
    vertex_express_key,
    claude_key,
    exaone_key,
    openai_model: concrete(raw.openai_model, DEFAULTS.openai_model),
    gemini_model: concrete(raw.gemini_model, DEFAULTS.gemini_model),
    claude_model: raw.claude_model || DEFAULTS.claude_model,
    exaone_model: raw.exaone_model || DEFAULTS.exaone_model,
    feature_models: coerceFeatureModels(raw.feature_models),
    sub_login: coerceSubLogin(raw.sub_login),
    sub_use_model: raw.sub_use_model === true,
    ai_intro_hidden: raw.ai_intro_hidden === true,
    copies_limit_mb: copiesLimit(raw.copies_limit_mb),
    sub_models: coerceSubModels(raw.sub_models),
    sub_feature_models: coerceFeatureModels(raw.sub_feature_models),
    custom_models: coerceModelList(raw.custom_models),
    hidden_models: coerceModelList(raw.hidden_models),
    notify_deadlines: raw.notify_deadlines ?? DEFAULTS.notify_deadlines,
    notify_days: raw.notify_days ?? DEFAULTS.notify_days,
    keep_in_tray: raw.keep_in_tray ?? DEFAULTS.keep_in_tray,
    open_at_login: raw.open_at_login ?? DEFAULTS.open_at_login,
    start_hidden: raw.start_hidden ?? DEFAULTS.start_hidden,
    neis_key,
    gcal_url,
    relay_url,
    relay_key,
    relay_nkey,
    ...readWords(useEnc ? decrypt(raw.enc?.privacy_words) : (raw.plain?.privacy_words ?? ''))
  }
}

/** 더 가릴 말 · 가리지 않을 말 — 한 덩어리로 적어 둔다 */
function readWords(raw: string): { privacy_more: string[]; privacy_keep: string[] } {
  try {
    const v = JSON.parse(raw || '{}') as { more?: unknown; keep?: unknown }
    return { privacy_more: cleanWords(v.more), privacy_keep: cleanWords(v.keep) }
  } catch {
    return { privacy_more: [], privacy_keep: [] }
  }
}

/**
 * 화면(렌더러)으로 보내는 모양 — 서비스 계정 비밀 키와 Express 키는 빼고 "있다 · 없다" 표시만 남긴다.
 * (다른 API 키와 달리 이 둘은 화면으로 내려가지 않는다. 화면이 저장할 때 빠져 있으면 저장돼 있던 값을 그대로 둔다.)
 */
export function localForRenderer(s: LocalSettings): LocalSettings {
  const { vertex_sa, vertex_express_key, privacy_more: _more, privacy_keep: _keep, ...rest } = s
  return { ...rest, vertex_sa_set: !!(vertex_sa ?? '').trim(), vertex_express_key_set: !!(vertex_express_key ?? '').trim() }
}

/** 구독 프로그램 사본 알림 기준(MB) — 0 은 끄기. 정해 둔 값만, 없으면 1GB (3.9.16~) */
function copiesLimit(v: unknown): number {
  return typeof v === 'number' && [0, 500, 1024, 2048].includes(v) ? v : 1024
}

export function saveLocalSettings(next: LocalSettings): void {
  const useEnc = encryptionAvailable()
  // undefined 는 "건드리지 않음" — 화면에서 온 저장은 이 둘을 싣지 않으므로 저장돼 있던 값을 지킨다. 빈 문자열이면 지운다.
  const prev = loadLocalSettings()
  const vertex_sa = next.vertex_sa === undefined ? (prev.vertex_sa ?? '') : next.vertex_sa
  const vertex_express_key = next.vertex_express_key === undefined ? (prev.vertex_express_key ?? '') : next.vertex_express_key.trim()
  const more = next.privacy_more ?? prev.privacy_more ?? []
  const keep = next.privacy_keep ?? prev.privacy_keep ?? []
  const privacy_words = more.length || keep.length ? JSON.stringify({ more, keep }) : ''
  const out: StoredShape = {
    provider: next.provider,
    gemini_mode: next.gemini_mode === 'vertex' || next.gemini_mode === 'express' ? next.gemini_mode : 'key',
    vertex_project: (next.vertex_project ?? '').trim(),
    vertex_location: (next.vertex_location ?? '').trim() || DEFAULTS.vertex_location,
    vertex_email: vertex_sa ? (next.vertex_email ?? '') : '',
    models_rev: MODELS_REV,
    openai_model: concrete(next.openai_model, DEFAULTS.openai_model),
    gemini_model: concrete(next.gemini_model, DEFAULTS.gemini_model),
    claude_model: next.claude_model || DEFAULTS.claude_model,
    exaone_model: next.exaone_model || DEFAULTS.exaone_model,
    feature_models: next.feature_models ?? {},
    sub_login: coerceSubLogin(next.sub_login),
    sub_use_model: next.sub_use_model === true,
    ai_intro_hidden: next.ai_intro_hidden === true,
    copies_limit_mb: copiesLimit(next.copies_limit_mb),
    sub_models: coerceSubModels(next.sub_models),
    sub_feature_models: coerceFeatureModels(next.sub_feature_models),
    custom_models: next.custom_models ?? {},
    hidden_models: next.hidden_models ?? {},
    notify_deadlines: next.notify_deadlines,
    notify_days: next.notify_days || DEFAULTS.notify_days,
    keep_in_tray: next.keep_in_tray,
    open_at_login: next.open_at_login,
    start_hidden: next.start_hidden
  }

  const enc = (v: string): string => (v ? safeStorage.encryptString(v).toString('base64') : '')

  if (useEnc) {
    out.enc = {
      openai_key: enc(next.openai_key),
      gemini_key: enc(next.gemini_key),
      claude_key: enc(next.claude_key),
      exaone_key: enc(next.exaone_key ?? ''),
      neis_key: enc(next.neis_key ?? ''),
      gcal_url: enc(next.gcal_url ?? ''),
      relay_url: enc(next.relay_url ?? ''),
      relay_key: enc(next.relay_key ?? ''),
      relay_nkey: enc(next.relay_nkey ?? ''),
      privacy_words: enc(privacy_words),
      vertex_sa: enc(vertex_sa),
      vertex_express_key: enc(vertex_express_key)
    }
  } else {
    out.plain = {
      openai_key: next.openai_key,
      gemini_key: next.gemini_key,
      claude_key: next.claude_key,
      exaone_key: next.exaone_key ?? '',
      neis_key: next.neis_key ?? '',
      gcal_url: next.gcal_url ?? '',
      relay_url: next.relay_url ?? '',
      relay_key: next.relay_key ?? '',
      relay_nkey: next.relay_nkey ?? '',
      privacy_words,
      vertex_sa,
      vertex_express_key
    }
  }

  const target = filePath()
  const tmp = `${target}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2), { mode: 0o600 })
  fs.renameSync(tmp, target)

  // 저장한 값은 기본값 보정을 거쳐야 하므로, 그대로 캐시에 넣지 않고 비우기만 한다.
  // 다음 읽기에서 파일 기준으로 한 번만 다시 만든다.
  cached = null
}
