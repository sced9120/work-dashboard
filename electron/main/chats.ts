/**
 * 업무 도우미 대화 보관 — 이 PC 의 자료 폴더 chats/ 에 대화마다 파일 하나(<번호>.json).
 * DB 에 넣지 않는다: 인수인계 파일(DB 를 그대로 내보냄)에 대화가 섞이지 않게, 그리고 대화가 길어도
 * DB 전체를 다시 쓰지 않게. 지침 모음은 chats/presets.json.
 */

import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync, zipSync, type Zippable } from 'fflate'
import type { ChatAttachment, ChatMeta, ChatMode, ChatPreset, ChatRecord } from '../../shared/chat'
import { CHAT_MAX_FILE, MEMORY_MAX, isChatId } from '../../shared/chat'

/** 대화 하나의 파일 크기 상한 — 올린 파일의 글이 쌓여도 이만큼까지 */
const MAX_RECORD = 20 * 1024 * 1024

function dir(): string {
  const d = path.join(app.getPath('userData'), 'chats')
  fs.mkdirSync(d, { recursive: true })
  return d
}

const fileOf = (id: string): string => path.join(dir(), `${id}.json`)

function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, text, 'utf8')
  fs.renameSync(tmp, file)
}

const str = (v: unknown, max = 100000): string => (typeof v === 'string' ? v.slice(0, max) : '')
const mode = (v: unknown): ChatMode => (v === 'free' ? 'free' : 'work')

function cleanAttachment(a: unknown): ChatAttachment | null {
  if (!a || typeof a !== 'object') return null
  const x = a as Record<string, unknown>
  const kind = x.kind === 'image' || x.kind === 'pdf' ? x.kind : 'text'
  return {
    kind,
    name: str(x.name, 300) || '파일',
    ...(typeof x.text === 'string' ? { text: x.text.slice(0, 1000000) } : {}),
    ...(typeof x.path === 'string' ? { path: x.path.slice(0, 2000) } : {}),
    ...(typeof x.mime === 'string' ? { mime: x.mime.slice(0, 100) } : {}),
    ...(typeof x.size === 'number' ? { size: x.size } : {})
  }
}

/** 화면이 보낸 대화를 모양만 맞춰 둔다 (업무 도우미의 일감 · 카드 같은 덧붙임은 그대로) */
function cleanRecord(r: unknown): ChatRecord<Record<string, unknown>> | null {
  if (!r || typeof r !== 'object') return null
  const x = r as Record<string, unknown>
  if (!isChatId(x.id)) return null
  const now = new Date().toISOString()
  const messages = (Array.isArray(x.messages) ? x.messages : [])
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => {
      const out: Record<string, unknown> = { ...m, content: str(m.content, 400000) }
      if (Array.isArray(m.attachments)) out.attachments = m.attachments.map(cleanAttachment).filter(Boolean)
      return out
    })
  return {
    id: x.id,
    title: str(x.title, 200).trim() || '새 대화',
    mode: mode(x.mode),
    ...(str(x.folder).trim() ? { folder: str(x.folder, 60).replace(/\s+/g, ' ').trim() } : {}),
    instruction: str(x.instruction, 20000),
    created: str(x.created, 40) || now,
    updated: str(x.updated, 40) || now,
    count: messages.length,
    messages
  }
}

const metaOf = (r: ChatRecord<unknown>): ChatMeta => ({
  id: r.id,
  title: r.title,
  mode: r.mode,
  ...(r.folder ? { folder: r.folder } : {}),
  instruction: r.instruction,
  created: r.created,
  updated: r.updated,
  count: r.messages.length
})

/** 목록은 처음 한 번 파일들을 읽고, 그 뒤로는 저장 · 지우기 때 고친다 */
let metas: Map<string, ChatMeta> | null = null

