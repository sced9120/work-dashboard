/**
 * 세특 작성실 — 엑셀로 주고받기.
 * 세특 시트(Prompt-Master)를 엑셀로 내려받은 파일, 또는 이 화면에서 내보낸 파일을 읽어 작성실 자료와 합치고,
 * 작성실 자료를 같은 모양(활동마다 '○○ ▸입력' 시트, 3행이 머리글)으로 내보낸다.
 * 여기서는 글자 표(Grid)만 다룬다 — 엑셀 파일을 읽고 쓰는 것은 메인에서. electron 도 DOM 도 쓰지 않는다.
 *
 * 명단은 모드(교과 · 동아리 · 담임)마다 따로다. 활동 시트에 있는 학생은 그 활동의 모드 명단으로 들어간다.
 * 명단 시트에는 수업반 · 학번 칸도 있다(3.7.0~). 같은 학생이 두 수업반에 있으면(id 뒤 '@수업반') 활동 시트의 몇 번째 줄인지로 가른다.
 */
import { SETEUK_AMOUNTS, SETEUK_MODES, SETEUK_RECORDS, byteLen, cleanCls, cleanGroup, cleanNo, groupOf, emptyRosters, emptyRow, fillCls, limitOf, modeOfRec, newActivity } from './seteuk'
import type { SeteukActivity, SeteukAmount, SeteukMode, SeteukRosters, SeteukRow, SeteukRows, SeteukStudent } from './seteuk'
import { areasOf, mergedOf, partsOf, sumFinal } from './seteukSum'
import type { SeteukSum, SeteukSums } from './seteukSum'

/** 수식(또는 숫자) 칸 — r · c 는 1부터. f 가 없으면 숫자 v 를 그대로 넣는다. v 는 엑셀이 다시 계산하기 전에 보이는 값 */
export interface FxCell {
  r: number
  c: number
  f?: string
  v: string | number
}

/** 시트 한 장 — 이름과 글자 표 (+ 내보낼 때만 쓰는 수식 · 목록 · 빨간 표시) */
export interface Grid {
  name: string
  rows: string[][]
  /** 수식 칸 — 다시 읽을 때는 rows 의 글자(수식 결과)만 쓴다 */
  fx?: FxCell[]
  /** 드롭다운 칸 — cell('B3') 에 formula(목록 범위) */
  lists?: { cell: string; formula: string }[]
  /** 조건부 서식 — ref 범위에서 formula 가 참이면 빨갛게 */
  over?: { ref: string; formula: string }[]
  /** 'viewer' = 한 명씩 보기 시트 (머리글 줄이 없는 양식 모양) */
  kind?: 'viewer'
}

/** 시트 이름 (세특 시트와 같다) */
export const XLSX_ROSTER = '👤 학생명단'
export const XLSX_ACTS = '🗂 활동목록'
export const XLSX_IN = ' ▸입력'
export const XLSX_SUM = '📦 취합 ▸'
export const XLSX_VIEW = '👁 한명씩 보기'
/** 모드별 명단 시트 — '👤 학생명단 ▸교과' */
export const rosterSheet = (mode: SeteukMode): string => `${XLSX_ROSTER} ▸${SETEUK_MODES.find((m) => m.key === mode)?.name ?? '교과'}`

/** 활동 입력 시트에서 관찰 기록이 아닌 칸 */
const RESERVED = new Set(['반', '학년-반', '학년', '번호', '이름', '수업반', '학번', '성취수준', '생성', '모델', 'AI결과', '수정본', '최종본', '바이트', '검증', '합본', '합본바이트', '압축', 'AI압축결과', '예시번호'])

export interface BookAct {
  name: string
  rec: string
  subject: string
  desc: string
  bytes: number
  amount: SeteukAmount
  rows: SeteukRows
}
export interface SeteukBook {
  rosters: SeteukRosters
  acts: BookAct[]
  sums: Record<string, SeteukSums>
}

export interface SeteukData {
  rosters: SeteukRosters
  acts: SeteukActivity[]
  rows: Record<string, SeteukRows>
  sums: Record<string, SeteukSums>
}

