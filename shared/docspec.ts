/**
 * 문서 작업실 — AI 가 쓰는 "문서 설계도" 와 그 읽기.
 *
 * 양식 문단을 복제하는 방식(hwpgen.ts)과 달리, 설계도는 문서의 모양을 처음부터 적는다.
 * 번호 상자 제목 · 가. 1) - 단계 문단 · 칸 합친 표 · 흐름도 · 게시용 상자 · 쪽 나눔 · 붙임 · 그림 · 붙일 서식.
 * 한글 문서로 짜는 일은 electron/main/hwpxbuild.ts 가 한다. 여기는 글만 다루는 순수 함수다(시험: tests/t_docspec.cjs).
 *
 * 설계도 한 줄 = 한 덩어리. 줄 머리로 종류를 정한다.
 *
 *   제목: 2026학년도 교내 외부인 출입관리 계획
 *   부제: ○○고등학교
 *   # 관련 근거                 ← 번호 상자 큰 제목(번호는 프로그램이 1, 2, 3 … 으로 붙인다)
 *   ## 가. 추진 조직             ← 작은 제목
 *   가. 본문 / 1) 본문 / - 본문 / · 본문 / ※ 본문 / 그냥 글
 *   표 | 표 첫열 | 표 2:5:2      ← 다음 줄부터 | 칸 | 칸 | 행. 첫 행은 머리. ^ 는 위 칸과, < 는 왼쪽 칸과 합침
 *   흐름: 방문예약(담당 교직원에게) > 예약 확인 > 신분 확인
 *   상자: 1. 출입 절차           ← 다음 줄부터 /상자 까지 상자 안 글
 *   가운데: 글 | 오른쪽: 글 | 큰제목: 글 | 서명: ○○고등학교장
 *   붙임: 1. 출입수칙 1부.       ← 붙임 목록(이어지는 "2. …" 줄도 붙임으로)
 *   붙임표시: 붙임 1             ← 붙임 쪽 맨 위 [붙임 1]
 *   쪽나눔
 *   그림: 파일 이름 (폭 160)
 *   서식: 파일 이름 (시작: 〔별표 1]) (바꾸기: ○○학교장 = ○○고등학교장)
 *   메모: 담당자에게만 보이는 말(문서에 넣지 않음)
 *
 * 글 안에서 **굵게**, !!빨강!! 을 쓸 수 있다.
 */

export type DocLevel = 1 | 2 | 3 | 4

export type DocBlock =
  | { t: 'title'; text: string }
  | { t: 'subtitle'; text: string }
  | { t: 'h1'; num: number; text: string }
  | { t: 'h2'; text: string }
  /** 단계 문단. level 1 = 가. / 2 = 1) / 3 = - 가) / 4 = · */
  | { t: 'para'; level: DocLevel; text: string }
  /** ※ 알림. level 은 바로 앞 문단 단계를 따른다 */
  | { t: 'note'; level: DocLevel; text: string }
  /** 단계 없는 글(들여쓰기 없이) */
  | { t: 'plain'; text: string }
  | { t: 'table'; table: DocTable }
  | { t: 'flow'; steps: { head: string; desc: string }[] }
  | { t: 'box'; title: string; lines: string[] }
  | { t: 'center'; text: string }
  | { t: 'right'; text: string }
  | { t: 'big'; text: string }
  | { t: 'sign'; text: string }
  | { t: 'attachList'; items: string[] }
  | { t: 'attachLabel'; text: string }
  | { t: 'pagebreak' }
  | { t: 'image'; name: string; widthMm: number | null }
  | { t: 'form'; name: string; start: string; replace: [string, string][] }

export interface DocCell {
  text: string
  /** 합친 칸: 오른쪽으로 몇 칸, 아래로 몇 칸 */
  cs: number
  rs: number
}

export interface DocTable {
  /** 열 너비 비율(합은 상관없음). 비어 있으면 글 길이로 정한다 */
  ratio: number[]
  /** 첫 열을 항목 이름 칸(회색 · 굵게)으로 */
  firstCol: boolean
  /** 행마다 칸. 합쳐져 가려진 자리는 null */
  rows: (DocCell | null)[][]
  cols: number
}

export interface DocSpec {
  blocks: DocBlock[]
  /** AI 가 남긴 메모(문서에 넣지 않는다) */
  memos: string[]
  /** 읽다가 알아채고 고친 것 · 버린 줄 */
  warnings: string[]
}

/* ---------- 글자 폭 ---------- */

