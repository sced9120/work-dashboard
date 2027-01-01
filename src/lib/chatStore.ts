import { useSyncExternalStore } from 'react'
import type { ChatAttachment, ChatMeta, ChatMode, ChatMsgBase, ChatPreset, ChatRecord, ChatSendTurn } from '../../shared/chat'
import { BUILTIN_PRESETS, chatTitle } from '../../shared/chat'
import type { DocRequest, PlanItem } from '../../shared/agent'
import { buildPlan, placeSteps, splitAnswer } from '../../shared/agent'
import { asksFlow, basisOf, flowBlock, flowNudge, resolveBasis, type FlowPlan, type FlowRead } from '../../shared/flowspec'
import { eventsChanged } from './events'
import { ATT_RECORDS_KEY, defaultProof, readRecords, upsertRecords } from '../../shared/attendance'
import type { AttRecord } from '../../shared/attendance'
import type { FormRef, HwpForm, HwpKind } from '../../shared/hwpform'
import type { ModelChoice } from '../../shared/types'
import type { WebInfo } from '../../shared/websearch'
import { stripCites } from '../../shared/websearch'
import type { WorkStep } from '../../shared/steps'
import { applyStep, failSteps, finishSteps } from '../../shared/steps'

/**
 * 업무 도우미 대화 — 화면 밖에 둔다. 다른 화면으로 가도 받던 답은 계속 받고, 다 받으면 그 대화에 저장된다.
 * 대화는 메인이 이 PC 의 chats/ 폴더에 대화마다 파일로 둔다(인수인계 파일에는 들어가지 않는다).
 */

/** 도우미가 내민 한글 파일 만들기 부탁과, 그것을 어느 양식으로 알아들었는지 */
export interface ChatDoc {
  req: DocRequest
  /** 찾은 양식. 양식 없이 만들거나 못 찾았으면 null */
  ref: FormRef | null
  kind: HwpKind | null
  formName: string
  /** [이 내용으로 다시 쓰기] 를 누를 때마다 늘려 확인 카드를 새로 그린다 */
  round: number
  /** 양식 없이 저장한 곳 */
  saved?: string
}

/** 도우미가 그린 워크플로우 */
export interface ChatFlow {
  plan: FlowPlan
  /** 길이 끊긴 그림이라 한 줄로 폈는지 */
  line?: boolean
  /** 저장한 자유 메모장 흐름도 */
  memo?: number
}

/** 화면에 그리는 한 마디. 업무 도우미 답에는 근거 · 일감 · 한글 파일 카드가 붙는다 */
export interface Msg extends ChatMsgBase {
  sources?: string[]
  /** 근거로 실은 학교업무 도움자료의 자료 폴더 */
  links?: { title: string; url: string }[]
  /** 근거로 실은 보관 공문 (3.9.11~) */
  origins?: { id: number; label: string }[]
  /** 인터넷에서 찾아본 것 (3.9.12~) */
  web?: WebInfo
  /** 도우미가 내민 일감. 사람이 누르기 전에는 아무 일도 일어나지 않는다. */
  plan?: PlanItem[]
  /** 어느 것을 넣을지 — 처음에는 모두 켜 둔다 */
  picked?: boolean[]
  /** 넣었는지, 안 넣기로 했는지 */
  planDone?: '넣음' | '안 함'
  planCount?: number
  /** 도우미가 내민 한글 파일 만들기 (3.6.5 전에 저장한 대화 — 하나뿐) */
  doc?: ChatDoc
  /** 도우미가 내민 한글 파일들 — 한 답에 여러 개 */
  docs?: ChatDoc[]
  /** 도우미가 그린 워크플로우 (3.9.11~) */
  flow?: ChatFlow
  /** 같은 자리에서 받은 다른 답들 — 받은 차례대로 (3.9.11~). 화면에서 넘겨 본다 */
  alts?: Msg[]
  /** 지금 보이는 답이 몇 번째로 받은 것인지 (0부터) */
  altAt?: number
  /** 이 답을 받을 때의 질문 — 질문을 고쳐 다시 받으면 답을 넘길 때 질문도 함께 바뀐다 */
  q?: string
  /** 이 답을 만든 과정 (3.8.6~) — 답 위에 "과정 n단계" 로 접혀 있다 */
  steps?: WorkStep[]
}

/** 받는 중인 답 — 받은 글과 지금 하는 일(과정 줄) */
export interface Live {
  reqId: string
  text: string
  steps: WorkStep[]
}

/** 이 답의 한글 파일 카드들 (예전 대화의 doc 하나도) */
export const docsOf = (m: Msg): ChatDoc[] => m.docs ?? (m.doc ? [m.doc] : [])

export type Rec = ChatRecord<Msg>