export interface XlsxReport {
  /** 파일에 든 학생 · 활동 수 */
  students: number
  acts: number
  newStudents: number
  newActs: string[]
  mergedActs: string[]
  /** 채워지는 칸 수 (관찰 기록 · AI 초안 · 최종본 · 취합) */
  cells: number
  /** 이미 글이 있어 그대로 두는 칸 수 (덮어쓰기를 고르지 않았을 때) */
  kept: number
  /** 반 · 번호는 같은데 이름이 달라 넣지 않는 학생 */
  mismatched: string[]
}

/** 가져오기 미리 보기 · 결과 — 화면에 돌려주는 모양 (경로는 넘기지 않는다) */
export interface XlsxPreview {
  ok: boolean
  error?: string
  id?: string
  file?: string
  report?: XlsxReport
}

const norm = (s: unknown): string => String(s ?? '').replace(/\s+/g, '')
const cell = (r: string[] | undefined, i: number): string => (i < 0 || !r ? '' : String(r[i] ?? '').trim())

/** 앞쪽 여덟 줄에서 머리글 줄을 찾는다 — needs 의 글자가 모두 든 첫 줄 */
function findHead(rows: string[][], needs: string[]): { at: number; head: string[] } | null {
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const head = (rows[i] ?? []).map(norm)
    if (needs.every((n) => head.includes(n))) return { at: i, head }
  }
  return null
}

const idOf = (cls: string, no: string): string => `${cls || '0'}-${no}`

/** '반' 또는 '학년-반' 칸과 번호 칸 → 반 · 번호 */
function whoOf(r: string[], head: string[]): { cls: string; no: string; name: string } | null {
  const iCls = head.indexOf('반') >= 0 ? head.indexOf('반') : head.indexOf('학년-반')
  const no = cleanNo(cell(r, head.indexOf('번호')))
  const name = cell(r, head.indexOf('이름'))
  if (!no || !name) return null
  return { cls: iCls >= 0 && cell(r, iCls) ? cleanCls(cell(r, iCls)) : '', no, name }
}

/** AI 결과 칸의 실패 표시(⚠ …) · 수식은 글이 아니다 */
const aiText = (s: string): string => (/^[⚠=]/.test(s) ? '' : s)