/** 대략의 글자 폭(한글 1, 영문 · 숫자 · 공백 0.55) */
export function textWidth(s: string): number {
  let w = 0
  for (const ch of s) w += /[\u0000-ÿ]/.test(ch) ? 0.55 : 1
  return w
}

/* ---------- 단계 기호 ---------- */

/** 줄 머리를 보고 단계를 정한다. 없으면 0 */
export function levelOf(line: string): DocLevel | 0 {
  const s = line.trimStart()
  if (/^[가-하]\.\s/.test(s)) return 1
  if (/^\d{1,2}\)\s/.test(s) || /^\(\d{1,2}\)\s/.test(s)) return 2
  if (/^[-–]\s/.test(s) || /^[가-하]\)\s/.test(s) || /^\([가-하]\)\s/.test(s) || /^[①-⑳]\s?/.test(s)) return 3
  if (/^[·•∙]\s?/.test(s)) return 4
  return 0
}

/* ---------- 읽기 ---------- */

const HEAD_WORDS: [RegExp, string][] = [
  [/^제목\s*[:：]\s*/, 'title'],
  [/^부제\s*[:：]\s*/, 'subtitle'],
  [/^가운데\s*[:：]\s*/, 'center'],
  [/^오른쪽\s*[:：]\s*/, 'right'],
  [/^큰\s*제목\s*[:：]\s*/, 'big'],
  [/^서명\s*[:：]\s*/, 'sign'],
  [/^붙임\s*표시\s*[:：]\s*/, 'attachLabel'],
  [/^메모\s*[:：]\s*/, 'memo']
]

/** "| a | b |" → ['a','b']. \| 는 글자 | */
export function splitCells(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return body.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').trim())
}

const isRule = (cells: string[]): boolean => cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c))

/** 표 줄들 → 합친 칸을 푼 표 */
export function parseTable(head: string, lines: string[], warn: (s: string) => void): DocTable | null {
  const opt = head.replace(/^표\s*/, '')
  const ratio = (/(\d+(?:\.\d+)?(?:\s*:\s*\d+(?:\.\d+)?)+)/.exec(opt)?.[1] ?? '')
    .split(':')
    .map((x) => Number(x.trim()))
    .filter((x) => x > 0)
  const firstCol = /첫\s*열/.test(opt)
  const raw = lines.map(splitCells).filter((r) => !isRule(r))
  if (!raw.length) return null
  const cols = Math.max(...raw.map((r) => r.length))
  if (cols > 12) {
    warn('표의 열이 12개가 넘어 앞의 12열만 썼습니다.')
  }
  const n = Math.min(cols, 12)
  const grid: (DocCell | null)[][] = raw.map((r) => {
    const row: (DocCell | null)[] = []
    for (let c = 0; c < n; c++) row.push({ text: r[c] ?? '', cs: 1, rs: 1 })
    return row
  })
  // 합치기: < 는 왼쪽, ^ 는 위
  const owner: ([number, number] | null)[][] = grid.map((r) => r.map(() => null))
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < n; c++) {
      const cell = grid[r][c]
      if (!cell) continue
      if (cell.text === '<' && c > 0) {
        const [orr, oc] = owner[r][c - 1] ?? [r, c - 1]
        const o = grid[orr][oc]
        if (o && orr === r) {
          o.cs = c - oc + 1
          grid[r][c] = null
          owner[r][c] = [orr, oc]
          continue
        }
        cell.text = ''
      } else if (cell.text === '^' && r > 0) {
        const [orr, oc] = owner[r - 1][c] ?? [r - 1, c]
        const o = grid[orr][oc]
        if (o && oc === c) {
          o.rs = r - orr + 1
          grid[r][c] = null
          owner[r][c] = [orr, oc]
          continue
        }
        cell.text = ''
      }
      owner[r][c] = [r, c]
    }
  }
  // 세로로 합친 칸이 가로로도 합쳐 있으면 아래 행의 오른쪽 자리도 비운다
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < n; c++) {
      const o = grid[r][c]
      if (!o || (o.cs === 1 && o.rs === 1)) continue
      for (let rr = r; rr < r + o.rs; rr++) for (let cc = c; cc < c + o.cs; cc++) if (rr !== r || cc !== c) grid[rr][cc] = null
    }
  }
  const okRatio = ratio.length === n ? ratio : []
  if (ratio.length && ratio.length !== n) warn(`표 열 너비(${ratio.join(':')})가 열 수(${n})와 달라 글 길이로 정했습니다.`)
  return { ratio: okRatio, firstCol, rows: grid, cols: n }
}

