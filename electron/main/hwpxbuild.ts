import { strFromU8, strToU8, unzipSync } from 'fflate'
import { HWPX_BLANK_B64 } from './data/hwpxBlank'
import { BLANK_PNG, rezip } from './hwpdoc'
import { gianmunParas, gianmunPlain, parseGianmun } from '../../shared/gianmun'
import { columnWidths, labelColumn, specPlain, textWidth, type DocBlock, type DocCell, type DocSpec, type DocTable } from '../../shared/docspec'

/**
 * 문서 작업실 — 설계도(shared/docspec.ts)로 한글 문서(.hwpx)를 처음부터 짠다.
 *
 * 한글 2020 이 만든 빈 문서(data/hwpxBlank.ts) 위에 글꼴 · 글자 모양 · 문단 모양 · 테두리를 덧붙이고
 * 본문(section0.xml)을 새로 쓴다. 양식이 없어도 공문 계획서 모양(번호 상자 제목, 가. 1) - 단계, 표, 흐름도)이 나온다.
 * 줄 배치 정보는 쓰지 않는다 — 한글이 열 때 다시 계산한다.
 *
 * 그림은 BinData 에 넣고 문서 안에 바로 둔다(한글이 없어도 된다).
 * 서식 붙이기는 다른 문서의 모양 정의를 합쳐야 해서 한글에 맡긴다(hancomDoc.ts). 여기서는 목록만 돌려준다.
 */

/* ---------- 쪽 · 단위 ---------- */

const MARGIN_LR = 5669 // 20mm
/** 본문 너비(170mm)에서 조금 덜 */
export const BODY_W = 47600
const MM = 283.465

/* ---------- 머리 정의 ---------- */

const FONTS = ['함초롬돋움', '함초롬바탕', 'HY헤드라인M', '휴먼명조', '맑은 고딕']
const F: Record<string, number> = Object.fromEntries(FONTS.map((f, i) => [f, i]))
const TYPEINFO =
  '<hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/>'

function fontfaces(): string {
  const langs = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER']
  return (
    `<hh:fontfaces itemCnt="7">` +
    langs
      .map(
        (l) =>
          `<hh:fontface lang="${l}" fontCnt="${FONTS.length}">` +
          FONTS.map((f, i) => `<hh:font id="${i}" face="${f}" type="TTF" isEmbedded="0">${TYPEINFO}</hh:font>`).join('') +
          `</hh:fontface>`
      )
      .join('') +
    `</hh:fontfaces>`
  )
}

const NAVY = '#1F3864'

interface BorderOpt {
  l?: string
  r?: string
  t?: string
  b?: string
  w?: string
  color?: string
  fill?: string
}
const BF_DEFS: [string, BorderOpt][] = [
  ['cell', { l: 'SOLID', r: 'SOLID', t: 'SOLID', b: 'SOLID' }],
  ['cellh', { l: 'SOLID', r: 'SOLID', t: 'SOLID', b: 'SOLID', fill: '#DCE6F2' }],
  ['cellg', { l: 'SOLID', r: 'SOLID', t: 'SOLID', b: 'SOLID', fill: '#F2F2F2' }],
  ['cellflow', { l: 'SOLID', r: 'SOLID', t: 'SOLID', b: 'SOLID', fill: '#EAF1FB', color: NAVY }],
  ['none', {}],
  ['numbox', { fill: NAVY }],
  ['h1line', { b: 'SOLID', w: '0.4 mm', color: NAVY }],
  ['titlebox', { t: 'SOLID', b: 'SOLID', w: '0.7 mm', color: NAVY, fill: '#F3F6FA' }],
  ['postbox', { l: 'SOLID', r: 'SOLID', t: 'SOLID', b: 'SOLID', w: '0.5 mm', color: NAVY }],
  ['posthead', { l: 'SOLID', r: 'SOLID', t: 'SOLID', b: 'SOLID', fill: NAVY, color: NAVY }]
]
/** 빈 문서의 테두리는 1~2 번 — 우리 것은 3 번부터 */
const BF: Record<string, number> = Object.fromEntries(BF_DEFS.map(([n], i) => [n, i + 3]))