/** 엑셀 파일의 시트들 → 명단 · 활동 · 글 */
export function readBook(grids: Grid[]): SeteukBook {
  const rosters = emptyRosters()
  /**
   * 활동 · 취합 시트의 한 줄 → 학생 id. 명단 시트에서 같은 반 · 번호가 둘 이상이면(두 수업반) 그 시트에서 몇 번째로 나왔는지(k)로 고른다.
   * 명단에 없으면 '반-번호' 로 더한다.
   */
  const add = (mode: SeteukMode, w: { cls: string; no: string; name: string }, k = 0): string => {
    const same = rosters[mode].filter((s) => s.cls === w.cls && s.no === w.no)
    if (same.length) return (same[k] ?? same[same.length - 1]).id
    const id = idOf(w.cls, w.no)
    rosters[mode].push({ id, cls: w.cls, no: w.no, name: w.name })
    return id
  }
  /** 시트마다 같은 반 · 번호가 몇 번째로 나왔는지 */
  const counter = (): ((w: { cls: string; no: string }) => number) => {
    const seen = new Map<string, number>()
    return (w) => {
      const key = idOf(w.cls, w.no)
      const k = seen.get(key) ?? 0
      seen.set(key, k + 1)
      return k
    }
  }

  // 명단 시트를 먼저 — '▸교과 · ▸동아리 · ▸담임' 이 붙은 것은 그 모드로.
  // 붙지 않은 것(세특 시트의 명단 한 장)은 활동이 하나도 없는 파일일 때만 교과 명단으로 읽는다:
  // 활동이 있으면 학생은 활동 시트에서 제 모드로 들어간다.
  const hasActs = grids.some((g) => g.name.trim().endsWith(XLSX_IN.trim()) && findHead(g.rows, ['번호', '이름', '최종본']))
  for (const g of grids) {
    if (!g.name.includes('학생명단')) continue
    const tagged = SETEUK_MODES.find((m) => g.name.includes(`▸${m.name}`))
    if (!tagged && hasActs) continue
    const rh = findHead(g.rows, ['번호', '이름'])
    if (!rh) continue
    const mode = tagged?.key ?? 'subject'
    const gradeAt = rh.head.indexOf('학년')
    const gradeOf = (r: string[]): string => (gradeAt >= 0 ? cell(r, gradeAt).replace(/\D/g, '').slice(0, 1) : '')
    // 학년이 둘 이상이면 id 에 학년을 붙인다 — 작성실의 명단 붙여넣기(parseRoster)와 같은 규칙
    const multiGrade = new Set(g.rows.slice(rh.at + 1).map(gradeOf).filter(Boolean)).size > 1
    for (const r of g.rows.slice(rh.at + 1)) {
      const w = whoOf(r, rh.head)
      if (!w) continue
      const grade = gradeOf(r)
      const group = cleanGroup(cell(r, rh.head.indexOf('수업반')))
      const hakbun = cell(r, rh.head.indexOf('학번')).replace(/\D/g, '').slice(0, 6)
      let id = multiGrade && grade ? `${grade}-${idOf(w.cls, w.no)}` : idOf(w.cls, w.no)
      const list = rosters[mode]
      if (list.some((s) => s.id === id)) {
        // 같은 학생이 다른 수업반에도 — 작성실과 같은 규칙(mergeGroup)으로 '@수업반'
        if (list.some((s) => s.id === id && (s.group ?? '') === group)) continue
        id = `${id}@${group || '반'}`
        for (let n = 2; list.some((s) => s.id === id); n++) id = `${id.replace(/#\d+$/, '')}#${n}`
      }
      const st: SeteukStudent = { id, cls: w.cls, no: w.no, name: w.name }
      if (group) st.group = group
      if (hakbun) st.hakbun = hakbun
      if (grade) st.grade = grade
      list.push(st)
    }
  }

  // 활동목록 — 활동 이름으로 기록 영역 · 분량 · 개요를 찾는다
  const meta = new Map<string, Partial<BookAct>>()
  /** 입력 시트 이름 → 활동 이름 (시트 이름은 31자에서 잘리므로 활동목록에 적힌 이름이 먼저다) */
  const nameOfSheet = new Map<string, string>()
  const list = grids.find((g) => g.name.includes('활동목록'))
  const lh = list && findHead(list.rows, ['활동명'])
  if (list && lh) {
    const at = (n: string): number => lh.head.indexOf(n)
    for (const r of list.rows.slice(lh.at + 1)) {
      const name = cell(r, at('활동명'))
      if (!name) continue
      const rec = cell(r, at('기록종류'))
      const amount = cell(r, at('분량맞추기')) as SeteukAmount
      const subject = cell(r, at('과목')) || cell(r, at('교과영역'))
      meta.set(name, {
        rec: SETEUK_RECORDS.some((x) => x.key === rec) ? rec : '과세특',
        subject: subject === '공통' ? '' : subject,
        desc: cell(r, at('활동개요')),
        bytes: Math.max(0, Math.floor(Number(cell(r, at('바이트한도'))) || 0)),
        amount: SETEUK_AMOUNTS.includes(amount) ? amount : '보통'
      })
      const sheet = cell(r, at('입력시트'))
      if (sheet) nameOfSheet.set(sheet.trim(), name)
    }
  }

  const acts: BookAct[] = []
  for (const g of grids) {
    const gname = g.name.trim()
    if (!gname.endsWith(XLSX_IN.trim())) continue
    const h = findHead(g.rows, ['번호', '이름', '최종본'])
    if (!h) continue
    const name = nameOfSheet.get(gname) ?? gname.slice(0, gname.length - XLSX_IN.trim().length).trim()
    if (acts.some((a) => a.name === name)) continue
    const m = meta.get(name) ?? {}
    const rec = m.rec ?? '과세특'
    const mode = modeOfRec(rec)
    const inputs = h.head.map((x, i) => i).filter((i) => h.head[i] && !RESERVED.has(h.head[i]))
    const iAi = h.head.indexOf('AI결과')
    const iFin = h.head.indexOf('최종본')
    const iEdit = h.head.indexOf('수정본')
    const rows: SeteukRows = {}
    const nth = counter()
    for (const r of g.rows.slice(h.at + 1)) {
      const w = whoOf(r, h.head)
      if (!w) continue
      const id = add(mode, w, nth(w))
      const parts = inputs.map((i) => ({ h: String(g.rows[h.at][i] ?? '').trim(), v: cell(r, i) })).filter((p) => p.v)
      const note = parts.length <= 1 && inputs.length <= 1 ? (parts[0]?.v ?? '') : parts.map((p) => `${p.h}: ${p.v}`).join('\n')
      // 수정본(손으로 고친 글)이 있으면 그것이 최종본 — 최종본 수식이 다시 계산되지 않은 파일(다른 프로그램으로 저장)도 고친 글이 살아 있게
      const row: SeteukRow = { note, ai: aiText(cell(r, iAi)), final: cell(r, iEdit) || cell(r, iFin) }
      if (row.note || row.ai || row.final) rows[id] = row
    }
    acts.push({ name, rec, subject: m.subject ?? '', desc: m.desc ?? '', bytes: m.bytes ?? 0, amount: m.amount ?? '보통', rows })
  }

  // 👁 한명씩 보기 — 거기서 '고쳐 쓰기' 칸에 쓴 글은 그 활동 · 그 학생의 최종본으로
  const view = grids.find((g) => g.name.trim() === XLSX_VIEW)
  if (view) {
    const at = (r: number, c: number): string => cell(view.rows[r - 1], c)
    const actName = at(3, 1)
    const text = String(view.rows[10]?.[1] ?? '').replace(/\r\n?/g, '\n').trim()
    const act = acts.find((a) => a.name === actName)
    if (act && text) {
      const no = cleanNo(at(5, 1))
      const cls = at(4, 1) ? cleanCls(at(4, 1)) : ''
      const mode = modeOfRec(act.rec)
      const hits = rosters[mode].filter((s) => s.no === no && (!cls || s.cls === cls))
      if (hits.length === 1) act.rows[hits[0].id] = { ...(act.rows[hits[0].id] ?? emptyRow()), final: text }
    }
  }

  const sums: Record<string, SeteukSums> = {}
  for (const g of grids) {
    const gname = g.name.trim()
    if (!gname.startsWith(XLSX_SUM.trim())) continue
    const rec = gname.slice(XLSX_SUM.trim().length).trim()
    const h = findHead(g.rows, ['번호', '이름', '최종본'])
    if (!h || !SETEUK_RECORDS.some((x) => x.key === rec)) continue
    const iAi = h.head.indexOf('AI압축결과')
    const iFin = h.head.indexOf('최종본')
    const out: SeteukSums = {}
    const nth = counter()
    for (const r of g.rows.slice(h.at + 1)) {
      const w = whoOf(r, h.head)
      if (!w) continue
      const id = add(modeOfRec(rec), w, nth(w))
      const s: SeteukSum = {}
      const ai = aiText(cell(r, iAi))
      const fin = cell(r, iFin)
      if (ai) s.ai = ai
      // 합본 그대로인 최종본은 손댄 글이 아니다 — 넣어 두면 활동별 글을 고쳐도 따라 바뀌지 않게 된다
      if (fin && fin !== cell(r, h.head.indexOf('합본'))) s.final = fin
      if ('ai' in s || 'final' in s) out[id] = s
    }
    sums[rec] = out
  }
  return { rosters, acts, sums }
}