function parseFlow(body: string): { head: string; desc: string }[] {
  return body
    .split(/\s*(?:>|→|▶)\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(.*?)\s*[(（](.*)[)）]\s*$/.exec(s)
      return m ? { head: m[1].trim(), desc: m[2].trim() } : { head: s, desc: '' }
    })
    .slice(0, 8)
}

function parseImage(body: string): { name: string; widthMm: number | null } {
  const w = /\(\s*폭\s*(\d{2,3})\s*\)/.exec(body)
  return { name: body.replace(/\(\s*폭\s*\d+\s*\)/, '').trim(), widthMm: w ? Math.min(170, Math.max(30, Number(w[1]))) : null }
}

function parseForm(body: string): { name: string; start: string; replace: [string, string][] } {
  const start = /\(\s*시작\s*[:：]\s*([^)]*?)\s*\)/.exec(body)?.[1] ?? ''
  const replace: [string, string][] = []
  for (const m of body.matchAll(/\(\s*바꾸기\s*[:：]\s*([^)]*?)\s*\)/g)) {
    for (const pair of m[1].split(/\s*[,;]\s*/)) {
      const [a, b] = pair.split(/\s*=\s*/)
      if (a && b !== undefined && a !== b) replace.push([a, b])
    }
  }
  const name = body.replace(/\([^)]*\)/g, '').trim()
  return { name, start, replace }
}