function borderFill(id: number, o: BorderOpt): string {
  const line = (tag: string, type?: string): string =>
    `<hh:${tag} type="${type ?? 'NONE'}" width="${o.w ?? '0.12 mm'}" color="${o.color ?? '#000000'}"/>`
  return (
    `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">` +
    `<hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>` +
    line('leftBorder', o.l) +
    line('rightBorder', o.r) +
    line('topBorder', o.t) +
    line('bottomBorder', o.b) +
    `<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>` +
    (o.fill ? `<hc:fillBrush><hc:winBrush faceColor="${o.fill}" hatchColor="#999999" alpha="0"/></hc:fillBrush>` : '') +
    `</hh:borderFill>`
  )
}

interface CharOpt {
  size: number
  font: string
  bold?: boolean
  color?: string
  spacing?: number
}
const CP_DEFS: [string, CharOpt][] = [
  ['title', { size: 20, font: 'HY헤드라인M', color: NAVY }],
  ['sub', { size: 11, font: '함초롬돋움', color: '#404040' }],
  ['h1', { size: 15, font: 'HY헤드라인M' }],
  ['h1num', { size: 13, font: 'HY헤드라인M', color: '#FFFFFF' }],
  ['h2', { size: 13, font: '함초롬돋움', bold: true }],
  ['body', { size: 13, font: '휴먼명조', spacing: -3 }],
  ['bodyb', { size: 13, font: '휴먼명조', bold: true, spacing: -3 }],
  ['bodyred', { size: 13, font: '휴먼명조', bold: true, spacing: -3, color: '#C00000' }],
  ['note', { size: 11, font: '함초롬돋움', spacing: -3, color: '#333333' }],
  ['noteb', { size: 11, font: '함초롬돋움', bold: true, spacing: -3, color: '#333333' }],
  ['tbl', { size: 10, font: '맑은 고딕', spacing: -3 }],
  ['tblb', { size: 10, font: '맑은 고딕', bold: true, spacing: -3 }],
  ['tblred', { size: 10, font: '맑은 고딕', bold: true, spacing: -3, color: '#C00000' }],
  ['gmtitle', { size: 16, font: '함초롬바탕', bold: true }],
  ['gm', { size: 12, font: '함초롬바탕' }],
  ['flow', { size: 10, font: '맑은 고딕', bold: true, spacing: -3, color: NAVY }],
  ['arrow', { size: 12, font: '맑은 고딕', bold: true, color: NAVY }],
  ['sign', { size: 16, font: 'HY헤드라인M' }],
  ['big', { size: 24, font: 'HY헤드라인M', color: NAVY }],
  ['pbody', { size: 12, font: '맑은 고딕', spacing: -3 }],
  ['pbodyb', { size: 12, font: '맑은 고딕', bold: true, spacing: -3 }],
  ['pbodyred', { size: 12, font: '맑은 고딕', bold: true, spacing: -3, color: '#C00000' }],
  ['phead', { size: 13, font: '맑은 고딕', bold: true, color: '#FFFFFF' }],
  ['attach', { size: 12, font: '함초롬돋움', bold: true }],
  ['attachlbl', { size: 13, font: 'HY헤드라인M' }],
  ['center', { size: 12, font: '맑은 고딕', color: '#404040' }]
]
const CP: Record<string, number> = Object.fromEntries(CP_DEFS.map(([n], i) => [n, i + 7]))

function charPr(id: number, o: CharOpt): string {
  const f = F[o.font] ?? 0
  const sp = o.spacing ?? 0
  const all = (k: string, v: number | string): string =>
    `<hh:${k} hangul="${v}" latin="${v}" hanja="${v}" japanese="${v}" other="${v}" symbol="${v}" user="${v}"/>`
  return (
    `<hh:charPr id="${id}" height="${Math.round(o.size * 100)}" textColor="${o.color ?? '#000000'}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2">` +
    all('fontRef', f) +
    all('ratio', 100) +
    all('spacing', sp) +
    all('relSz', 100) +
    all('offset', 0) +
    (o.bold ? '<hh:bold/>' : '') +
    `<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/>` +
    `<hh:outline type="NONE"/><hh:shadow type="NONE" color="#B2B2B2" offsetX="10" offsetY="10"/></hh:charPr>`
  )
}