/**
 * 파일의 자료를 지금 자료와 합친다. 지우는 것은 없다.
 *   · 명단: 모드마다, 없던 학생(반 · 번호)은 뒤에 더한다. 반 · 번호가 같은데 이름이 다르면 그 학생의 글은 넣지 않는다.
 *     같은 학생이면 지금 명단에 없는 수업반 · 학번만 파일에서 채운다.
 *   · 활동: 이름이 같으면 합치고, 없으면 새로 만든다(newId 로 번호를 받는다).
 *   · 칸: 지금 비어 있으면 넣는다. 이미 글이 있으면 overwrite 일 때만 바꾼다. 파일의 빈 칸은 아무것도 지우지 않는다.
 */
export function mergeBook(cur: SeteukData, book: SeteukBook, opt: { overwrite?: boolean }, newId: () => string): { data: SeteukData; report: XlsxReport } {
  const report: XlsxReport = {
    students: SETEUK_MODES.reduce((n, m) => n + book.rosters[m.key].length, 0),
    acts: book.acts.length,
    newStudents: 0,
    newActs: [],
    mergedActs: [],
    cells: 0,
    kept: 0,
    mismatched: []
  }
  const rosters = emptyRosters()
  const blocked: Record<SeteukMode, Set<string>> = { subject: new Set(), club: new Set(), homeroom: new Set() }
  /** 파일의 학생 id → 지금 작성실의 id (같은 반 · 번호 · 수업반인데 id 가 다를 때 — 두 수업반에 있는 학생) */
  const remap: Record<SeteukMode, Map<string, string>> = { subject: new Map(), club: new Map(), homeroom: new Map() }
  for (const m of SETEUK_MODES) {
    const students: SeteukStudent[] = fillCls(cur.rosters[m.key]).map((x) => ({ ...x }))
    // 예전에 내보낸 파일은 반 칸이 비어 있을 수 있다 — 수업반 이름('1반')에서 채워 견준다
    for (const s of fillCls(book.rosters[m.key])) {
      const mine =
        (s.group ? students.find((x) => x.cls === s.cls && x.no === s.no && groupOf(x) === s.group && (!s.grade || !x.grade || x.grade === s.grade)) : undefined) ??
        students.find((x) => x.id === s.id) ??
        // 학년 없이 입력해 둔 명단 — 반 · 번호 · 이름이 같으면 같은 학생(학년을 채운다)
        (s.grade ? students.find((x) => !x.grade && x.cls === s.cls && x.no === s.no && norm(x.name) === norm(s.name)) : undefined)
      if (mine && mine.id !== s.id) remap[m.key].set(s.id, mine.id)
      if (!mine) {
        students.push(s)
        report.newStudents++
      } else if (norm(mine.name) === norm(s.name)) {
        if (!mine.hakbun && s.hakbun) mine.hakbun = s.hakbun
        if (!mine.grade && s.grade) mine.grade = s.grade
        if (!mine.group && s.group) mine.group = s.group
      } else {
        blocked[m.key].add(s.id)
        report.mismatched.push(`${m.name} ${s.cls ? `${s.cls}반 ` : ''}${s.no}번 — 지금 명단: ${mine.name} / 파일: ${s.name}`)
      }
    }
    rosters[m.key] = students
  }
  const take = (old: string, incoming: string): string => {
    const v = incoming.trim()
    if (!v || v === old.trim()) return old
    if (old.trim() && !opt.overwrite) {
      report.kept++
      return old
    }
    report.cells++
    return incoming
  }

  const acts = [...cur.acts]
  const rows: Record<string, SeteukRows> = { ...cur.rows }
  for (const b of book.acts) {
    let act = acts.find((a) => a.name.trim() === b.name)
    if (act) report.mergedActs.push(b.name)
    else {
      act = newActivity(newId(), { name: b.name, rec: b.rec, subject: b.subject, desc: b.desc, bytes: b.bytes, amount: b.amount })
      acts.push(act)
      report.newActs.push(b.name)
    }
    const skip = blocked[modeOfRec(act.rec)]
    const map = remap[modeOfRec(act.rec)]
    const mine: SeteukRows = { ...(rows[act.id] ?? {}) }
    for (const [fid, r] of Object.entries(b.rows)) {
      if (skip.has(fid)) continue
      const sid = map.get(fid) ?? fid
      const old = mine[sid] ?? emptyRow()
      mine[sid] = { note: take(old.note, r.note), ai: take(old.ai, r.ai), final: take(old.final, r.final) }
    }
    rows[act.id] = mine
  }

  const sums: Record<string, SeteukSums> = { ...cur.sums }
  for (const [rec, incoming] of Object.entries(book.sums)) {
    const skip = blocked[modeOfRec(rec)]
    const map = remap[modeOfRec(rec)]
    const mine: SeteukSums = { ...(sums[rec] ?? {}) }
    for (const [fid, s] of Object.entries(incoming)) {
      if (skip.has(fid)) continue
      const sid = map.get(fid) ?? fid
      const old = mine[sid] ?? {}
      const next: SeteukSum = { ...old }
      if (s.ai) next.ai = take(old.ai ?? '', s.ai)
      if (s.final) {
        const fin = take(old.final ?? '', s.final)
        if (fin) next.final = fin
      }
      if ('ai' in next || 'final' in next) mine[sid] = next
    }
    sums[rec] = mine
  }
  return { data: { rosters, acts, rows, sums }, report }
}

