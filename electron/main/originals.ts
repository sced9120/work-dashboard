/**
 * 공문 원본 파일 보관 (3.9.11~) — 올린 본문 · 첨부 파일을 자료 폴더의 originals/<임의 번호>/<원래 이름> 에 사본으로 둔다.
 *
 *  · DB(doc_files)에는 어느 공문의 것인지와 자리만 적는다. 파일은 인수인계 파일에 들어가지 않는다.
 *  · 사본은 읽기 전용이다 — 한글로 열어 고치더라도 받은 원본은 그대로 남는다(다른 이름으로 저장하게 된다).
 *  · 공문을 지우면 사본은 '_지움' 으로 옮겨 두었다가 30일 뒤에 지운다. 백업을 되돌리면 그 안에서는 다시 열린다.
 */

import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ATTACHED, extOf, joinParts, titleOf, type BundlePart, type DocBundle, type FilePreview, type PartText } from '../../shared/bundle'
import { CHAT_MAX_FILE, type ChatAttachment } from '../../shared/chat'
import { parseNoticeName } from '../../shared/notice'
import { scrubPersonal } from './anonymize'
import * as db from './db'
import { extractFile } from './extract'
import { hancomProblem, runHancom, said } from './hancomDoc'
import { buildGianmun } from './hwpxbuild'

const FOLDER = 'originals'
const GONE = '_지움'
const KEEP_GONE = 30 * 24 * 60 * 60 * 1000
export const MAX_ORIGINAL = 60 * 1024 * 1024
const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }
/** AI 가 그림으로 읽을 수 있는 것 */
const AI_IMAGE = /^(png|jpe?g|webp)$/

const roots = (): string[] => [...new Set([db.currentDataDir(), app.getPath('userData')])].map((d) => path.join(d, FOLDER))

/** DB 에 적힌 자리가 우리가 만든 모양일 때만 — 불러온 자료 파일이 다른 곳을 가리키지 못하게 */
const STORED = /^[0-9a-f]{8}-[0-9a-f-]{27}\/[^/\\:]+$/

function locate(stored: string): string {
  if (!STORED.test(stored) || stored.endsWith('/..') || stored.endsWith('/.')) return ''
  for (const r of roots()) for (const p of [path.join(r, stored), path.join(r, GONE, stored)]) if (fs.existsSync(p)) return p
  return ''
}

/** 보관한 원본의 실제 자리. 이 PC 에 없으면 '' */
export function originalPath(fileId: number): string {
  const f = db.docFile(Number(fileId))
  return f ? locate(f.stored) : ''
}

/** 파일 하나를 사본으로 둔다. 같은 공문에 같은 이름 · 크기의 원본이 이미 있으면 그대로 */
export function keepOriginal(headId: number, docId: number, file: string): { ok: boolean; message: string } {
  const name = path.basename(file)
  try {
    const st = fs.statSync(file)
    if (!st.isFile()) return { ok: false, message: `${name}: 파일이 아닙니다.` }
    if (st.size > MAX_ORIGINAL) return { ok: false, message: `${name}: 60MB 가 넘어 원본은 보관하지 않았습니다.` }
    const same = db.docFiles([headId]).find((f) => f.name === name)
    if (same && same.size === st.size && locate(same.stored)) {
      if (!same.doc_id && docId) db.linkDocFile(same.id, docId)
      return { ok: true, message: '' }
    }
    const ext = path.extname(name)
    const safe = path.basename(name, ext).slice(0, 110).replace(/[. ]+$/, '') + ext
    const stored = `${randomUUID()}/${safe}`
    const to = path.join(roots()[0], stored)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(file, to)
    fs.chmodSync(to, 0o444)
    if (same) drop(db.removeDocFile(same.id))
    db.addDocFile({ head_id: headId, doc_id: docId, name, stored, size: st.size })
    return { ok: true, message: '' }
  } catch (e) {
    return { ok: false, message: `${name}: 원본을 보관하지 못했습니다. (${e instanceof Error ? e.message : e})` }
  }
}