interface State {
  loaded: boolean
  metas: ChatMeta[]
  currentId: string
  /** 연 대화 (새 대화는 첫 마디를 보내기 전까지 여기에만 있다) */
  recs: Record<string, Rec>
  /** 받는 중인 답 — 대화 번호별 */
  live: Record<string, Live>
  /** 이 대화에서는 묻지 않고 바로 넣기 (끄거나 새 대화면 다시 묻는다) */
  trust: Record<string, boolean>
  presets: ChatPreset[]
  /** 모든 대화에 함께 보내는, 선생님이 적어 둔 것 (3.9.12~) */
  memory: string
  /** 인터넷 검색을 써도 되는지 — 처음에는 켜 둔다. AI 가 필요할 때만 찾는다 (3.9.12~) */
  web: boolean
  /** 개인정보 가리기를 끈 대화 (3.9.15~). 기본은 켜짐이고, 끈 것은 저장하지 않는다 */
  bare: Record<string, boolean>
}

const CURRENT_KEY = 'wd_chat_current'
const MODE_KEY = 'wd_chat_mode'
const WEB_KEY = 'wd_chat_web'

const uid = (): string => {
  try {
    return crypto.randomUUID()
  } catch {
    return `c${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

const store = {
  get: (k: string): string => {
    try {
      return window.localStorage.getItem(k) || ''
    } catch {
      return ''
    }
  },
  set: (k: string, v: string): void => {
    try {
      window.localStorage.setItem(k, v)
    } catch {
      // 기억 못 해도 괜찮다
    }
  }
}

function draft(mode?: ChatMode): Rec {
  const now = new Date().toISOString()
  const m: ChatMode = mode ?? (store.get(MODE_KEY) === 'free' ? 'free' : 'work')
  return { id: uid(), title: '새 대화', mode: m, instruction: '', created: now, updated: now, count: 0, messages: [] }
}

const first = draft()
let state: State = { loaded: false, metas: [], currentId: first.id, recs: { [first.id]: first }, live: {}, trust: {}, presets: [], memory: '', web: store.get(WEB_KEY) !== '0', bare: {} }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>): void => {
  state = { ...state, ...patch }
  listeners.forEach((f) => f())
}

export function useChats(): State {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => state
  )
}

export const chatState = (): State => state

/** 저장된 대화인지 (새 대화는 첫 마디를 보낼 때 저장된다) */
export const isSaved = (id: string): boolean => state.metas.some((m) => m.id === id)

let started = false
/** 처음 한 번 — 목록 · 지침 모음을 읽고, 받는 중인 글을 듣기 시작한다(화면을 떠나도 계속 듣는다) */
export async function initChats(): Promise<void> {
  if (started) return
  started = true
  window.api.ai.onChatDelta((d) => {
    const entry = Object.entries(state.live).find(([, v]) => v.reqId === d.reqId)
    if (!entry) return
    set({ live: { ...state.live, [entry[0]]: { ...entry[1], text: d.text } } })
  })
  // 과정 줄 — 메인이 일을 하면서 알린다 (자료 찾기 · 파일 싣기 · 모델 고르기 · AI 기다리기 · 받기)
  window.api.ai.onChatStep((s) => {
    const entry = Object.entries(state.live).find(([, v]) => v.reqId === s.reqId)
    if (entry) stepLive(entry[0], s)
  })
  const [metas, presets, memory] = await Promise.all([window.api.chats.list(), window.api.chats.presets().catch(() => []), window.api.chats.memory().catch(() => '')])
  set({ loaded: true, metas, presets, memory })
  const last = store.get(CURRENT_KEY)
  if (last && metas.some((m) => m.id === last)) await openChat(last)
}

/** 받는 중인 답에 과정 줄 하나를 더하거나 바꾼다 */
function stepLive(id: string, s: WorkStep): void {
  const cur = state.live[id]
  if (!cur) return
  set({ live: { ...state.live, [id]: { ...cur, steps: applyStep(cur.steps, s) } } })
}

function putRec(rec: Rec): void {
  set({ recs: { ...state.recs, [rec.id]: rec } })
}

async function persist(rec: Rec): Promise<string> {
  const res = await window.api.chats.save(rec)
  if (!res.ok || !res.meta) return res.error ?? '대화를 저장하지 못했습니다.'
  const meta = res.meta
  set({ metas: [meta, ...state.metas.filter((m) => m.id !== meta.id)].sort((a, b) => b.updated.localeCompare(a.updated)) })
  return ''
}

export function newChat(mode?: ChatMode, folder?: string): string {
  const cur = state.recs[state.currentId]
  // 아무것도 안 쓴 새 대화가 이미 열려 있으면 그것을 쓴다
  if (cur && !cur.messages.length && !isSaved(cur.id) && !state.live[cur.id]) {
    putRec({ ...cur, mode: mode ?? cur.mode, folder })
    // 처음 열 때 지난 대화로 넘어가지 않게 (initChats 가 이 값을 본다)
    store.set(CURRENT_KEY, '')
    return cur.id
  }
  const r = { ...draft(mode), folder }
  set({ recs: { ...state.recs, [r.id]: r }, currentId: r.id })
  store.set(CURRENT_KEY, '')
  return r.id
}

export async function openChat(id: string): Promise<void> {
  if (!state.recs[id]) {
    const r = await window.api.chats.get(id)
    if (!r) return
    putRec(r as unknown as Rec)
  }
  set({ currentId: id })
  store.set(CURRENT_KEY, id)
}

export async function setMode(id: string, mode: ChatMode): Promise<void> {
  const r = state.recs[id]
  if (!r || r.mode === mode) return
  store.set(MODE_KEY, mode)
  const next = { ...r, mode }
  putRec(next)
  if (isSaved(id)) await persist(next)
}

let instTimer: number | undefined
export function setInstruction(id: string, instruction: string): void {
  const r = state.recs[id]
  if (!r) return
  const next = { ...r, instruction }
  putRec(next)
  window.clearTimeout(instTimer)
  if (isSaved(id)) instTimer = window.setTimeout(() => void persist(state.recs[id] ?? next), 600)
}

export async function renameChat(id: string, title: string): Promise<void> {
  const t = title.replace(/\s+/g, ' ').trim()
  if (!t) return
  const r = state.recs[id]
  if (r) putRec({ ...r, title: t })
  if (!isSaved(id)) return
  const meta = await window.api.chats.rename(id, t)
  if (meta) set({ metas: state.metas.map((m) => (m.id === id ? meta : m)) })
}

/** 대화를 묶음에 넣거나('') 뺀다 */
export async function folderChat(id: string, folder: string): Promise<void> {
  const f = folder.replace(/\s+/g, ' ').trim().slice(0, 60)
  const r = state.recs[id]
  if (r) putRec({ ...r, folder: f || undefined })
  if (!isSaved(id)) return
  const meta = await window.api.chats.folder(id, f)
  if (meta) set({ metas: state.metas.map((m) => (m.id === id ? meta : m)) })
}

/** 늘 기억할 것을 적는다. 비우면 지워진다 */
/** 인터넷 검색 켜기 · 끄기 — 이 PC 에 기억한다 */
export function setWeb(on: boolean): void {
  store.set(WEB_KEY, on ? '1' : '0')
  set({ web: on })
}

/** 이 대화에서 개인정보 가리기 켜기 · 끄기 — 프로그램을 다시 켜면 켜짐으로 돌아온다 */
export const setHide = (id: string, on: boolean): void => set({ bare: { ...state.bare, [id]: !on } })

export async function saveMemory(text: string): Promise<void> {
  set({ memory: await window.api.chats.saveMemory(text) })
}

export async function removeChat(id: string): Promise<void> {
  const live = state.live[id]
  if (live) void window.api.ai.chatStop(live.reqId)
  await window.api.chats.remove(id)
  const recs = { ...state.recs }
  delete recs[id]
  set({ metas: state.metas.filter((m) => m.id !== id), recs })
  if (state.currentId === id) {
    const r = draft()
    set({ recs: { ...state.recs, [r.id]: r }, currentId: r.id })
    store.set(CURRENT_KEY, '')
  }
}

export function setTrust(id: string, on: boolean): void {
  set({ trust: { ...state.trust, [id]: on } })
}

/** 한 마디 고치기 (일감 고르기 · 한글 파일 카드) — 저장도 */
export function updateMsg(id: string, index: number, patch: Partial<Msg>): void {
  const r = state.recs[id]
  if (!r || !r.messages[index]) return
  const next = { ...r, messages: r.messages.map((m, i) => (i === index ? { ...m, ...patch } : m)) }
  putRec(next)
  if (isSaved(id)) void persist(next)
}

/** 이 대화에 올린 한글 파일 — 업무 도우미가 양식으로 쓸 수 있다 */
export function formFilesOf(rec: Rec | undefined): { name: string; path: string }[] {
  const out: { name: string; path: string }[] = []
  for (const m of rec?.messages ?? []) {
    for (const a of m.attachments ?? []) if (a.path && /\.hwpx?$/i.test(a.name) && !out.some((f) => f.path === a.path)) out.push({ name: a.name, path: a.path })
  }
  return out
}

/* ---------- 양식 찾기 (업무 도우미의 한글 파일 만들기) ---------- */

/** 양식 이름을 비교할 때 띄어쓰기·꺾쇠·확장자는 보지 않는다 */
const formKey = (s: string): string =>
  s
    .replace(/\(이 대화에 올린 파일\)/, '')
    .replace(/\.(hwpx?)$/i, '')
    .replace(/[\s「」『』'"“”‘’]/g, '')
    .toLowerCase()

/**
 * 도우미가 적은 양식 이름을 넣어 둔 양식이나 올린 파일에서 찾는다.
 * 똑같은 이름을 먼저 보고, 없으면 한쪽이 다른 쪽을 품는 것이 하나뿐일 때만 고른다.
 */
export function findForm(name: string, forms: HwpForm[], files: { name: string; path: string }[]): { ref: FormRef; kind: HwpKind; formName: string } | null {
  const k = formKey(name)
  if (!k) return null
  const kindOfName = (n: string): HwpKind => (/\.hwpx$/i.test(n) ? 'hwpx' : 'hwp')
  const exact = forms.find((f) => formKey(f.name) === k || formKey(f.filename) === k)
  if (exact) return { ref: { id: exact.id }, kind: exact.kind, formName: exact.name }
  const file = files.find((f) => formKey(f.name) === k)
  if (file) return { ref: { path: file.path, name: file.name }, kind: kindOfName(file.name), formName: file.name }
  const near = forms.filter((f) => formKey(f.name).includes(k) || k.includes(formKey(f.name)))
  if (near.length === 1) return { ref: { id: near[0].id }, kind: near[0].kind, formName: near[0].name }
  const nearFile = files.filter((f) => formKey(f.name).includes(k) || k.includes(formKey(f.name)))
  if (nearFile.length === 1) return { ref: { path: nearFile[0].path, name: nearFile[0].name }, kind: kindOfName(nearFile[0].name), formName: nearFile[0].name }
  return null
}

/** 받는 중인 업무 도우미 답에서 일감 · 문서 묶음은 숨긴다 */
export function liveText(rec: Rec | undefined, text: string): string {
  if (rec?.mode === 'free') return text
  return splitAnswer(text).text.replace(/<<<[^\n]{0,3}$/, '')
}

/* ---------- 보내기 ---------- */

/** 보낼 대화 — 오류 · 빈 답은 빼고 */
/** [가려진 것 보기] 에 보일 글 — 이 대화에서 보내는 것 모두(이력 · 올린 글 · 지침 · 늘 기억할 것). 보관 자료는 보낼 때 고르므로 빠진다 */
export function sentTexts(rec: Rec | undefined, memory: string, draft: string, files: { name: string; text?: string }[] = []): string[] {
  const part = (f: { name: string; text?: string }): string[] => [f.name, f.text ?? '']
  const turns = rec ? sendable(rec.messages) : []
  return [
    draft,
    ...files.flatMap(part),
    ...turns.slice(-16).flatMap((t) => [t.content, ...(t.attachments ?? []).flatMap(part)]),
    ...turns.slice(0, -16).flatMap((t) => (t.attachments ?? []).flatMap(part)),
    rec?.mode === 'free' ? rec.instruction : '',
    memory
  ].filter((t) => t.trim())
}

/** 미리 보지 못하는 것을 알리는 말 */
export const UNSEEN_SOURCES = '보관한 공문 · 업무 · 출결 같은 자료는 보낼 때 질문에 맞춰 고르므로 여기에 보이지 않습니다. 그 글도 보낼 때 같은 방법으로 가립니다.'

function sendable(messages: Msg[]): ChatSendTurn[] {
  return messages
    .filter((m) => !m.error && (m.role === 'user' || m.content.trim() || docsOf(m).length || m.flow))
    .map((m) => ({ role: m.role, content: m.role === 'assistant' ? stripCites(withDocs(m)) : withDocs(m), ...(m.attachments?.length ? { attachments: m.attachments } : {}) }))
}

/**
 * 도우미 답에 붙었던 문서 묶음은 화면 카드로만 남고 글에서는 빠진다. 다음 질문 때 도우미가
 * 자기가 무엇을 만들었는지 알도록, 묶음을 같은 모양으로 되살려 함께 보낸다(길면 앞부분만).
 */
function withDocs(m: Msg): string {
  const docs = docsOf(m)
  if (m.role === 'assistant' && m.flow) return `${m.content}\n\n[이 답에서 그린 흐름도 — 화면에 그림으로 보였습니다]\n${flowBlock(m.flow.plan)}`.trim()
  if (m.role !== 'assistant' || !docs.length) return m.content
  const blocks = docs.map((d) => {
    const body = d.req.content.length > 4000 ? `${d.req.content.slice(0, 4000)}\n…(뒤는 줄임)` : d.req.content
    const state = d.saved ? `\n(담당자가 저장함: ${d.saved.split(/[\\/]/).pop()})` : ''
    return `<<<문서\n양식: ${d.req.form || '없음'}\n파일이름: ${d.req.fileName}\n내용:\n${body}\n문서>>>${state}`
  })
  return `${m.content}\n\n[이 답에서 내민 한글 파일 — 화면에 카드로 보였습니다]\n${blocks.join('\n')}`.trim()
}

/** 한글 파일을 부탁한 말인지 */
const WANTS_DOC = /(한글|hwpx?|파일|문서|양식|시나리오|회의록|통지서|사안\s*설명|사건\s*개요)/i
const MAKE_VERB = /(만들|작성|써\s*줘|써줘|줘|생성|다시)/
/** 도우미가 문서를 만든다고 말했는지 */
const CLAIMS_DOC = /(준비했|만들겠|만들어\s*드리|만들도록|작성하겠|작성하도록|생성하겠|생성했|만들었)/

const NUDGE = '방금 답에는 한글 파일 묶음(<<<문서 … 문서>>>)이 없어 화면에 파일 카드가 뜨지 않았습니다. ' +
  '부탁받은 문서마다 묶음을 하나씩 붙여 다시 답해 주세요. 앞의 설명은 한두 줄이면 됩니다.'

/** 두 번 받은 것 가운데 나은 흐름 — 문제없는 것, 그다음 읽을 수 있는 것 */
const betterFlow = (a?: FlowRead, b?: FlowRead): FlowRead | undefined => (b?.plan && (!b.problems.length || !a?.plan) ? b : (a ?? b))

export interface SendResult {
  ok: boolean
  error?: string
  /** 새 답을 못 받아 앞의 답을 되돌려 놓았는지 */
  kept?: boolean
  /** 묻지 않고 바로 넣었으면 몇 건 */
  inserted?: Inserted
}

export interface Inserted {
  events: number
  tasks: number
  att: number
  steps: number
}

/** 다시 받기 전의 답들 */
interface Before {
  /** 되돌릴 대화 — 새 답을 못 받으면 이것으로 */
  messages: Msg[]
  /** 받은 차례대로 */
  versions: Msg[]
}

/** 한 자리에 남겨 두는 답의 수 */
const ALT_KEEP = 10

/** 이 답과, 같은 자리에서 받은 다른 답들을 받은 차례대로 */
function versionsOf(m: Msg): Msg[] {
  const { alts, altAt, ...self } = m
  if (!alts?.length) return [self]
  const at = Math.min(altAt ?? alts.length, alts.length)
  return [...alts.slice(0, at), self, ...alts.slice(at)]
}

/** 이 자리의 답 수와 지금 번호 (1부터) */
export const altInfo = (m: Msg): { n: number; at: number } => ({ n: (m.alts?.length ?? 0) + 1, at: (m.altAt ?? 0) + 1 })

/** 다른 답으로 넘겨 본다 — 다음 질문에는 지금 보이는 답이 실린다 */
export function showAlt(id: string, index: number, to: number): void {
  const r = state.recs[id]
  const m = r?.messages[index]
  if (!r || !m || state.live[id]) return
  const all = versionsOf(m)
  if (to < 0 || to >= all.length) return
  const next: Msg = { ...all[to], alts: all.filter((_, i) => i !== to), altAt: to }
  const messages = r.messages.map((x, i) => (i === index ? next : i === index - 1 && x.role === 'user' && next.q !== undefined ? { ...x, content: next.q } : x))
  const rec = { ...r, messages }
  putRec(rec)
  if (isSaved(id)) void persist(rec)
}

async function ask(id: string, rec: Rec, ctx: { jobTitle: string; model: ModelChoice | null }, before?: Before): Promise<SendResult> {
  const reqId = uid()
  set({ live: { ...state.live, [id]: { reqId, text: '', steps: [] } } })
  const files = formFilesOf(rec)
  const who = { chatId: id, hide: !state.bare[id] }
  let res
  try {
    res = await window.api.ai.chatStream({
      reqId,
      ...who,
      mode: rec.mode,
      jobTitle: ctx.jobTitle,
      instruction: rec.instruction,
      history: sendable(rec.messages),
      formFiles: files.map((f) => f.name),
      web: state.web,
      ...(ctx.model ? { model: ctx.model } : {})
    })
  } catch (e) {
    res = { ok: false, answer: '', sources: [], error: e instanceof Error ? e.message : String(e) }
  }
  // 받는 사이에 대화를 지웠으면 버린다
  const cur = state.recs[id]
  if (!cur) {
    const live = { ...state.live }
    delete live[id]
    set({ live })
    return { ok: false }
  }
  /** 이 답의 과정 줄 — 끝나면 답에 붙여 접어 둔다 */
  const stepsNow = (): WorkStep[] => state.live[id]?.steps ?? []
  let reply: Msg
  if (!res.ok) {
    reply = { role: 'assistant', content: res.error ?? '답변을 만들지 못했습니다.', error: true }
  } else if (cur.mode === 'free') {
    reply = { role: 'assistant', content: res.answer || '(답을 받기 전에 멈췄습니다)', ...(res.web ? { web: res.web } : {}), ...(res.dropped ? { dropped: res.dropped } : {}), ...(res.routed?.label ? { routed: res.routed.label } : {}), ...(res.stopped ? { stopped: true } : {}) }
  } else {
    let split = splitAnswer(res.answer)
    // 문서를 부탁받고(또는 만든다고 말하고) 묶음을 빠뜨렸으면 한 번만 다시 받는다
    const lastUser = [...cur.messages].reverse().find((m) => m.role === 'user')?.content ?? ''
    const askedDoc = WANTS_DOC.test(lastUser) && MAKE_VERB.test(lastUser)
    const wantsFlow = asksFlow(lastUser)
    if (!res.stopped && (split.flow ? split.flow.problems.length > 0 : wantsFlow && !split.docs.length && !split.actions.length)) {
      // 흐름도가 없거나 길이 끊겼으면 까닭을 알려 주고 한 번만 다시 받는다
      stepLive(id, { id: 'retry', label: '흐름도를 검사하고 한 번 더 받는 중', state: 'run', detail: split.flow?.problems[0] ?? '그림이 빠짐' })
      try {
        set({ live: { ...state.live, [id]: { ...(state.live[id] ?? { reqId, steps: [] }), text: split.text } } })
        const again = await window.api.ai.chatStream({
          reqId: uid(),
          ...who,
          mode: rec.mode,
          jobTitle: ctx.jobTitle,
          instruction: rec.instruction,
          history: [...sendable(rec.messages), { role: 'assistant', content: res.answer || '(빈 답)' }, { role: 'user', content: flowNudge(split.flow?.problems ?? []) }],
          // 자료는 처음 질문으로 찾아야 근거 번호가 그대로 맞는다
          query: lastUser,
          formFiles: files.map((f) => f.name),
          ...(ctx.model ? { model: ctx.model } : {})
        })
        if (again.ok) split = { ...split, flow: betterFlow(split.flow, splitAnswer(again.answer).flow) }
      } catch {
        // 다시 받기에 실패하면 첫 답대로 둔다
      }
      const good = !!split.flow?.plan && !split.flow.problems.length
      stepLive(id, { id: 'retry', label: good ? '흐름도를 다시 받아 검사를 마침' : split.flow?.plan ? '길이 끊긴 곳이 있어 한 줄로 그림' : '흐름도 없이 첫 답대로 둠', state: good ? 'done' : 'warn' })
    } else if (split.flow) stepLive(id, { id: 'flow', label: '흐름도의 길이 다 이어지는지 검사함', state: 'done' })
    else if (!res.stopped && !split.docs.length && !split.actions.length && (askedDoc || CLAIMS_DOC.test(split.text))) {
      // 다시 받는 요청의 과정 줄은 따로 보이지 않고, 이 한 줄로 갈음한다
      stepLive(id, { id: 'retry', label: '한글 파일 묶음이 빠져 한 번 더 받는 중', state: 'run' })
      let gotDocs = false
      try {
        set({ live: { ...state.live, [id]: { ...(state.live[id] ?? { reqId, steps: [] }), text: split.text } } })
        const again = await window.api.ai.chatStream({
          reqId: uid(),
          ...who,
          mode: rec.mode,
          jobTitle: ctx.jobTitle,
          instruction: rec.instruction,
          history: [...sendable(rec.messages), { role: 'assistant', content: res.answer || '(빈 답)' }, { role: 'user', content: NUDGE }],
          query: lastUser,
          formFiles: files.map((f) => f.name),
          ...(ctx.model ? { model: ctx.model } : {})
        })
        if (again.ok) {
          const s2 = splitAnswer(again.answer)
          if (s2.docs.length) {
            split = { ...s2, text: split.text || s2.text }
            gotDocs = true
          }
        }
      } catch {
        // 다시 받기에 실패하면 첫 답대로 둔다
      }
      stepLive(id, { id: 'retry', label: gotDocs ? '한글 파일 묶음을 다시 받음' : '다시 받아도 한글 파일 묶음이 없어 첫 답대로 둠', state: gotDocs ? 'done' : 'warn' })
    }
    const { text: answer, actions, docs: reqs } = split
    let plan = res.stopped ? [] : buildPlan(actions)
    // 단계는 지금 있는 업무에서 짝을 찾아 둔다 — 못 찾은 것은 고를 수 없게
    if (plan.some((p) => p.step)) plan = placeSteps(plan, await window.api.tasks.list())
    if (plan.length) stepLive(id, { id: 'plan', label: '넣을 일감을 정리함', state: 'done', detail: `${plan.length}건 — 누르기 전에는 넣지 않습니다` })
    const docs: ChatDoc[] = []
    if (reqs.length && !res.stopped) {
      stepLive(id, { id: 'forms', label: '넣어 둔 한글 양식에서 찾는 중', state: 'run' })
      // 방금 넣은 양식도 찾을 수 있게 목록을 새로 읽는다
      const list = await window.api.hwp.list()
      for (const req of reqs) {
        const found = req.form ? findForm(req.form, list, files) : null
        docs.push({ req, ref: found?.ref ?? null, kind: found?.kind ?? null, formName: found?.formName ?? req.form, round: 0 })
      }
      const asked = docs.filter((d) => d.req.form).length
      const hit = docs.filter((d) => d.ref).length
      stepLive(id, {
        id: 'forms',
        label: asked ? '넣어 둔 한글 양식에서 찾음' : '양식 없이 만들 한글 파일 준비함',
        state: asked && hit < asked ? 'warn' : 'done',
        detail: asked ? `양식 ${asked}개 중 ${hit}개 찾음` : `${docs.length}개 · .hwpx`
      })
    }
    let flow: ChatFlow | undefined
    if (split.flow?.plan && !res.stopped) {
      const ups = cur.messages.flatMap((m) => (m.attachments ?? []).map((a) => a.name))
      const known = cur.messages.flatMap((m) => (m.flow ? basisOf(m.flow.plan).names : []))
      flow = { plan: resolveBasis(split.flow.plan, res.sources, ups, known), ...(split.flow.problems.length ? { line: true } : {}) }
    }
    const empty = !answer && !plan.length && !docs.length && !flow && !res.stopped
    reply = {
      role: 'assistant',
      content: empty
        ? '답이 비어 있습니다. 아래 [다시 받기] 를 눌러 주세요.'
        : answer || (plan.length ? '이렇게 넣을까요?' : flow ? '이렇게 그려 보았습니다.' : docs.length ? `한글 파일 ${docs.length}개를 만들어 볼게요.` : res.stopped ? '(답을 받기 전에 멈췄습니다)' : ''),
      sources: res.sources,
      ...(res.routed?.label ? { routed: res.routed.label } : {}),
      ...(res.dropped ? { dropped: res.dropped } : {}),
      ...(res.links?.length ? { links: res.links } : {}),
      ...(res.docs?.length ? { origins: res.docs } : {}),
      ...(res.web ? { web: res.web } : {}),
      ...(plan.length ? { plan, picked: plan.map((p) => !p.bad) } : {}),
      ...(docs.length ? { docs } : {}),
      ...(flow ? { flow } : {}),
      ...(res.stopped ? { stopped: true } : {}),
      ...(empty ? { error: true } : {})
    }
  }
  const steps = reply.error ? failSteps(stepsNow()) : finishSteps(stepsNow())
  if (steps.length) reply = { ...reply, steps }
  if (before?.versions.length) {
    // 새 답을 못 받았으면 앞의 답을 그대로 되돌려 놓는다
    if (reply.error || (res.stopped && !res.answer.trim())) {
      const live = { ...state.live }
      delete live[id]
      state = { ...state, live }
      const back = { ...cur, messages: before.messages }
      putRec(back)
      await persist(back)
      return { ok: false, kept: true, error: `${reply.error ? reply.content : '답을 받기 전에 멈췄습니다.'} 앞의 답은 그대로 두었습니다.` }
    }
    const q = [...cur.messages].reverse().find((m) => m.role === 'user')?.content ?? ''
    const alts = before.versions.slice(-(ALT_KEEP - 1))
    reply = { ...reply, q, alts, altAt: alts.length }
  }
  const next: Rec = { ...cur, messages: [...cur.messages, reply], updated: new Date().toISOString() }
  const live = { ...state.live }
  delete live[id]
  state = { ...state, live }
  putRec(next)
  const saveErr = await persist(next)
  // [이 대화에서는 묻지 않기] 를 켜 두었으면 바로 넣는다
  if (reply.plan?.length && state.trust[id]) {
    const n = await runPlan(id, next.messages.length - 1, reply.plan)
    return { ok: true, inserted: n }
  }
  if (!res.ok) return { ok: false, error: res.error }
  return saveErr ? { ok: false, error: saveErr } : { ok: true }
}

/** 질문(과 올린 파일)을 보낸다 */
export async function sendChat(id: string, text: string, attachments: ChatAttachment[], ctx: { jobTitle: string; model: ModelChoice | null }): Promise<SendResult> {
  const r = state.recs[id]
  const q = text.trim()
  if (!r || state.live[id] || (!q && !attachments.length)) return { ok: false }
  const user: Msg = { role: 'user', content: q, ...(attachments.length ? { attachments } : {}) }
  const now = new Date().toISOString()
  const next: Rec = {
    ...r,
    title: r.messages.length || r.title !== '새 대화' ? r.title : chatTitle(q, attachments.map((a) => a.name)),
    messages: [...r.messages, user],
    updated: now
  }
  putRec(next)
  store.set(CURRENT_KEY, id)
  store.set(MODE_KEY, next.mode)
  await persist(next)
  return ask(id, next, ctx)
}

/** 마지막 답을 다시 받는다 — 앞의 답은 넘겨 볼 수 있게 남긴다. text 를 주면 마지막 질문을 고쳐 묻는다 */
export async function regenerate(id: string, ctx: { jobTitle: string; model: ModelChoice | null }, text?: string): Promise<SendResult> {
  const r = state.recs[id]
  if (!r || state.live[id]) return { ok: false }
  const msgs = [...r.messages]
  const old: Msg[] = []
  while (msgs.length && msgs[msgs.length - 1].role === 'assistant') old.unshift(msgs.pop()!)
  const user = msgs.pop()
  if (!user) return { ok: false }
  const versions = old
    .filter((m) => !m.error)
    .flatMap(versionsOf)
    .map((m) => ({ ...m, q: m.q ?? user.content }))
  const next = { ...r, messages: [...msgs, text === undefined ? user : { ...user, content: text }] }
  putRec(next)
  return ask(id, next, ctx, { messages: r.messages, versions })
}

/**
 * 보낸 질문을 고쳐 다시 묻는다. 마지막 질문이면 앞의 질문 · 답을 넘겨 볼 수 있게 남기고,
 * 그 뒤로 이어진 이야기가 있으면 고치기 전 대화를 목록에 따로 남긴 뒤 그 자리부터 다시 묻는다.
 */
export async function editQuestion(id: string, index: number, text: string, ctx: { jobTitle: string; model: ModelChoice | null }): Promise<SendResult & { copied?: boolean }> {
  const r = state.recs[id]
  const q = text.trim()
  const user = r?.messages[index]
  if (!r || !user || user.role !== 'user' || state.live[id] || (!q && !user.attachments?.length)) return { ok: false }
  if (!r.messages.slice(index + 1).some((m) => m.role === 'user')) return regenerate(id, ctx, q)
  const copy: Rec = { ...r, id: uid(), title: `${r.title} (고치기 전)` }
  const err = await persist(copy)
  if (err) return { ok: false, kept: true, error: `고치기 전 대화를 남기지 못해 그만두었습니다. ${err}` }
  const next: Rec = { ...r, messages: [...r.messages.slice(0, index), { ...user, content: q }], updated: new Date().toISOString() }
  putRec(next)
  await persist(next)
  return { ...(await ask(id, next, ctx)), copied: true }
}

/** 백업에서 대화를 되살린 뒤 목록을 다시 읽는다 */
export async function refreshChats(): Promise<void> {
  const [metas, presets] = await Promise.all([window.api.chats.list(), window.api.chats.presets()])
  set({ metas, presets })
}

export function stopChat(id: string): void {
  const live = state.live[id]
  if (live) void window.api.ai.chatStop(live.reqId)
}

/**
 * 일감을 실제로 넣는다. 여기서 처음으로 자료가 바뀐다.
 * 넣을 것을 인자로 받는다 — 방금 받은 답을 곧바로 넣는 경우에 아직 담기지 않은 것을 뒤지지 않게.
 */
export async function runPlan(id: string, index: number, all: PlanItem[]): Promise<Inserted> {
  const items = all.filter((x) => !x.bad)
  const events = items.filter((x) => x.event).map((x) => x.event!)
  const tasks = items.filter((x) => x.task).map((x) => x.task!)
  const atts = items.filter((x) => x.att).map((x) => x.att!)
  for (const e of events) await window.api.events.add(e)
  if (tasks.length) await window.api.tasks.addMany(tasks)
  if (atts.length) {
    // 출결 기록 화면과 같은 곳(DB 설정)에 같은 방식으로 — 같은 날 · 학생 · 구분이면 새것으로
    const list = readRecords(await window.api.setting.get(ATT_RECORDS_KEY, '[]'))
    const add: AttRecord[] = atts.map((a) => ({ id: `${a.date}-${a.no}-${a.type}`, date: a.date, no: a.no, type: a.type, reason: a.reason, note: a.note, proof: defaultProof(a.reason), neis: false }))
    await window.api.setting.set(ATT_RECORDS_KEY, JSON.stringify(upsertRecords(list, add)))
    window.dispatchEvent(new CustomEvent('att:changed'))
  }
  let steps = 0
  for (const s of items.flatMap((x) => (x.step ? [x.step] : []))) {
    const made = await window.api.steps.add(s.taskId, [{ title: s.title, due_date: s.due, form_note: s.note, origin: 'AI' }])
    // 그새 업무를 지웠으면 빈 목록이 온다
    if (made.length) steps++
  }
  const n = { events: events.length, tasks: tasks.length, att: atts.length, steps }
  updateMsg(id, index, { planDone: '넣음', planCount: n.events + n.tasks + n.att + n.steps })
  eventsChanged()
  return n
}

/** 넣은 건수를 한 줄로 */
export function planSummary(n: Inserted): string {
  const got = [n.events && `일정 ${n.events}건`, n.tasks && `업무 ${n.tasks}건`, n.steps && `단계 ${n.steps}건`, n.att && `출결 ${n.att}건`].filter(Boolean).join(' · ')
  return got ? `${got}을 넣었습니다.` : '넣은 것이 없습니다. 업무를 다시 확인해 주세요.'
}

/* ---------- 지침 모음 ---------- */

export const allPresets = (): ChatPreset[] => [...BUILTIN_PRESETS, ...state.presets]

export async function savePreset(name: string, text: string): Promise<ChatPreset | null> {
  const n = name.trim()
  if (!n || !text.trim()) return null
  const same = state.presets.find((p) => p.name === n)
  const p: ChatPreset = { id: same?.id ?? `p-${uid().slice(0, 12)}`, name: n, text }
  const list = await window.api.chats.savePresets([...state.presets.filter((x) => x.id !== p.id), p])
  set({ presets: list })
  return list.find((x) => x.id === p.id) ?? null
}

export async function deletePreset(pid: string): Promise<void> {
  const list = await window.api.chats.savePresets(state.presets.filter((x) => x.id !== pid))
  set({ presets: list })
}