interface ParaOpt {
  align?: 'JUSTIFY' | 'LEFT' | 'CENTER' | 'RIGHT'
  left?: number
  indent?: number
  prev?: number
  next?: number
  line?: number
  keep?: boolean
}
const PP_DEFS: [string, ParaOpt][] = [
  ['center', { align: 'CENTER' }],
  ['centersp', { align: 'CENTER', prev: 400, next: 400 }],
  ['right', { align: 'RIGHT', prev: 300 }],
  ['left', { align: 'LEFT' }],
  ['h1', { align: 'LEFT', prev: 1500, next: 300, keep: true }],
  ['h2', { align: 'LEFT', left: 300, prev: 700, next: 100, keep: true }],
  ['l1', { left: 900, indent: -1900, prev: 250 }],
  ['l2', { left: 1500, indent: -1700, prev: 200 }],
  ['l3', { left: 2400, indent: -1300, prev: 120 }],
  ['l4', { left: 3300, indent: -1100, prev: 80 }],
  ['l1k', { left: 900, indent: -1900, prev: 250, keep: true }],
  ['l2k', { left: 1500, indent: -1700, prev: 200, keep: true }],
  ['l3k', { left: 2400, indent: -1300, prev: 120, keep: true }],
  ['l4k', { left: 3300, indent: -1100, prev: 80, keep: true }],
  ['plain', { left: 900, prev: 250 }],
  ['plaink', { left: 900, prev: 250, keep: true }],
  ['note1', { left: 900, indent: -1300, prev: 120, line: 150 }],
  ['note2', { left: 1500, indent: -1300, prev: 120, line: 150 }],
  ['note3', { left: 2400, indent: -1300, prev: 100, line: 150 }],
  ['note4', { left: 3300, indent: -1300, prev: 80, line: 150 }],
  ['tblpara', { align: 'CENTER', prev: 200, next: 100 }],
  ['cellc', { align: 'CENTER', line: 135 }],
  ['celll', { align: 'LEFT', line: 135 }],
  ['cellj', { left: 0, indent: -950, line: 135 }],
  ['cellj2', { left: 0, indent: -1400, line: 135 }],
  ['attach', { align: 'LEFT', indent: -4800, prev: 100 }],
  ['attachhd', { align: 'LEFT', next: 300 }],
  ['pic', { align: 'CENTER', prev: 200, next: 200 }]
]
const PP: Record<string, number> = Object.fromEntries(PP_DEFS.map(([n], i) => [n, i + 20]))

function paraPr(id: number, o: ParaOpt): string {
  const m = (k: number): string =>
    `<hh:margin><hc:intent value="${(o.indent ?? 0) * k}" unit="HWPUNIT"/><hc:left value="${(o.left ?? 0) * k}" unit="HWPUNIT"/>` +
    `<hc:right value="0" unit="HWPUNIT"/><hc:prev value="${(o.prev ?? 0) * k}" unit="HWPUNIT"/><hc:next value="${(o.next ?? 0) * k}" unit="HWPUNIT"/></hh:margin>`
  const ls = `<hh:lineSpacing type="PERCENT" value="${o.line ?? 160}" unit="HWPUNIT"/>`
  return (
    `<hh:paraPr id="${id}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0">` +
    `<hh:align horizontal="${o.align ?? 'JUSTIFY'}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/>` +
    `<hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="${o.keep ? 1 : 0}" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>` +
    `<hh:autoSpacing eAsianEng="0" eAsianNum="0"/>` +
    `<hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">${m(1)}${ls}</hp:case>` +
    `<hp:default>${m(2)}${ls}</hp:default></hp:switch>` +
    `<hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>`
  )
}

/** 빈 문서의 머리 정의에 우리 모양을 덧붙인다. 앞의 번호(글자 0~6, 문단 0~19, 테두리 1~2)는 기본 스타일이 쓴다 */
export function buildHeader(blank: string, more: ParaOpt[] = []): string {
  const append = (xml: string, tag: string, start: number, items: string): string => {
    const re = new RegExp(`<hh:${tag} itemCnt="(\\d+)">([\\s\\S]*?)</hh:${tag}>`)
    const m = re.exec(xml)
    if (!m) throw new Error(`빈 문서에 ${tag} 가 없습니다.`)
    if (Number(m[1]) !== start) throw new Error(`빈 문서의 ${tag} 수가 예상과 다릅니다(${m[1]}).`)
    const count = (items.match(new RegExp(`<hh:${tag === 'borderFills' ? 'borderFill' : tag === 'charProperties' ? 'charPr' : 'paraPr'} `, 'g')) ?? []).length
    return xml.replace(re, `<hh:${tag} itemCnt="${start + count}">${m[2]}${items}</hh:${tag}>`)
  }
  let h = blank.replace(/<hh:fontfaces itemCnt="\d+">[\s\S]*?<\/hh:fontfaces>/, fontfaces())
  h = append(h, 'borderFills', 2, BF_DEFS.map(([n, o]) => borderFill(BF[n], o)).join(''))
  h = append(h, 'charProperties', 7, CP_DEFS.map(([n, o]) => charPr(CP[n], o)).join(''))
  h = append(h, 'paraProperties', 20, PP_DEFS.map(([n, o]) => paraPr(PP[n], o)).join('') + more.map((o, i) => paraPr(20 + PP_DEFS.length + i, o)).join(''))
  return h
}