/** 지운 원본을 '_지움' 으로 */
export function drop(stored: string[]): void {
  for (const s of stored) {
    const at = locate(s)
    if (!at || at.includes(`${path.sep}${GONE}${path.sep}`)) continue
    try {
      const from = path.dirname(at)
      const to = path.join(path.dirname(from), GONE, path.basename(from))
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.renameSync(from, to)
      fs.utimesSync(to, new Date(), new Date())
    } catch {
      // 한글로 열려 있으면 옮기지 못한다 — 자리만 남고 목록에서는 빠진다
    }
  }
}

/** 지운 지 30일이 넘은 원본을 치운다 (켤 때 한 번) */
export function sweepOriginals(now = Date.now()): void {
  for (const r of roots()) {
    const dir = path.join(r, GONE)
    if (!fs.existsSync(dir)) continue
    for (const n of fs.readdirSync(dir)) {
      const p = path.join(dir, n)
      try {
        if (now - fs.statSync(p).mtimeMs > KEEP_GONE) fs.rmSync(p, { recursive: true, force: true })
      } catch {
        // 다음에
      }
    }
  }
}

/** 자료 폴더를 옮길 때 원본도 함께 — 이미 있는 것은 두고, 못 옮긴 것이 있으면 false */
export function copyOriginals(toDir: string): boolean {
  let ok = true
  const to = path.join(toDir, FOLDER)
  for (const from of roots()) {
    if (path.resolve(from) === path.resolve(to) || !fs.existsSync(from)) continue
    try {
      fs.cpSync(from, to, { recursive: true, force: false, errorOnExist: false })
    } catch {
      ok = false
    }
  }
  return ok
}

/* ---------- 묶음 ---------- */

/** 이 공문의 본문과 첨부. 문서번호 · 함께 올린 기록 · 업무 자료를 함께 본다 */
export function bundleOf(docId: number): DocBundle | null {
  const docs = db.listDocs()
  const me = docs.find((d) => d.id === Number(docId))
  if (!me) return null
  const kept = db.docFiles([])
  const number = parseNoticeName(me.filename)?.number
  const ids = new Set<number>([me.id])
  if (number) for (const d of docs) if (d.school_year === me.school_year && parseNoticeName(d.filename)?.number === number) ids.add(d.id)
  // 함께 올린 것 — 첨부 쪽에서 물어도 본문까지
  for (const f of kept) if (ids.has(f.doc_id)) ids.add(f.head_id)
  for (const f of kept) if (ids.has(f.head_id) && f.doc_id) ids.add(f.doc_id)
  // 원본을 보관하기 전에 올린 것 — 그 업무의 자료에서 '붙임 …' 이름만
  const loose: { name: string; path: string }[] = []
  for (const x of db.filesByDocTask([...ids])) {
    const mine = ATTACHED.test(x.name) || (!!number && parseNoticeName(x.name)?.number === number)
    if (x.kind === 'doc' && x.ref_id && mine) ids.add(x.ref_id)
    if (x.kind === 'file' && x.path) loose.push({ name: x.name, path: x.path })
  }
  const members = docs.filter((d) => ids.has(d.id))
  const head =
    members.find((d) => parseNoticeName(d.filename)?.part === '본문') ??
    members.find((d) => kept.some((f) => f.head_id === d.id)) ??
    members.find((d) => !ATTACHED.test(d.filename) && parseNoticeName(d.filename)?.part !== '첨부') ??
    me
  // 3.9.7~3.9.10 에 올린 공문은 파일이 있던 자리를 기억한다. 아직 거기 있으면 이참에 보관한다
  let adopted = false
  for (const l of loose) {
    const d = members.find((m) => m.filename === l.name)
    const mine = d || ATTACHED.test(l.name) || (!!number && parseNoticeName(l.name)?.number === number)
    if (!mine || kept.some((f) => ids.has(f.head_id) && f.name === l.name) || !fs.existsSync(l.path)) continue
    if (keepOriginal(head.id, d?.id ?? 0, l.path).ok) adopted = true
  }
  const files = (adopted ? db.docFiles([]) : kept).filter((f) => ids.has(f.head_id) || ids.has(f.doc_id))
  const parts: BundlePart[] = members
    .sort((a, b) => Number(b.id === head.id) - Number(a.id === head.id) || a.id - b.id)
    .map((d) => {
      const f = files.find((x) => x.doc_id === d.id) ?? files.find((x) => !x.doc_id && x.name === d.filename)
      return part(d.filename, d.id === head.id, d.id, d.chars, f)
    })
  const used = new Set(parts.map((p) => p.fileId))
  const names = new Set(parts.map((p) => p.name))
  for (const f of files) if (!used.has(f.id) && !names.has(f.name)) parts.push(part(f.name, false, 0, 0, f))
  return { headId: head.id, title: titleOf(head.filename), date: head.doc_date || '', parts }
}

