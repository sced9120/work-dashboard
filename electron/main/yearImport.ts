/**
 * 전임자의 공문 폴더 · 공문 목록 엑셀 고르기 (3.9.15~). 묶고 달을 정하는 일은 shared/yearplan.ts 가 한다.
 */
import { dialog, type BrowserWindow } from 'electron'
import { parse as parseKordoc } from 'kordoc'
import fs from 'node:fs'
import path from 'node:path'
import { parseTsv } from '../../shared/tsvpaste'
import { SUPPORTED_EXTENSIONS } from '../../shared/types'
import type { ListSheet, YearFolder } from '../../shared/yearplan'
import { decodeXmlEntities } from './extract/hwp'
import { xlsxToGrids } from './seteukXlsx'

const MAX_FILES = 5000
const MAX_DEPTH = 10
/** 이보다 크면 읽다가 오래 멈춘다 */
const MAX_SIZE = 60 * 1024 * 1024

const ignored = (name: string): boolean => name.startsWith('.') || name.startsWith('~$') || /^(thumbs\.db|desktop\.ini)$/i.test(name)

export function listFolder(root: string): YearFolder {
  const out: YearFolder = { folder: path.basename(root) || root, files: [], skipped: [], more: false }
  const walk = (dir: string, depth: number): void => {
    let list: fs.Dirent[]
    try {
      list = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      out.skipped.push({ name: path.relative(root, dir) || path.basename(dir), why: '폴더를 열지 못했습니다' })
      return
    }
    for (const e of list.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))) {
      if (ignored(e.name)) continue
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (depth < MAX_DEPTH) walk(p, depth + 1)
        else out.skipped.push({ name: path.relative(root, p), why: '폴더가 너무 깊습니다' })
        continue
      }
      if (!e.isFile()) continue
      if (out.files.length >= MAX_FILES) {
        out.more = true
        return
      }
      if (!SUPPORTED_EXTENSIONS.includes(path.extname(e.name).slice(1).toLowerCase())) {
        out.skipped.push({ name: e.name, why: `읽지 못하는 형식(${path.extname(e.name) || '확장자 없음'})` })
        continue
      }
      try {
        if (fs.statSync(p).size > MAX_SIZE) {
          out.skipped.push({ name: e.name, why: '60MB 가 넘습니다' })
          continue
        }
      } catch {
        out.skipped.push({ name: e.name, why: '파일을 열지 못했습니다' })
        continue
      }
      // 고른 폴더 이름에 "2025학년도" 가 적혀 있을 때가 많아 함께 본다
      out.files.push({ path: p, name: e.name, dir: path.join(path.basename(root), path.relative(root, dir)) })
    }
  }
  walk(root, 0)
  return out
}

export async function pickYearFolder(win: BrowserWindow | null): Promise<YearFolder | null> {
  if (!win) return null
  const res = await dialog.showOpenDialog(win, { title: '전임자에게 받은 공문 폴더 고르기 (안의 폴더까지 모두 읽습니다)', properties: ['openDirectory'] })
  return res.canceled || !res.filePaths[0] ? null : listFolder(res.filePaths[0])
}

const cellText = (html: string): string => decodeXmlEntities(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/&nbsp;/g, ' ').trim()

/** 업무관리시스템이 내려 주는 .xls 는 속이 웹 문서(표)일 때가 많다 */
function fromHtml(html: string): ListSheet[] {
  return [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((t, i) => ({
    name: `표 ${i + 1}`,
    rows: [...t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => [...r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => cellText(c[1])))
  }))
}

const decode = (buf: Buffer): string => {
  const s = buf.toString('utf8')
  return s.includes('\ufffd') || /charset=["']?(?:euc-kr|ks_c)/i.test(s.slice(0, 2000)) ? new TextDecoder('euc-kr').decode(buf) : s.replace(/^\ufeff/, '')
}

/** 쉼표로 나눈 글 — 따옴표 안의 쉼표 · 줄바꿈을 지킨다 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"', i++)
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && !cell) quoted = true
    else if (c === ',' || c === '\n') {
      rows[rows.length - 1].push(cell.replace(/\r$/, ''))
      cell = ''
      if (c === '\n') rows.push([])
    } else cell += c
  }
  rows[rows.length - 1].push(cell)
  return rows
}

/** 탭으로 나눈 글인가 — 쉼표로 나눈 목록의 한 칸에 탭이 섞인 것은 아니다 */
function isTabbed(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 50)
  return lines.filter((l) => l.includes('\t')).length * 2 > lines.length
}

export async function readSheets(file: string): Promise<ListSheet[]> {
  const ext = path.extname(file).slice(1).toLowerCase()
  const buf = fs.readFileSync(file)
  if (ext === 'csv' || ext === 'txt') {
    const text = decode(buf)
    return [{ name: '', rows: isTabbed(text) ? parseTsv(text) : parseCsv(text) }]
  }
  if (/<(?:html|table|!doctype)/i.test(buf.subarray(0, 4000).toString('latin1'))) return fromHtml(decode(buf))
  if (ext !== 'xls') return xlsxToGrids(file)
  const res = await parseKordoc(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer)
  if (!res.success) throw new Error(res.error || '읽지 못했습니다.')
  const rows = res.markdown
    .split('\n')
    .filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s|:-]+\|?\s*$/.test(l))
    .map((l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, ' ').trim()))
  return rows.length ? [{ name: '', rows }] : fromHtml(res.markdown)
}

export async function pickYearList(win: BrowserWindow | null): Promise<{ name: string; sheets: ListSheet[]; error: string } | null> {
  if (!win) return null
  const res = await dialog.showOpenDialog(win, {
    title: '공문 목록 엑셀 고르기',
    properties: ['openFile'],
    filters: [{ name: '공문 목록', extensions: ['xlsx', 'xlsm', 'xls', 'csv'] }]
  })
  const file = res.canceled ? '' : res.filePaths[0]
  if (!file) return null
  const name = path.basename(file)
  try {
    return { name, sheets: await readSheets(file), error: '' }
  } catch {
    return { name, sheets: [], error: '엑셀 파일을 읽지 못했습니다. 엑셀에서 열어 [다른 이름으로 저장 → Excel 통합 문서(.xlsx)] 로 저장한 뒤 다시 골라 주세요.' }
  }
}