/* ---------- 본문 ---------- */

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 표 글에서 볼 수 없는 문자(제어 문자)를 걷어 낸다 */
const clean = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

const BOLD_OF: Record<string, string> = { body: 'bodyb', tbl: 'tblb', pbody: 'pbodyb', note: 'noteb' }
const RED_OF: Record<string, string> = { body: 'bodyred', tbl: 'tblred', pbody: 'pbodyred', note: 'noteb' }

function runs(text: string, base: string): string {
  const out: string[] = []
  for (const part of clean(text).split(/(\*\*[^*]+?\*\*|!![^!]+?!!)/)) {
    if (!part) continue
    let c = base
    let t = part
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      c = BOLD_OF[base] ?? base
      t = part.slice(2, -2)
    } else if (part.startsWith('!!') && part.endsWith('!!') && part.length > 4) {
      c = RED_OF[base] ?? base
      t = part.slice(2, -2)
    }
    out.push(`<hp:run charPrIDRef="${CP[c]}"><hp:t>${esc(t)}</hp:t></hp:run>`)
  }
  return out.length ? out.join('') : `<hp:run charPrIDRef="${CP[base]}"/>`
}

function P(text: string, pp: string, cp: string, pageBreak = false): string {
  return `<hp:p id="0" paraPrIDRef="${PP[pp]}" styleIDRef="0" pageBreak="${pageBreak ? 1 : 0}" columnBreak="0" merged="0">${runs(text, cp)}</hp:p>`
}

interface CellSpec {
  lines: string[]
  bf?: string
  cp?: string
  /** 'auto' 는 글 모양을 보고 정한다 */
  pp?: string
  va?: 'TOP' | 'CENTER'
  m?: [number, number, number, number]
  cs?: number
  rs?: number
  header?: boolean
}

let tblSeq = 1000

function cellParas(c: CellSpec): string {
  const lines = c.lines.flatMap((l) => l.split('\n'))
  const pp = c.pp ?? 'cellc'
  return (lines.length ? lines : ['']).map((t) => {
    let p = pp
    if (pp === 'auto') p = /^[-·]\s/.test(t) ? 'cellj' : /^[①-⑳]\s?/.test(t) ? 'cellj2' : 'celll'
    return P(t, p, c.cp ?? 'tbl')
  }).join('')
}

/**
 * 표 하나. rows 의 null 은 합쳐져 가려진 자리다.
 * 칸 높이는 최솟값만 적는다 — 한글이 글에 맞춰 늘린다.
 */
function tableXml(widths: number[], rows: (CellSpec | null)[][], opt: { pp?: string; rowH?: number; headerRows?: number; noBorder?: boolean } = {}): string {
  const rowH = opt.rowH ?? 1000
  const trs = rows
    .map((row, r) => {
      const tcs = row
        .map((c, ci) => {
          if (!c) return ''
          const cs = c.cs ?? 1
          const rs = c.rs ?? 1
          const w = widths.slice(ci, ci + cs).reduce((a, b) => a + b, 0)
          const [ml, mr, mt, mb] = c.m ?? [510, 510, 260, 260]
          return (
            `<hp:tc name="" header="${c.header || r < (opt.headerRows ?? 0) ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${BF[c.bf ?? 'cell']}">` +
            `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${c.va ?? 'CENTER'}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${cellParas(c)}</hp:subList>` +
            `<hp:cellAddr colAddr="${ci}" rowAddr="${r}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/>` +
            `<hp:cellSz width="${w}" height="${rowH * rs}"/><hp:cellMargin left="${ml}" right="${mr}" top="${mt}" bottom="${mb}"/></hp:tc>`
          )
        })
        .join('')
      return `<hp:tr>${tcs}</hp:tr>`
    })
    .join('')
  const tw = widths.reduce((a, b) => a + b, 0)
  tblSeq++
  const tbl =
    `<hp:tbl id="${tblSeq}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" ` +
    `pageBreak="CELL" repeatHeader="${opt.headerRows ? 1 : 0}" rowCnt="${rows.length}" colCnt="${widths.length}" cellSpacing="0" borderFillIDRef="${BF[opt.noBorder ? 'none' : 'cell']}" noAdjust="0">` +
    `<hp:sz width="${tw}" widthRelTo="ABSOLUTE" height="${rowH * rows.length}" heightRelTo="ABSOLUTE" protect="0"/>` +
    `<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>` +
    `<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="510" right="510" top="141" bottom="141"/>${trs}</hp:tbl>`
  return `<hp:p id="0" paraPrIDRef="${PP[opt.pp ?? 'tblpara']}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CP.tbl}">${tbl}<hp:t/></hp:run></hp:p>`
}