function loadMetas(): Map<string, ChatMeta> {
  if (metas) return metas
  metas = new Map()
  for (const f of fs.readdirSync(dir())) {
    const m = /^(.+)\.json$/.exec(f)
    if (!m || !isChatId(m[1])) continue
    try {
      const r = cleanRecord(JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8')))
      if (r) metas.set(r.id, metaOf(r))
    } catch {
      // 깨진 파일은 목록에서 뺀다 (지우지는 않는다)
    }
  }
  return metas
}

export function listChats(): ChatMeta[] {
  return [...loadMetas().values()].sort((a, b) => b.updated.localeCompare(a.updated))
}

export function getChat(id: string): ChatRecord<Record<string, unknown>> | null {
  if (!isChatId(id)) return null
  try {
    return cleanRecord(JSON.parse(fs.readFileSync(fileOf(id), 'utf8')))
  } catch {
    return null
  }
}

export function saveChat(rec: unknown): { ok: boolean; meta?: ChatMeta; error?: string } {
  const r = cleanRecord(rec)
  if (!r) return { ok: false, error: '대화를 저장하지 못했습니다(모양이 맞지 않음).' }
  const text = JSON.stringify(r)
  if (text.length > MAX_RECORD) return { ok: false, error: '대화가 너무 길어 저장하지 못했습니다. 새 대화로 이어 가 주세요.' }
  writeAtomic(fileOf(r.id), text)
  const meta = metaOf(r)
  loadMetas().set(r.id, meta)
  texts.delete(r.id)
  return { ok: true, meta }
}

export function renameChat(id: string, title: string): ChatMeta | null {
  const r = getChat(id)
  if (!r) return null
  r.title = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || r.title
  const res = saveChat(r)
  return res.meta ?? null
}

/** 대화를 묶음에 넣거나('') 뺀다 */
export function folderChat(id: string, folder: string): ChatMeta | null {
  const r = getChat(id)
  if (!r) return null
  r.folder = folder
  return saveChat(r).meta ?? null
}

/* ---------- 늘 기억할 것 (3.9.12~) ---------- */

const memoryFile = (): string => path.join(dir(), 'memory.json')

export function getMemory(): string {
  try {
    return str((JSON.parse(fs.readFileSync(memoryFile(), 'utf8')) as { text?: unknown }).text, MEMORY_MAX)
  } catch {
    return ''
  }
}

export function saveMemory(text: string): string {
  const t = text.replace(/\r\n?/g, '\n').slice(0, MEMORY_MAX)
  writeAtomic(memoryFile(), JSON.stringify({ text: t }))
  return t
}

export function deleteChat(id: string): boolean {
  if (!isChatId(id)) return false
  loadMetas().delete(id)
  texts.delete(id)
  const pasted = pastedIn(getChat(id))
  try {
    fs.rmSync(fileOf(id), { force: true })
    dropPasted(pasted)
    return true
  } catch {
    return false
  }
}

/* ---------- 대화 속 말로 찾기 (3.9.11~) ---------- */

/** 대화마다 찾을 글 — 처음 찾을 때 읽고, 저장 · 지우기 때 버린다 */
const texts = new Map<string, string>()

function textOf(id: string): string {
  const had = texts.get(id)
  if (had !== undefined) return had
  const t = (getChat(id)?.messages ?? [])
    .map((m) => String(m.content ?? ''))
    .join('\n')
    .replace(/\s+/g, ' ')
  texts.set(id, t)
  return t
}

/** 띄어 적은 낱말이 모두 들어 있는 대화 — 새것부터, 찾은 자리의 글 한 토막과 함께 */
export function searchChats(q: string): { id: string; snippet: string }[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const out: { id: string; snippet: string }[] = []
  for (const m of listChats()) {
    const text = textOf(m.id)
    const low = text.toLowerCase()
    if (!words.every((w) => low.includes(w))) continue
    const at = low.indexOf(words[0])
    const from = Math.max(0, at - 14)
    out.push({ id: m.id, snippet: `${from ? '…' : ''}${text.slice(from, at + 46)}` })
    if (out.length >= 100) break
  }
  return out
}

/* ---------- 붙여 넣은 캡처 (3.9.11~) ---------- */

const PASTE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }

function pasteDir(): string {
  const d = path.join(dir(), 'paste')
  fs.mkdirSync(d, { recursive: true })
  return d
}

export function savePasted(mime: string, data: Uint8Array): { attachment?: ChatAttachment; error?: string } {
  const ext = PASTE_TYPES[mime]
  if (!ext || !(data instanceof Uint8Array) || !data.length) return { error: '붙여 넣을 수 없는 그림입니다. PNG · JPG 로 저장해 올려 주세요.' }
  if (data.length > CHAT_MAX_FILE) return { error: '붙여 넣은 그림이 너무 큽니다(15MB 까지).' }
  const d = new Date()
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  const name = `캡처_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${p(d.getMilliseconds(), 3)}.${ext}`
  const file = path.join(pasteDir(), name)
  fs.writeFileSync(file, data)
  return { attachment: { kind: 'image', name, path: file, mime, size: data.length } }
}

/** 이 대화가 쓰는 붙여 넣은 캡처의 파일 이름들 */
function pastedIn(r: ChatRecord<Record<string, unknown>> | null): string[] {
  const root = path.join(dir(), 'paste')
  return (r?.messages ?? [])
    .flatMap((m) => (Array.isArray(m.attachments) ? (m.attachments as ChatAttachment[]) : []))
    .filter((a) => a.path && path.dirname(path.resolve(a.path)) === root)
    .map((a) => path.basename(a.path!))
}

/** 다른 대화가 쓰지 않는 캡처만 지운다 (갈라 낸 대화는 같은 캡처를 함께 쓴다) */
function dropPasted(names: string[]): void {
  if (!names.length) return
  const used = new Set(listChats().flatMap((m) => pastedIn(getChat(m.id))))
  for (const n of names) if (!used.has(n)) fs.rmSync(path.join(pasteDir(), n), { force: true })
}

/* ---------- 대화 백업 (3.9.11~) ---------- */

/** 날마다 백업은 자료(DB)만 담는다. 대화는 파일이 따로라 옆에 zip 하나로 둔다 */
const CHAT_BACKUP = /^대화_(날마다|직접)_[\w-]+\.zip$/
const CHAT_KEEP = 7

function chatBackupDir(): string {
  const d = path.join(app.getPath('userData'), 'backups')
  fs.mkdirSync(d, { recursive: true })
  return d
}

export function backupChats(kind: '날마다' | '직접', now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  const day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
  const out = path.join(chatBackupDir(), `대화_${kind}_${day}${kind === '직접' ? `-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}` : ''}.zip`)
  if (kind === '날마다' && fs.existsSync(out)) return ''
  const files: Zippable = {}
  for (const m of listChats()) files[`${m.id}.json`] = fs.readFileSync(fileOf(m.id))
  if (fs.existsSync(presetFile())) files['presets.json'] = fs.readFileSync(presetFile())
  if (getMemory().trim()) files['memory.json'] = fs.readFileSync(memoryFile())
  if (!Object.keys(files).length) return ''
  for (const f of fs.readdirSync(pasteDir())) files[`paste/${f}`] = [fs.readFileSync(path.join(pasteDir(), f)), { level: 0 }]
  fs.writeFileSync(`${out}.tmp`, zipSync(files, { level: 1 }))
  fs.renameSync(`${out}.tmp`, out)
  const same = fs
    .readdirSync(chatBackupDir())
    .filter((f) => CHAT_BACKUP.test(f) && f.startsWith(`대화_${kind}_`))
    .sort()
    .reverse()
  for (const old of same.slice(CHAT_KEEP)) fs.rmSync(path.join(chatBackupDir(), old), { force: true })
  return out
}