/** 시트 이름에 못 쓰는 글자를 빼고 31자 안으로, 겹치면 번호를 붙인다 */
function sheetTitle(raw: string, tail: string, used: Set<string>): string {
  const clean = raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim() || '활동'
  const fit = (s: string): string => s.slice(0, 31 - tail.length) + tail
  let name = fit(clean)
  for (let k = 2; used.has(name); k++) name = fit(`${clean.slice(0, 31 - tail.length - String(k).length - 1)} ${k}`)
  used.add(name)
  return name
}

/** 엑셀 열 번호(1부터) → 글자 (1=A) */
const colName = (n: number): string => {
  let s = ''
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/**
 * 칸의 바이트 수식 — 앱의 byteLen 과 같은 셈법(한글 등 128 이상은 3, 나머지 1, 줄바꿈 1).
 * LENB 는 엑셀의 언어 설정에 따라 값이 달라서 쓰지 않고, 글자 수(LEN) + 128 이상 글자 수 × 2 로 센다.
 * (SUMPRODUCT 안이라 Ctrl+Shift+Enter 없이 된다. UNICODE 는 엑셀 2013 이상.
 * 2013 에 생긴 함수라 파일에는 _xlfn. 을 붙여 적어야 한다 — 빼면 엑셀이 모르는 함수로 보고 @UNICODE 로 바꿔 #NAME? 이 뜬다.)
 */
export const bytesFx = (ref: string): string =>
  `IF(LEN(${ref})=0,"",LEN(${ref})+2*SUMPRODUCT(--(_xlfn.UNICODE(MID(${ref},ROW(INDIRECT("1:"&LEN(${ref}))),1))>127)))`

/** 활동 입력 시트 — 머리글(3행) 열 번호 */
const COL = { note: 4, ai: 5, edit: 6, fin: 7, bytes: 8 }
/** 활동 입력 시트의 최종본 — 손으로 고친 글(수정본)이 있으면 그것, 없으면 AI 결과 (실패 표시 ⚠ 는 글이 아니다) */
const finalFx = (n: number): string => `IF(${colName(COL.edit)}${n}<>"",${colName(COL.edit)}${n},IF(LEFT(${colName(COL.ai)}${n},1)="⚠","",${colName(COL.ai)}${n}))`

/**
 * 작성실 자료 → 엑셀 시트들. 세특 시트와 같은 모양이라(3행이 머리글, 4행부터 학생) 다시 읽을 수 있고,
 * 관찰 메모 · AI 결과 · 최종본 열을 세특 시트의 같은 칸에 붙여 넣을 수도 있다.
 *   · 활동 시트: 'AI 결과'(받은 초안) · '수정본'(손으로 고쳐 쓰는 칸) → '최종본'(수식: 수정본이 있으면 수정본, 없으면 AI 결과)
 *     · '바이트'(수식)가 최종본을 세고, 2행의 한도를 넘으면 빨갛게 보인다.
 *   · '👁 한명씩 보기': 활동 · 번호를 고르면 그 학생의 글(최종본)과 고쳐 쓰는 칸 · 바이트가 한 화면에 나온다.
 */
export function buildBook(data: SeteukData): Grid[] {
  const out: Grid[] = []
  const used = new Set<string>([XLSX_ACTS, XLSX_VIEW])
  for (const m of SETEUK_MODES) {
    if (!data.rosters[m.key].length) continue
    const name = rosterSheet(m.key)
    used.add(name)
    out.push({
      name,
      rows: [[`${m.name} 명단(${m.who}) — 세특 작성실에서 내보냄`], ['반', '번호', '이름', '수업반', '학번', '학년'], ...data.rosters[m.key].map((s) => [s.cls, s.no, s.name, s.group ?? '', s.hakbun ?? '', s.grade ?? ''])]
    })
  }
  const actSheets = data.acts.map((a) => sheetTitle(a.name, XLSX_IN, used))
  out.push({
    name: XLSX_ACTS,
    rows: [
      ['활동 목록 — 세특 작성실에서 내보냄'],
      ['활동명', '기록종류', '과목', '바이트 한도', '분량 맞추기', '활동 개요', '입력 시트'],
      ...data.acts.map((a, i) => [a.name, a.rec, a.subject, String(limitOf(a)), a.amount, a.desc, actSheets[i]])
    ]
  })
  if (data.acts.length) out.push(viewSheet(data, actSheets))
  data.acts.forEach((a, i) => {
    const rows = data.rows[a.id] ?? {}
    const limit = limitOf(a)
    const roster = data.rosters[modeOfRec(a.rec)]
    const fx: FxCell[] = [{ r: 2, c: 1, v: '한도' }, { r: 2, c: 2, v: limit }]
    const body = roster.map((s, k) => {
      const r = rows[s.id] ?? emptyRow()
      const n = k + 4
      // 앱의 최종본이 AI 결과와 다르면 손으로 고친 글 — 수정본 칸에 넣어 두어야 최종본 수식이 같은 글을 낸다
      const edit = r.final.trim() && r.final !== r.ai ? r.final : ''
      const fin = edit || (/^⚠/.test(r.ai) ? '' : r.ai)
      fx.push({ r: n, c: COL.fin, f: finalFx(n), v: fin })
      fx.push({ r: n, c: COL.bytes, f: bytesFx(`${colName(COL.fin)}${n}`), v: fin.trim() ? byteLen(fin) : '' })
      return [s.cls, s.no, s.name, r.note, r.ai, edit, fin, '']
    })
    const last = Math.max(4, body.length + 3)
    out.push({
      name: actSheets[i],
      rows: [[`${a.name} — ${a.rec} · 한도 ${limit}바이트`], ['한도', String(limit)], ['반', '번호', '이름', '관찰 메모', 'AI 결과', '수정본', '최종본', '바이트'], ...body],
      fx,
      over: [{ ref: `${colName(COL.bytes)}4:${colName(COL.bytes)}${last}`, formula: `AND(ISNUMBER(${colName(COL.bytes)}4),${colName(COL.bytes)}4>$B$2)` }]
    })
  })
  for (const area of areasOf(data.acts)) {
    const sums = data.sums[area.rec.key] ?? {}
    const n = area.acts.length
    const cMerged = 4 + n
    const cFin = 7 + n
    const fx: FxCell[] = [{ r: 2, c: 1, v: '한도' }, { r: 2, c: 2, v: area.limit }]
    const body = data.rosters[modeOfRec(area.rec.key)].map((s, k) => {
      const parts = partsOf(area, data.rows, s.id)
      const merged = mergedOf(parts)
      const fin = sumFinal(sums[s.id], merged, area.limit)
      const r = k + 4
      fx.push({ r, c: cMerged + 1, f: bytesFx(`${colName(cMerged)}${r}`), v: merged.trim() ? byteLen(merged) : '' })
      fx.push({ r, c: cFin + 1, f: bytesFx(`${colName(cFin)}${r}`), v: fin.trim() ? byteLen(fin) : '' })
      return [s.cls, s.no, s.name, ...parts, merged, '', sums[s.id]?.ai ?? '', fin, '']
    })
    const last = Math.max(4, body.length + 3)
    out.push({
      name: XLSX_SUM + area.rec.key,
      rows: [[`${area.rec.name} — 한도 ${area.limit}바이트`], ['한도', String(area.limit)], ['반', '번호', '이름', ...area.acts.map((a) => a.name), '합본', '합본 바이트', 'AI 압축결과', '최종본', '바이트'], ...body],
      fx,
      over: [cMerged + 1, cFin + 1].map((c) => ({ ref: `${colName(c)}4:${colName(c)}${last}`, formula: `AND(ISNUMBER(${colName(c)}4),${colName(c)}4>$B$2)` }))
    })
  }
  return out
}

/** '👁 한명씩 보기' — 활동(드롭다운) · 번호(입력)를 바꾸면 그 학생의 글이 나온다. 학생 한 명씩 보여 주며 고칠 때 쓴다. */
function viewSheet(data: SeteukData, actSheets: string[]): Grid {
  const first = data.acts[0]
  const roster = data.rosters[modeOfRec(first.rec)]
  const st = roster[0]
  const row = st ? (data.rows[first.id] ?? {})[st.id] ?? emptyRow() : emptyRow()
  const edit = row.final.trim() && row.final !== row.ai ? row.final : ''
  const fin = edit || (/^⚠/.test(row.ai) ? '' : row.ai)
  const limit = limitOf(first)
  const listLast = Math.max(3, data.acts.length + 2)
  const Q = '$D$3'
  const IDX = '$D$4'
  const miss = '(학생을 찾지 못했어요 — 활동 · 번호를 확인하세요)'
  const field = (col: string): string => `IF(${IDX}="","${miss}",INDEX(INDIRECT(${Q}&"${col}4:${col}2000"),${IDX})&"")`
  const lim = '$D$5'
  const over = (ref: string): string => `${bytesFx(ref)}&" / "&${lim}&"바이트"&IF(${bytesFx(ref)}>${lim},"  ⚠ "&(${bytesFx(ref)}-${lim})&"바이트 넘음","  (남음 "&(${lim}-${bytesFx(ref)})&")")`
  const fb = fin.trim() ? byteLen(fin) : 0
  const fx: FxCell[] = [
    { r: 3, c: 4, f: `"'"&SUBSTITUTE(IFERROR(VLOOKUP(B3,'${XLSX_ACTS}'!$A$3:$G$500,7,FALSE),""),"'","''")&"'!"`, v: `'${actSheets[0]}'!` },
    { r: 4, c: 4, f: `IFERROR(MATCH(1,INDEX((((INDIRECT(${Q}&"A4:A2000")&""=B4&"")+(B4&""=""))>0)*(INDIRECT(${Q}&"B4:B2000")&""=B5&""),0),0),"")`, v: st ? 1 : '' },
    { r: 5, c: 4, f: `IFERROR(VALUE(VLOOKUP(B3,'${XLSX_ACTS}'!$A$3:$G$500,4,FALSE)),0)`, v: limit },
    { r: 6, c: 2, f: field('C'), v: st?.name ?? miss },
    { r: 7, c: 2, f: field('D'), v: row.note },
    { r: 8, c: 2, f: field('E'), v: row.ai },
    { r: 9, c: 2, f: field('G'), v: fin },
    { r: 10, c: 2, f: `IF(B9="","",${over('B9')})`, v: fin.trim() ? `${fb} / ${limit}바이트  (남음 ${limit - fb})` : '' },
    { r: 12, c: 2, f: `IF(B11="","",${over('B11')})`, v: '' }
  ]
  return {
    name: XLSX_VIEW,
    kind: 'viewer',
    rows: [
      ['👁 한명씩 보기 — 활동과 번호를 고르면 그 학생의 글이 나옵니다'],
      ['노란 칸만 입력하세요. "고쳐 쓰기"에 쓴 글은 작성실로 가져올 때 그 학생의 최종본이 됩니다(또는 활동 시트의 "수정본" 칸에 붙여 넣으면 최종본 · 바이트에 바로 반영).'],
      ['활동', first.name],
      ['반 (여러 반일 때만)', ''],
      ['번호', st?.no ?? ''],
      ['이름', ''],
      ['관찰 메모', ''],
      ['AI 결과', ''],
      ['최종본', ''],
      ['최종본 바이트', ''],
      ['✏ 고쳐 쓰기', ''],
      ['고친 글 바이트', '']
    ],
    fx,
    lists: [{ cell: 'B3', formula: `'${XLSX_ACTS}'!$A$3:$A$${listLast}` }],
    over: [{ ref: 'B10', formula: 'ISNUMBER(SEARCH("넘음",B10))' }, { ref: 'B12', formula: 'ISNUMBER(SEARCH("넘음",B12))' }]
  }
}