/* ---------- 덩어리별 ---------- */

function titleBlock(text: string): string {
  return tableXml([BODY_W], [[{ lines: [text], bf: 'titlebox', cp: 'title', m: [600, 600, 700, 700] }]], { pp: 'center', rowH: 3000, noBorder: true })
}

function h1Block(num: number, text: string): string {
  return tableXml(
    [1900, 24000],
    [[
      { lines: [String(num)], bf: 'numbox', cp: 'h1num', m: [200, 200, 120, 120] },
      { lines: [text], bf: 'h1line', cp: 'h1', pp: 'celll', m: [700, 300, 120, 120] }
    ]],
    { pp: 'h1', rowH: 1700, noBorder: true }
  )
}

/** 짧은 글 칸은 가운데, 긴 글 · 목록 칸은 왼쪽 */
function cellAlign(text: string): string {
  const lines = text.split('\n')
  if (lines.some((l) => /^[-·①-⑳]/.test(l.trim()))) return 'auto'
  return lines.every((l) => textWidth(l) <= 14) ? 'cellc' : 'celll'
}

function tableBlock(t: DocTable): string {
  const widths = columnWidths(t, BODY_W)
  const label = labelColumn(t)
  const rows: (CellSpec | null)[][] = t.rows.map((row, r) =>
    row.map((c: DocCell | null, ci) => {
      if (!c) return null
      if (r === 0) return { lines: [c.text], bf: 'cellh', cp: 'tblb', cs: c.cs, rs: c.rs, header: true }
      if (ci === 0 && label) return { lines: [c.text], bf: 'cellg', cp: 'tblb', cs: c.cs, rs: c.rs }
      return { lines: [c.text], pp: cellAlign(c.text), cs: c.cs, rs: c.rs }
    })
  )
  return tableXml(widths, rows, { headerRows: t.rows.length > 1 ? 1 : 0 })
}

function flowBlock(steps: { head: string; desc: string }[]): string {
  const n = steps.length
  const aw = 750
  const sw = Math.floor((BODY_W - aw * (n - 1)) / n)
  const widths: number[] = []
  steps.forEach((_, i) => {
    widths.push(sw)
    if (i < n - 1) widths.push(aw)
  })
  const hasDesc = steps.some((s) => s.desc)
  const num = (i: number, h: string): string => (/^[①-⑳]/.test(h) ? h : `${String.fromCharCode(0x2460 + i)} ${h}`)
  const r1: (CellSpec | null)[] = []
  const r2: (CellSpec | null)[] = []
  steps.forEach((s, i) => {
    r1.push({ lines: [num(i, s.head)], bf: 'cellflow', cp: 'flow', m: [100, 100, 200, 200] })
    r2.push({ lines: [s.desc.replace(/\s*\/\s*/g, '\n')], bf: 'cell', cp: 'tbl', m: [80, 80, 200, 200] })
    if (i < n - 1) {
      r1.push({ lines: ['▶'], bf: 'none', cp: 'arrow', rs: hasDesc ? 2 : 1, m: [0, 0, 0, 0] })
      r2.push(null)
    }
  })
  return tableXml(widths, hasDesc ? [r1, r2] : [r1], { rowH: 1100, noBorder: true })
}