export function listChatBackups(): { file: string; kind: string; at: number; count: number }[] {
  return fs
    .readdirSync(chatBackupDir())
    .filter((f) => CHAT_BACKUP.test(f))
    .map((f) => {
      const full = path.join(chatBackupDir(), f)
      let count = 0
      try {
        unzipSync(fs.readFileSync(full), { filter: (x) => (isChatId(x.name.replace(/\.json$/, '')) && x.name.endsWith('.json') && count++, false) })
      } catch {
        // 깨진 백업은 0개로 보인다
      }
      return { file: f, kind: f.split('_')[1], at: fs.statSync(full).mtimeMs, count }
    })
    .sort((a, b) => b.at - a.at)
}

/** 백업에 있고 지금은 없는 대화만 되살린다 — 지금 있는 대화는 건드리지 않는다 */
export function restoreChats(name: string): { ok: boolean; message: string } {
  if (!CHAT_BACKUP.test(name)) return { ok: false, message: '백업 파일 이름이 맞지 않습니다.' }
  const file = path.join(chatBackupDir(), name)
  if (!fs.existsSync(file)) return { ok: false, message: '그 백업 파일이 없습니다.' }
  const files = unzipSync(fs.readFileSync(file))
  const have = loadMetas()
  let n = 0
  for (const [f, data] of Object.entries(files)) {
    const id = f.replace(/\.json$/, '')
    if (!f.endsWith('.json') || !isChatId(id) || have.has(id)) continue
    const r = cleanRecord(JSON.parse(Buffer.from(data).toString('utf8')))
    if (!r || r.id !== id || !saveChat(r).ok) continue
    n++
    for (const p of pastedIn(r)) {
      const to = path.join(pasteDir(), p)
      if (files[`paste/${p}`] && !fs.existsSync(to)) fs.writeFileSync(to, files[`paste/${p}`])
    }
  }
  const mine = listPresets()
  const old = files['presets.json'] ? (JSON.parse(Buffer.from(files['presets.json']).toString('utf8')) as ChatPreset[]) : []
  const lost = (Array.isArray(old) ? old : []).filter((p) => p && !mine.some((x) => x.id === p.id))
  if (lost.length) savePresets([...mine, ...lost])
  // 기억은 지금 비어 있을 때만 되살린다
  let back = false
  if (files['memory.json'] && !getMemory().trim()) {
    const m = JSON.parse(Buffer.from(files['memory.json']).toString('utf8')) as { text?: unknown }
    back = !!saveMemory(str(m.text)).trim()
  }
  const what = [n ? `대화 ${n}개` : '', lost.length ? `지침 ${lost.length}개` : '', back ? '기억해 둔 것 전부' : ''].filter(Boolean).join(' · ')
  return { ok: true, message: what ? `${what}를 되살렸습니다. 지금 있던 대화는 그대로입니다.` : '지금 없는 대화가 이 백업에 없습니다. 바뀐 것이 없습니다.' }
}

/* ---------- 지침 모음 ---------- */

const presetFile = (): string => path.join(dir(), 'presets.json')

export function listPresets(): ChatPreset[] {
  try {
    const raw = JSON.parse(fs.readFileSync(presetFile(), 'utf8')) as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
      .map((p) => ({ id: str(p.id, 60), name: str(p.name, 100).trim(), text: str(p.text, 20000) }))
      .filter((p) => /^[\w-]{4,60}$/.test(p.id) && !p.id.startsWith('builtin') && p.name && p.text.trim())
  } catch {
    return []
  }
}

export function savePresets(list: unknown): ChatPreset[] {
  const clean = (Array.isArray(list) ? list : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
    .map((p) => ({ id: str(p.id, 60), name: str(p.name, 100).trim(), text: str(p.text, 20000) }))
    .filter((p) => /^[\w-]{4,60}$/.test(p.id) && !p.id.startsWith('builtin') && p.name && p.text.trim())
    .slice(0, 100)
  writeAtomic(presetFile(), JSON.stringify(clean))
  return clean
}