function part(name: string, isHead: boolean, docId: number, chars: number, f?: db.DocFile): BundlePart {
  const has = !!f && !!locate(f.stored)
  return { docId, fileId: has ? f!.id : 0, name, title: titleOf(name), part: isHead ? '본문' : '첨부', chars, ext: extOf(name), size: has ? f!.size : 0 }
}

/** 고른 것만 (names 를 안 주면 모두). 본문은 언제나 싣는다 */
const chosen = (b: DocBundle, names?: string[]): BundlePart[] => (names ? b.parts.filter((p) => p.part === '본문' || names.includes(p.name)) : b.parts)

/** 본문 · 첨부의 글. AI 로 나가는 것이라 이름 · 연락처를 가린다. raw 는 이 PC 안에서만 쓸 때 */
export function bundleTexts(b: DocBundle, names?: string[], raw = false): PartText[] {
  return chosen(b, names).map((p) => {
    const text = p.docId ? (db.getDoc(p.docId)?.content ?? '') : ''
    return { name: p.name, part: p.part, text: raw ? text : scrubPersonal(text).text }
  })
}

/** 업무 도우미가 찾은 공문에 첨부까지 — 앞의 두 건만, 같은 공문의 다른 조각은 하나로 합친다 */
export function withAttachments(found: db.ChatFound[], limit = 2, pick?: (text: string, room: number) => string): (db.ChatFound & { room?: number })[] {
  const out: (db.ChatFound & { room?: number })[] = []
  const seen = new Set<number>()
  let wide = 0
  for (const f of found) {
    if (!f.docId) {
      out.push(f)
      continue
    }
    if (seen.has(f.docId)) continue
    const b = wide < limit ? bundleOf(f.docId) : null
    if (!b || b.parts.length < 2) {
      seen.add(f.docId)
      out.push(f)
      continue
    }
    for (const p of b.parts) seen.add(p.docId)
    const room = wide ? 6000 : 12000
    wide++
    out.push({ label: `공문: ${b.title}${b.date ? ` (${b.date} 접수)` : ''} — 첨부 ${b.parts.length - 1}개와 함께`, text: joinParts(bundleTexts(b), room - 400, pick), docId: b.headId, room })
  }
  return out
}

/** 도우미 대화에 올릴 모양으로 — 읽은 것은 글로, 사진 · 스캔 PDF 는 원본 그대로 */
export function chatFiles(docId: number, names?: string[]): { attachments: ChatAttachment[]; skipped: string[] } {
  const b = bundleOf(docId)
  const attachments: ChatAttachment[] = []
  const skipped: string[] = []
  if (!b) return { attachments, skipped }
  const texts = bundleTexts(b, names)
  chosen(b, names).forEach((p, i) => {
    const file = p.fileId ? originalPath(p.fileId) : ''
    if (texts[i].text.trim()) attachments.push({ kind: 'text', name: p.name, text: texts[i].text, ...(file ? { path: file } : {}) })
    else if (file && p.size <= CHAT_MAX_FILE && p.ext === 'pdf') attachments.push({ kind: 'pdf', name: p.name, path: file, mime: 'application/pdf', size: p.size })
    else if (file && p.size <= CHAT_MAX_FILE && AI_IMAGE.test(p.ext)) attachments.push({ kind: 'image', name: p.name, path: file, mime: IMAGE[p.ext], size: p.size })
    else skipped.push(p.title)
  })
  return { attachments, skipped }
}