function boxBlock(title: string, lines: string[]): string {
  const rows: CellSpec[][] = []
  if (title) rows.push([{ lines: [title], bf: 'posthead', cp: 'phead', pp: 'celll', m: [800, 800, 250, 250] }])
  rows.push([{ lines: lines.length ? lines : [''], bf: 'postbox', cp: 'pbody', pp: 'auto', va: 'TOP', m: [900, 900, 400, 400] }])
  return tableXml([BODY_W], rows, { rowH: 1300, noBorder: true })
}

/* ---------- 그림 ---------- */

export interface ImageAsset {
  name: string
  data: Uint8Array
}

/** PNG · JPEG · GIF · BMP 의 가로 · 세로(픽셀)와 확장자 */
export function imageInfo(d: Uint8Array): { w: number; h: number; ext: string } | null {
  const u32 = (o: number): number => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0
  if (d.length > 24 && d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) return { w: u32(16), h: u32(20), ext: 'png' }
  if (d.length > 10 && d[0] === 0x47 && d[1] === 0x49 && d[2] === 0x46) return { w: d[6] | (d[7] << 8), h: d[8] | (d[9] << 8), ext: 'gif' }
  if (d.length > 26 && d[0] === 0x42 && d[1] === 0x4d) {
    const w = d[18] | (d[19] << 8) | (d[20] << 16) | (d[21] << 24)
    const h = Math.abs(d[22] | (d[23] << 8) | (d[24] << 16) | (d[25] << 24))
    return { w, h, ext: 'bmp' }
  }
  if (d.length > 4 && d[0] === 0xff && d[1] === 0xd8) {
    let i = 2
    while (i + 9 < d.length) {
      if (d[i] !== 0xff) {
        i++
        continue
      }
      const marker = d[i + 1]
      const len = (d[i + 2] << 8) | d[i + 3]
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { w: (d[i + 7] << 8) | d[i + 8], h: (d[i + 5] << 8) | d[i + 6], ext: 'jpg' }
      }
      i += 2 + len
    }
  }
  return null
}

const MAX_PIC_H = 62000 // 본문 높이 안쪽(약 219mm)

function picXml(binId: string, wPx: number, hPx: number, widthMm: number | null, name: string): string {
  let w = Math.round((widthMm ?? 150) * MM)
  w = Math.min(w, BODY_W)
  let h = Math.round((w * hPx) / Math.max(1, wPx))
  if (h > MAX_PIC_H) {
    w = Math.round((w * MAX_PIC_H) / h)
    h = MAX_PIC_H
  }
  tblSeq++
  const cx = Math.round(w / 2)
  const cy = Math.round(h / 2)
  return (
    `<hp:p id="0" paraPrIDRef="${PP.pic}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CP.body}">` +
    `<hp:pic id="${tblSeq}" zOrder="0" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${tblSeq + 7000}" reverse="0">` +
    `<hp:offset x="0" y="0"/><hp:orgSz width="${w}" height="${h}"/><hp:curSz width="0" height="0"/><hp:flip horizontal="0" vertical="0"/>` +
    `<hp:rotationInfo angle="0" centerX="${cx}" centerY="${cy}" rotateimage="1"/>` +
    `<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>` +
    `<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${w}" y="0"/><hc:pt2 x="${w}" y="${h}"/><hc:pt3 x="0" y="${h}"/></hp:imgRect>` +
    `<hp:imgClip left="0" right="0" top="0" bottom="0"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="0" dimheight="0"/>` +
    `<hc:img binaryItemIDRef="${binId}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:effects/>` +
    `<hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${h}" heightRelTo="ABSOLUTE" protect="0"/>` +
    `<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>` +
    `<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:shapeComment>${esc(`그림입니다.\n원본 그림의 이름: ${name}`)}</hp:shapeComment></hp:pic><hp:t/></hp:run></hp:p>`
  )
}

/* ---------- 짜기 ---------- */

export interface BuildResult {
  data: Uint8Array
  /** 알려 줄 것(못 찾은 그림 등) */
  notes: string[]
  /** 문서 끝에 붙일 서식(한글이 있어야 붙인다) */
  forms: Extract<DocBlock, { t: 'form' }>[]
}

const PARA_PP: Record<number, string> = { 1: 'l1', 2: 'l2', 3: 'l3', 4: 'l4' }