/** 설계도 글 → 덩어리들. 알아볼 수 없는 줄도 버리지 않고 글로 둔다 */
export function parseSpec(src: string): DocSpec {
  const lines = src.replace(/\r\n?/g, '\n').replace(/^```[a-z]*\n|\n```\s*$/g, '').split('\n')
  const blocks: DocBlock[] = []
  const memos: string[] = []
  const warnings: string[] = []
  const warn = (s: string): void => {
    if (!warnings.includes(s)) warnings.push(s)
  }
  let h1 = 0
  let lastLevel: DocLevel = 1
  let i = 0
  while (i < lines.length) {
    const line = lines[i].replace(/\s+$/, '')
    const s = line.trim()
    i++
    if (!s) continue

    if (/^쪽\s*나눔$/.test(s) || /^-{3,}$/.test(s)) {
      blocks.push({ t: 'pagebreak' })
      continue
    }
    // 머리 낱말
    const hw = HEAD_WORDS.find(([re]) => re.test(s))
    if (hw) {
      const text = s.replace(hw[0], '').trim()
      if (hw[1] === 'memo') memos.push(text)
      else if (text) blocks.push({ t: hw[1], text } as DocBlock)
      continue
    }
    if (/^#\s+/.test(s) || /^#[^#]/.test(s)) {
      h1++
      lastLevel = 1
      const text = s.replace(/^#\s*/, '').replace(/^(\d{1,2}|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ])[.)]?\s+/, '').trim()
      blocks.push({ t: 'h1', num: h1, text })
      continue
    }
    if (/^##+\s*/.test(s)) {
      lastLevel = 1
      blocks.push({ t: 'h2', text: s.replace(/^##+\s*/, '').trim() })
      continue
    }
    if (/^표(\s|$)/.test(s) || /^\|/.test(s)) {
      const head = /^\|/.test(s) ? '표' : s
      const rows: string[] = /^\|/.test(s) ? [s] : []
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++].trim())
      const table = parseTable(head, rows, warn)
      if (table) blocks.push({ t: 'table', table })
      else warn('행이 없는 표를 뺐습니다.')
      continue
    }
    if (/^흐름\s*[:：]/.test(s)) {
      const steps = parseFlow(s.replace(/^흐름\s*[:：]\s*/, ''))
      if (steps.length >= 2) blocks.push({ t: 'flow', steps })
      else warn('단계가 하나뿐인 흐름도는 글로 바꿨습니다.')
      if (steps.length < 2 && steps[0]) blocks.push({ t: 'plain', text: steps[0].head })
      continue
    }
    if (/^상자\s*[:：]/.test(s)) {
      const title = s.replace(/^상자\s*[:：]\s*/, '').trim()
      const inner: string[] = []
      while (i < lines.length) {
        const t = lines[i].trim()
        if (/^\/\s*상자$/.test(t) || /^끝\s*상자$/.test(t)) {
          i++
          break
        }
        if (/^(#|상자\s*[:：]|쪽\s*나눔$|표(\s|$)|붙임\s*[:：]|서명\s*[:：])/.test(t)) break
        if (t) inner.push(t)
        i++
      }
      blocks.push({ t: 'box', title, lines: inner })
      continue
    }
    if (/^붙임\s*[:：]/.test(s)) {
      const items = [s.replace(/^붙임\s*[:：]\s*/, '').trim()].filter(Boolean)
      while (i < lines.length && /^\s*\d{1,2}\.\s/.test(lines[i]) && items.length) items.push(lines[i++].trim())
      blocks.push({ t: 'attachList', items })
      continue
    }
    if (/^그림\s*[:：]/.test(s)) {
      const im = parseImage(s.replace(/^그림\s*[:：]\s*/, ''))
      if (im.name) blocks.push({ t: 'image', ...im })
      continue
    }
    if (/^서식\s*[:：]/.test(s)) {
      const f = parseForm(s.replace(/^서식\s*[:：]\s*/, ''))
      if (f.name) blocks.push({ t: 'form', ...f })
      continue
    }
    if (/^※/.test(s)) {
      blocks.push({ t: 'note', level: lastLevel, text: s })
      continue
    }
    const lv = levelOf(s)
    if (lv) {
      lastLevel = lv
      blocks.push({ t: 'para', level: lv, text: s })
      continue
    }
    blocks.push({ t: 'plain', text: s })
  }
  if (!blocks.some((b) => b.t === 'title')) warn('제목 줄(제목: …)이 없습니다.')
  return { blocks, memos, warnings }
}

/* ---------- 표 너비 ---------- */

/** 열마다 너비(한글 단위). total 은 표 전체 너비 */
export function columnWidths(table: DocTable, total: number): number[] {
  const n = table.cols
  let weights: number[]
  if (table.ratio.length === n) {
    weights = table.ratio
  } else {
    weights = Array.from({ length: n }, (_, c) => {
      let best = 2
      for (const row of table.rows) {
        const cell = row[c]
        if (!cell || cell.cs > 1) continue
        for (const ln of cell.text.split('\n')) best = Math.max(best, textWidth(ln.replace(/\*\*|!!/g, '')))
      }
      // 긴 글 칸은 줄을 바꿔 쓰면 되니 너무 넓히지 않는다
      return Math.min(Math.max(best, 3.5), 26)
    })
  }
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  const min = Math.min(3600, Math.floor(total / n))
  let ws = weights.map((w) => Math.max(min, Math.round((total * w) / sum)))
  // 최소 너비를 맞추느라 넘친 만큼 가장 넓은 열에서 덜어 낸다
  let over = ws.reduce((a, b) => a + b, 0) - total
  while (over > 0) {
    const k = ws.indexOf(Math.max(...ws))
    const cut = Math.min(over, ws[k] - min)
    if (cut <= 0) break
    ws[k] -= cut
    over -= cut
  }
  const diff = total - ws.reduce((a, b) => a + b, 0)
  ws[ws.length - 1] += diff
  ws = ws.map((w) => Math.max(1000, w))
  return ws
}

/** 첫 열을 항목 이름 칸으로 볼까 — 지정했거나, 3행 넘는 표에서 첫 열 글이 모두 짧으면 */
export function labelColumn(table: DocTable): boolean {
  if (table.firstCol) return true
  if (table.rows.length < 3 || table.cols < 2) return false
  const firsts = table.rows.slice(1).map((r) => r[0]).filter((c): c is DocCell => !!c)
  return firsts.length > 0 && firsts.every((c) => textWidth(c.text) <= 10 && !/^[-·]/.test(c.text))
}

/* ---------- 쓰기(설계도 글로 되돌리기) — 화면에서 고친 뒤 다시 쓰고 시험에 쓴다 ---------- */

export function specToText(spec: DocSpec): string {
  const out: string[] = []
  for (const b of spec.blocks) {
    switch (b.t) {
      case 'title': out.push(`제목: ${b.text}`); break
      case 'subtitle': out.push(`부제: ${b.text}`); break
      case 'h1': out.push(`# ${b.text}`); break
      case 'h2': out.push(`## ${b.text}`); break
      case 'para': case 'note': case 'plain': out.push(b.text); break
      case 'center': out.push(`가운데: ${b.text}`); break
      case 'right': out.push(`오른쪽: ${b.text}`); break
      case 'big': out.push(`큰제목: ${b.text}`); break
      case 'sign': out.push(`서명: ${b.text}`); break
      case 'attachLabel': out.push(`붙임표시: ${b.text}`); break
      case 'pagebreak': out.push('쪽나눔'); break
      case 'attachList': out.push(`붙임: ${b.items[0] ?? ''}`, ...b.items.slice(1)); break
      case 'flow': out.push(`흐름: ${b.steps.map((x) => (x.desc ? `${x.head}(${x.desc})` : x.head)).join(' > ')}`); break
      case 'box': out.push(`상자: ${b.title}`, ...b.lines, '/상자'); break
      case 'image': out.push(`그림: ${b.name}${b.widthMm ? ` (폭 ${b.widthMm})` : ''}`); break
      case 'form':
        out.push(`서식: ${b.name}${b.start ? ` (시작: ${b.start})` : ''}${b.replace.length ? ` (바꾸기: ${b.replace.map(([a, c]) => `${a} = ${c}`).join(', ')})` : ''}`)
        break
      case 'table': {
        const t = b.table
        out.push(`표${t.firstCol ? ' 첫열' : ''}${t.ratio.length ? ` ${t.ratio.join(':')}` : ''}`)
        const seen = t.rows.map((r) => r.map(() => ''))
        t.rows.forEach((r, ri) =>
          r.forEach((c, ci) => {
            if (!c) return
            for (let rr = ri; rr < ri + c.rs; rr++) for (let cc = ci; cc < ci + c.cs; cc++) if (rr !== ri || cc !== ci) seen[rr][cc] = rr === ri ? '<' : '^'
          })
        )
        t.rows.forEach((r, ri) => {
          const cells = r.map((c, ci) => (c ? c.text.replace(/\|/g, '\\|').replace(/\n/g, '<br>') : seen[ri][ci] || '^'))
          out.push(`| ${cells.join(' | ')} |`)
          if (ri === 0) out.push(`|${cells.map(() => '---').join('|')}|`)
        })
        break
      }
    }
  }
  for (const m of spec.memos) out.push(`메모: ${m}`)
  return out.join('\n')
}

/** 문서에 든 글만(미리보기 · 검사 · 개인정보 찾기에 쓴다) */
export function specPlain(spec: DocSpec): string {
  const out: string[] = []
  for (const b of spec.blocks) {
    if ('text' in b && typeof b.text === 'string') out.push(b.text)
    else if (b.t === 'table') b.table.rows.forEach((r) => out.push(r.map((c) => c?.text ?? '').join(' | ')))
    else if (b.t === 'flow') out.push(b.steps.map((x) => `${x.head} ${x.desc}`).join(' → '))
    else if (b.t === 'box') out.push(b.title, ...b.lines)
    else if (b.t === 'attachList') out.push(...b.items)
  }
  return out.join('\n').replace(/\*\*|!!/g, '')
}

/** 설계도가 부른 그림 · 서식 이름 */
export function specAssets(spec: DocSpec): { images: string[]; forms: string[] } {
  return {
    images: spec.blocks.flatMap((b) => (b.t === 'image' ? [b.name] : [])),
    forms: spec.blocks.flatMap((b) => (b.t === 'form' ? [b.name] : []))
  }
}

/** 이름으로 자료 찾기 — 확장자 · 공백 · 대소문자는 보지 않고, 못 찾으면 앞부분이 같은 것 */
export function matchAsset<T extends { name: string }>(want: string, list: T[]): T | null {
  const norm = (s: string): string => s.toLowerCase().replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\s_\-()[\]]/g, '')
  const w = norm(want)
  if (!w) return null
  return list.find((x) => norm(x.name) === w) ?? list.find((x) => norm(x.name).includes(w) || w.includes(norm(x.name))) ?? null
}

/* ---------- AI 에게 주는 설계도 쓰는 법 ---------- */

export const SPEC_GUIDE = `설계도 쓰는 법 (한 줄에 한 덩어리, 줄 머리로 종류를 정합니다)
제목: 문서 제목                      ← 맨 위에 한 번
부제: 학교명 또는 부서                 ← 제목 아래 오른쪽 작은 글(없어도 됨)
# 큰 제목                             ← 번호 상자 제목. 번호(1, 2, 3)는 프로그램이 붙이니 쓰지 마세요
## 가. 작은 제목                       ← 큰 제목 아래 묶음 제목
가. 문장 / 나. 문장                   ← 1단계
1) 문장 / 2) 문장                     ← 2단계
- 문장  또는 가) 문장  또는 ① 문장       ← 3단계
· 문장                               ← 4단계
※ 알림 문장                          ← 바로 앞 단계에 맞춰 작게
**굵게** · !!빨간 굵은 글!!            ← 줄 안에서 강조(꼭 필요한 곳만)
표                                   ← 다음 줄부터 마크다운 표. 첫 행은 머리. 열 너비는 프로그램이 정합니다
| 구분 | 시간 | 내용 |
|---|---|---|
| 등교 | 07:30 ~ 08:30 | 개방 |
| ^ | 08:30 ~ 16:30 | 폐쇄<br>지정 출입문 운영 |   ← ^ 는 위 칸과 합침, < 는 왼쪽 칸과 합침, <br> 은 칸 안 줄바꿈
  "표 첫열" 이라고 쓰면 첫 열을 항목 이름 칸(회색 · 굵게)으로, "표 2:5:2" 처럼 쓰면 열 너비 비율을 정합니다.
흐름: 방문예약(담당 교직원에게 예약) > 예약 확인(배움터지킴이실) > 방문증 발급   ← 절차 흐름도(2~6단계, 괄호 안은 설명)
상자: 1. 출입 절차                     ← 게시용 상자. 다음 줄들이 상자 안 글, /상자 로 닫습니다
- 상자 안 글
/상자
가운데: 글 / 오른쪽: 글 / 큰제목: 붙임 쪽의 큰 제목 / 서명: ○○고등학교장
붙임: 1. 교내 외부인 출입수칙(게시용) 1부.   ← 본문 끝 붙임 목록. 다음 줄부터 "2. …" 로 이어 씁니다. 마지막 항목 끝에 "  끝."
쪽나눔                               ← 새 쪽에서 시작(붙임 앞)
붙임표시: 붙임 1                       ← 붙임 쪽 맨 위 [붙임 1]
그림: 자료 파일 이름 (폭 150)             ← [자료]에 있는 그림을 그 자리에 넣음(폭은 mm, 생략 가능)
서식: 자료 파일 이름 (시작: 〔별표 1]) (바꾸기: ○○학교장 = 우리학교장)  ← [자료]의 한글 서식을 문서 끝에 그대로 붙임
메모: 담당자에게 알릴 말                  ← 문서에는 들어가지 않습니다`

/* ---------- 문서 작업실 화면 ↔ 메인 ---------- */

export type StudioSourceKind = 'text' | 'image' | 'scan' | 'form'

export interface StudioSource {
  id: string
  name: string
  kind: StudioSourceKind
  chars: number
  /** 알릴 말(읽지 못함 등) */
  note: string
}

/** 그림 한 장(base64) */
export interface StudioPicture {
  mime: string
  data: string
}

export interface StudioRequest {
  /** 무엇을 만들지(선생님 말) */
  ask: string
  /** 사진 · 스캔도 AI 에 보낼지 */
  sendImages: boolean
  /** 화면이 스캔 PDF 를 쪽 그림으로 바꿔 보낸 것 */
  scanImages: StudioPicture[]
  /** 고른 문서 종류의 쓰는 법 · 우리 학교 글 예시 (학교 문서 만들기에서 문서를 골랐을 때, 3.8.6~) */
  hint?: string
  /** 찾지 못할 수 있어 선생님이 직접 적은, 더 가릴 이름 */
  names?: string[]
}

/** 양식을 틀로 설계도를 짤 때 (학교 문서 만들기 ② 양식 등록, 3.8.6~) */
export interface StudioFormRequest {
  formId: number
  title: string
  content: string
  hint?: string
  names?: string[]
}

/** 양식 설계도 — plan 은 "[P3] 문단" · "[T0] + | 칸 |" 줄 (shared/docmerge.ts) */
export interface StudioFormDraft {
  ok: boolean
  error?: string
  plan: string
  findings: string
  questions: string
  notes: string[]
  /** AI 에 실제로 보낸 글(가명으로 바꾼 것) */
  sentToAi: string
}

export interface StudioDraft {
  ok: boolean
  error?: string
  spec: string
  findings: string
  questions: string
  notes: string[]
}

export interface StudioBuild {
  ok: boolean
  error?: string
  /** 미리보기(한글이 있을 때) */
  pdf?: Uint8Array
  pages: number
  notes: string[]
  /** 저장할 수 있는 꼴 */
  formats: ('hwp' | 'hwpx')[]
}

export interface StudioVisual {
  ok: boolean
  error?: string
  spec: string
  problems: string
  applied: number
}