/** 원본 파일을 나중에 넣기 — 예전에 글만 보관한 공문이나, 빠뜨린 첨부 */
export async function addOriginals(docId: number, files: string[]): Promise<{ added: number; errors: string[] }> {
  const b = bundleOf(docId)
  const errors: string[] = []
  let added = 0
  if (!b) return { added, errors: ['보관함에서 지운 공문입니다.'] }
  const head = db.getDoc(b.headId)!
  const year = db.listDocs().find((d) => d.id === b.headId)?.school_year ?? 0
  for (const f of files) {
    const name = path.basename(f)
    let id = b.parts.find((p) => p.name === name)?.docId ?? 0
    if (!id) {
      const r = await extractFile(f)
      if (!r.error && r.text.trim()) id = db.addDoc({ filename: name, doc_kind: head.doc_kind, doc_date: head.doc_date, added_at: '', content: r.text, school_year: year })
    }
    const k = keepOriginal(b.headId, id, f)
    if (k.ok) added++
    else errors.push(k.message)
  }
  return { added, errors }
}

/* ---------- 보기 ---------- */

let viewDir = ''
const made = new Map<string, string>()
const work = (): string => (viewDir ||= fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-view-')))
/** 한글은 한 번에 하나씩 부린다 */
let line: Promise<unknown> = Promise.resolve()

function toPdf(main: string, format: 'HWP' | 'HWPX'): Promise<{ pdf?: Uint8Array; why: string }> {
  const job = async (): Promise<{ pdf?: Uint8Array; why: string }> => {
    const out = path.join(work(), `${randomUUID()}.pdf`)
    const run = await runHancom(work(), { op: 'finish', main, mainFormat: format, forms: [], outputs: [{ id: 'pdf', path: out, format: 'PDF' }] })
    if (run.end !== 'done') return { why: hancomProblem(run.end) }
    if (!said(run, 'SAVED', 'pdf') || !fs.existsSync(out)) return { why: '한글이 이 문서를 그리지 못했습니다.' }
    made.set(main, out)
    return { pdf: new Uint8Array(fs.readFileSync(out)), why: '' }
  }
  const next = line.then(job, job)
  line = next.catch(() => undefined)
  return next
}

/** 원본을 화면에 — PDF · 사진은 그대로, 한글은 이 PC 의 한글로 쪽 모양을 만들어, 나머지는 읽은 글로 */
export async function previewOriginal(fileId: number): Promise<FilePreview> {
  const f = db.docFile(Number(fileId))
  const at = f ? locate(f.stored) : ''
  if (!f || !at) return { kind: 'text', text: '', note: '이 PC 에 원본 파일이 없습니다.' }
  const ext = extOf(f.name)
  if (ext === 'pdf') return { kind: 'pdf', data: new Uint8Array(fs.readFileSync(at)) }
  if (IMAGE[ext]) return { kind: 'image', data: new Uint8Array(fs.readFileSync(at)), mime: IMAGE[ext] }
  const text = f.doc_id ? (db.getDoc(f.doc_id)?.content ?? '') : ''
  if (ext !== 'hwp' && ext !== 'hwpx') return { kind: 'text', text, note: '이 형식은 읽은 글로 보여 드립니다. 원래 모양은 [파일 열기]로 보세요.' }
  const had = made.get(at)
  if (had && fs.existsSync(had)) return { kind: 'pdf', data: new Uint8Array(fs.readFileSync(had)) }
  // 이름이 길거나 특수한 글자가 있어도 열리게 짧은 이름의 사본으로
  const copy = path.join(work(), `${randomUUID()}.${ext}`)
  fs.writeFileSync(copy, fs.readFileSync(at))
  const r = await toPdf(copy, ext === 'hwp' ? 'HWP' : 'HWPX')
  fs.rmSync(copy, { force: true })
  if (!r.pdf) return { kind: 'text', text, note: `${r.why} 우선 읽은 글로 보여 드립니다.` }
  made.set(at, made.get(copy) ?? '')
  return { kind: 'pdf', data: r.pdf }
}

/** 쓴 기안문을 한글로 짜서 쪽 모양으로 */
export async function previewGianmun(text: string): Promise<{ pdf?: Uint8Array; why: string }> {
  const file = path.join(work(), `${randomUUID()}.hwpx`)
  try {
    fs.writeFileSync(file, buildGianmun(text))
    return await toPdf(file, 'HWPX')
  } catch (e) {
    return { why: e instanceof Error ? e.message : String(e) }
  } finally {
    fs.rmSync(file, { force: true })
  }
}

export function clearViews(): void {
  if (viewDir) fs.rmSync(viewDir, { recursive: true, force: true, maxRetries: 2 })
  viewDir = ''
  made.clear()
}