/** 설계도 → .hwpx */
export function buildHwpx(spec: DocSpec, images: ImageAsset[] = []): BuildResult {
  const files = unzipSync(Buffer.from(HWPX_BLANK_B64, 'base64'))
  const header = buildHeader(strFromU8(files['Contents/header.xml']))
  const sec = strFromU8(files['Contents/section0.xml'])
  const notes: string[] = []
  const forms: BuildResult['forms'] = []

  // 첫 문단의 쪽 설정(secPr)은 빈 문서 것을 쓰되 여백만 바꾸고, 쪽 번호를 단다
  const headEnd = sec.indexOf('<hp:p ')
  const secPr = /<hp:secPr[\s\S]*?<\/hp:secPr>/.exec(sec)?.[0]
  if (headEnd < 0 || !secPr) throw new Error('빈 문서의 쪽 설정을 찾지 못했습니다.')
  const page = secPr.replace(
    /<hp:margin [^>]*\/>/,
    `<hp:margin header="2835" footer="2835" gutter="0" left="${MARGIN_LR}" right="${MARGIN_LR}" top="4252" bottom="4252"/>`
  )
  const first =
    `<hp:p id="0" paraPrIDRef="${PP.left}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CP.note}">${page}` +
    `<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>` +
    `<hp:ctrl><hp:pageNum pos="BOTTOM_CENTER" formatType="DIGIT" sideChar="-"/></hp:ctrl></hp:run></hp:p>`

  const bin: { id: string; file: string; data: Uint8Array; mime: string }[] = []
  const out: string[] = []
  let pendingBreak = false
  const push = (xml: string): void => {
    if (pendingBreak) {
      // 쪽 나눔은 다음 문단의 pageBreak 로 — 빈 문단을 따로 두지 않는다
      xml = xml.replace(/^<hp:p ([^>]*?)pageBreak="0"/, '<hp:p $1pageBreak="1"')
      pendingBreak = false
    }
    out.push(xml)
  }

  const blocks = spec.blocks
  blocks.forEach((b, idx) => {
    const next = blocks[idx + 1]
    // 표 · 흐름도 바로 앞 문단은 표와 같은 쪽에 둔다
    const keep = !!next && (next.t === 'table' || next.t === 'flow' || next.t === 'image')
    switch (b.t) {
      case 'title':
        push(titleBlock(b.text))
        break
      case 'subtitle':
        push(P(b.text, 'right', 'sub'))
        break
      case 'h1':
        push(h1Block(b.num, b.text))
        break
      case 'h2':
        push(P(b.text, 'h2', 'h2'))
        break
      case 'para':
        push(P(b.text, PARA_PP[b.level] + (keep ? 'k' : ''), 'body'))
        break
      case 'plain':
        push(P(b.text, keep ? 'plaink' : 'plain', 'body'))
        break
      case 'note':
        push(P(b.text, `note${b.level}`, 'note'))
        break
      case 'table':
        push(tableBlock(b.table))
        break
      case 'flow':
        push(flowBlock(b.steps))
        break
      case 'box':
        push(boxBlock(b.title, b.lines))
        break
      case 'center':
        push(P(b.text, 'centersp', 'center'))
        break
      case 'right':
        push(P(b.text, 'right', 'sub'))
        break
      case 'big':
        push(P(b.text, 'center', 'big'))
        break
      case 'sign':
        push(P(b.text, 'centersp', 'sign'))
        break
      case 'attachLabel':
        push(P(`[${b.text.replace(/^\[|\]$/g, '')}]`, 'attachhd', 'attachlbl'))
        break
      case 'attachList':
        b.items.forEach((it, k) => {
          const text = k === 0 ? `붙임  ${it}` : `        ${it}`
          push(P(text, 'attach', 'attach'))
        })
        break
      case 'pagebreak':
        pendingBreak = true
        break
      case 'image': {
        const found = images.find((im) => im.name === b.name)
        const info = found ? imageInfo(found.data) : null
        if (!found || !info) {
          notes.push(found ? `그림 '${b.name}' 을(를) 읽지 못해 자리 표시만 넣었습니다.` : `그림 '${b.name}' 을(를) 자료에서 찾지 못해 자리 표시만 넣었습니다.`)
          push(P(`[그림: ${b.name}]`, 'centersp', 'center'))
          break
        }
        const id = `image${bin.length + 1}`
        bin.push({ id, file: `BinData/${id}.${info.ext}`, data: found.data, mime: info.ext === 'jpg' ? 'image/jpeg' : `image/${info.ext}` })
        push(picXml(id, info.w, info.h, b.widthMm, b.name))
        break
      }
      case 'form':
        forms.push(b)
        break
    }
  })
  if (pendingBreak && forms.length === 0) notes.push('맨 끝의 쪽나눔은 뺐습니다.')
  if (!out.length) out.push(P('', 'left', 'body'))

  files['Contents/header.xml'] = strToU8(header)
  files['Contents/section0.xml'] = strToU8(sec.slice(0, headEnd) + first + out.join('') + '</hs:sec>')
  for (const b of bin) files[b.file] = new Uint8Array(b.data)
  if (bin.length) {
    const hpf = strFromU8(files['Contents/content.hpf'])
    const items = bin.map((b) => `<opf:item id="${b.id}" href="${b.file}" media-type="${b.mime}" isEmbeded="1"/>`).join('')
    files['Contents/content.hpf'] = strToU8(hpf.replace(/(<opf:item id="header"[^>]*\/>)/, `$1${items}`))
  }
  const title = spec.blocks.find((b) => b.t === 'title')
  if (title && 'text' in title) {
    const hpf = strFromU8(files['Contents/content.hpf'])
    files['Contents/content.hpf'] = strToU8(hpf.replace(/<opf:title\s*\/>|<opf:title>[^<]*<\/opf:title>/, `<opf:title>${esc(title.text)}</opf:title>`))
  }
  files['Preview/PrvText.txt'] = strToU8(specPlain(spec).slice(0, 1000))
  files['Preview/PrvImage.png'] = new Uint8Array(BLANK_PNG)
  return { data: rezip(files), notes, forms }
}

/**
 * 기안문 글 → .hwpx (3.9.11~). 번호는 글자로 두고, 단계 들여쓰기와 둘째 줄 맞춤은 문단 모양으로 넣는다
 * (전에는 줄머리 빈칸이 한글에서 사라져 모두 왼쪽에 붙었다). 첫 줄은 제목으로.
 */
export function buildGianmun(text: string): Uint8Array {
  const { title } = parseGianmun(text)
  const more: ParaOpt[] = []
  const para = (o: ParaOpt): number => {
    let i = more.findIndex((x) => x.left === o.left && x.indent === o.indent)
    if (i < 0) i = more.push(o) - 1
    return 20 + PP_DEFS.length + i
  }
  const line = (s: string, pp: number, cp: string): string =>
    `<hp:p id="0" paraPrIDRef="${pp}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${CP[cp]}">${s ? `<hp:t>${esc(clean(s))}</hp:t>` : ''}</hp:run></hp:p>`
  const out: string[] = []
  if (title) out.push(line(title, PP.center, 'gmtitle'), line('', PP.left, 'gm'))
  for (const p of gianmunParas(text)) out.push(line(p.text, para({ left: p.left, indent: -p.hang }), 'gm'))

  const files = unzipSync(Buffer.from(HWPX_BLANK_B64, 'base64'))
  const sec = strFromU8(files['Contents/section0.xml'])
  const headEnd = sec.indexOf('<hp:p ')
  const secPr = /<hp:secPr[\s\S]*?<\/hp:secPr>/.exec(sec)?.[0]
  if (headEnd < 0 || !secPr) throw new Error('빈 문서의 쪽 설정을 찾지 못했습니다.')
  const page = secPr.replace(/<hp:margin [^>]*\/>/, `<hp:margin header="2835" footer="2835" gutter="0" left="${MARGIN_LR}" right="${MARGIN_LR}" top="4252" bottom="4252"/>`)
  const setup = `${page}<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>`
  if (!out.length) out.push(line('', PP.left, 'gm'))
  // 쪽 설정은 첫 문단 안에 — 빈 줄이 하나 더 생기지 않는다
  out[0] = out[0].replace(/(<hp:run [^>]*>)/, (m) => `${m}${setup}`)
  files['Contents/header.xml'] = strToU8(buildHeader(strFromU8(files['Contents/header.xml']), more))
  files['Contents/section0.xml'] = strToU8(`${sec.slice(0, headEnd)}${out.join('')}</hs:sec>`)
  files['Preview/PrvText.txt'] = strToU8(gianmunPlain(text).slice(0, 1000))
  files['Preview/PrvImage.png'] = new Uint8Array(BLANK_PNG)
  return rezip(files)
}
