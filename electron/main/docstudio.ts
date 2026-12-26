/**
 * AI 문서 작업실 — 근거 자료를 읽고, 차례를 세우고, 나눠 쓰고, 근거와 맞춰 보고, 짠 쪽을 눈으로 보고 고친다.
 *
 *   1. 근거 정리 : 긴 자료는 먼저 요점만 뽑는다(숫자 · 날짜 · 법령 · 연락처는 그대로)
 *   2. 차례     : 큰 제목(#)과 붙임 계획
 *   3. 나눠 쓰기 : 큰 제목 몇 개씩 설계도(shared/docspec.ts)로 쓴다 — 한 번에 쓰면 출력 한도에 잘린다
 *   4. 검사     : 근거와 어긋난 곳 · 물어볼 것 · 고칠 줄
 *   5. 눈으로 보기: 한글로 짠 쪽 그림을 보여 주고 고칠 줄을 받는다(화면이 최대 2번 돌린다)
 *
 * 보내기 전에 사람 이름 · 휴대전화 · 주민번호를 가명으로 바꾸고, 돌아온 글에서 되돌린다.
 * (기관 전화번호는 문서에 그대로 들어가야 하므로 가리지 않는다)
 * 한글 파일 짜기와 서식 붙이기는 hwpxbuild.ts · hancomDoc.ts 가 한다.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { LocalSettings, ModelChoice } from '../../shared/types'
import { parseSpec, specAssets, matchAsset, specToText, SPEC_GUIDE } from '../../shared/docspec'
import type { DocBlock, StudioBuild, StudioDraft, StudioFormDraft, StudioRequest, StudioSource, StudioSourceKind, StudioVisual } from '../../shared/docspec'
import { formContent, itemsOfPlan, planOfItems, planProblems, reviewText } from '../../shared/docmerge'
import { askStudio, composeFromForm, studioProvider, type StudioImage } from './ai'
import { buildAliases, findIdNumbers, findNameCandidates, maskText } from './anonymize'
import { buildFromFrame, readFrame } from './hwpgen'
import { extractFile } from './extract'
import { buildHwpx, type ImageAsset } from './hwpxbuild'
import { hancomProblem, runHancom, said } from './hancomDoc'

/* ---------- 자료 ---------- */

interface Held extends StudioSource {
  path: string
  text: string
}

const IMAGE_EXT: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp' }
const MAX_SOURCE = 40 * 1024 * 1024

let workDir = ''
const held: Held[] = []
let seq = 0

function dir(): string {
  if (!workDir) {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-studio-'))
  }
  return workDir
}

const pub = (h: Held): StudioSource => ({ id: h.id, name: h.name, kind: h.kind, chars: h.chars, note: h.note })

export function listSources(): StudioSource[] {
  return held.map(pub)
}

/** 자료 넣기. asForm 이면 문서 끝에 붙일 서식(.hwp/.hwpx)으로 둔다 */
export async function addSources(paths: string[], asForm: boolean): Promise<{ added: StudioSource[]; errors: string[] }> {
  const added: StudioSource[] = []
  const errors: string[] = []
  for (const p of paths) {
    const name = path.basename(p)
    try {
      const st = fs.statSync(p)
      if (st.size > MAX_SOURCE) throw new Error('40MB 가 넘는 파일은 넣을 수 없습니다.')
      const ext = path.extname(name).toLowerCase()
      const id = `s${++seq}`
      const copy = path.join(dir(), `${id}${ext}`)
      fs.copyFileSync(p, copy)
      let kind: StudioSourceKind = 'text'
      let text = ''
      let note = ''
      if (asForm) {
        if (ext !== '.hwp' && ext !== '.hwpx') throw new Error('서식은 한글 파일(.hwp · .hwpx)만 붙일 수 있습니다.')
        kind = 'form'
        const r = await extractFile(copy)
        text = r.error ? '' : r.text
      } else if (IMAGE_EXT[ext]) {
        kind = 'image'
        note = '그림 — 문서에 넣거나(그림:) 사진 보내기를 켜면 AI 가 봅니다'
      } else {
        const r = await extractFile(copy)
        if (r.error || r.text.trim().length < 10) {
          if (ext === '.pdf') {
            kind = 'scan'
            note = '글자가 없는 PDF(스캔) — 사진 보내기를 켜면 쪽 그림을 AI 가 봅니다'
          } else throw new Error(r.error || '글자를 읽지 못했습니다.')
        } else text = r.text
      }
      const h: Held = { id, name, kind, chars: text.length, note, path: copy, text }
      held.push(h)
      added.push(pub(h))
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return { added, errors }
}

/** 업무 · 공문에서 넘어올 때 원본 공문과 첨부를 근거 자료로 넣는다. 앞서 이렇게 넣은 다른 업무의 공문은 뺀다 */
export function addDocSources(list: { id: number | string; name: string; text: string; file: string }[]): void {
  const ids = new Set(list.map((d) => `doc${d.id}`))
  for (const h of held.filter((x) => x.id.startsWith('doc') && !ids.has(x.id))) removeSource(h.id)
  for (const d of list) {
    const id = `doc${d.id}`
    if (held.some((h) => h.id === id)) continue
    if (d.text.trim()) held.push({ id, name: d.name, kind: 'text', chars: d.text.length, note: '', path: '', text: d.text })
    else if (d.file) {
      // 글자가 없는 첨부 PDF — 사본으로 넣어 두고, 사진 보내기를 켜면 쪽 그림으로 본다
      const copy = path.join(dir(), `${id}.pdf`)
      fs.writeFileSync(copy, fs.readFileSync(d.file))
      held.push({ id, name: d.name, kind: 'scan', chars: 0, note: '글자가 없는 PDF(스캔) — 사진 보내기를 켜면 쪽 그림을 AI 가 봅니다', path: copy, text: '' })
    }
  }
}
/** 업무와 이어지지 않은 문서를 만들 때 — 업무에서 넣어 둔 공문을 뺀다 */
export function dropDocSources(): void {
  for (const h of held.filter((x) => x.id.startsWith('doc'))) removeSource(h.id)
}

export function removeSource(id: string): void {
  const i = held.findIndex((h) => h.id === id)
  if (i < 0) return
  try {
    if (held[i].path) fs.rmSync(held[i].path, { force: true })
  } catch {
    // 임시 파일
  }
  held.splice(i, 1)
}

/** 스캔 PDF 를 화면이 쪽 그림으로 바꿀 수 있게 바이트를 준다 */
export function sourceBytes(id: string): Uint8Array | null {
  const h = held.find((x) => x.id === id)
  if (!h || h.kind !== 'scan') return null
  return new Uint8Array(fs.readFileSync(h.path))
}

/* ---------- 가리기 ---------- */

interface Pair {
  real: string
  alias: string
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 근거 글에서 사람 이름 · 휴대전화 · 주민번호를 찾아 가명을 붙인다 */
export function studioAliases(text: string): Pair[] {
  const pairs: Pair[] = []
  const add = (real: string, role: string): void => {
    const r = real.trim()
    if (r.length < 2 || pairs.some((p) => p.real === r)) return
    const n = pairs.filter((p) => p.alias.startsWith(role)).length + 1
    pairs.push({ real: r, alias: `${role}${n}` })
  }
  for (const m of text.match(/\d{6}\s*[-–—]\s*\d{7}/g) ?? []) add(m, '번호')
  for (const m of text.match(/01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/g) ?? []) add(m, '연락처')
  for (const n of findIdNumbers(text)) add(n, '번호')
  for (const n of findNameCandidates(text)) add(n, '사람')
  return pairs
}

/** 선생님이 직접 적은 이름도 가린다(찾지 못한 이름) */
export function withNames(pairs: Pair[], names: string[]): Pair[] {
  const out = [...pairs]
  for (const raw of names) {
    const r = String(raw ?? '').trim()
    if (r.length < 2 || out.some((p) => p.real === r)) continue
    const n = out.filter((p) => p.alias.startsWith('사람')).length + 1
    out.push({ real: r, alias: `사람${n}` })
  }
  return out
}

export function maskWith(text: string, pairs: Pair[]): string {
  let out = text
  for (const p of [...pairs].sort((a, b) => b.real.length - a.real.length)) {
    const re = /^\d/.test(p.real) ? `(?<!\\d)${escRe(p.real)}(?!\\d)` : `(?<![가-힣])${escRe(p.real)}`
    out = out.replace(new RegExp(re, 'g'), p.alias)
  }
  return out
}

export function unmaskWith(text: string, pairs: Pair[]): string {
  let out = text
  for (const p of [...pairs].sort((a, b) => b.alias.length - a.alias.length)) {
    out = out.replace(new RegExp(`${escRe(p.alias)}(?!\\d)`, 'g'), p.real)
  }
  return out
}

/* ---------- AI 답 읽기 ---------- */

/** ```로 감싼 답에서 안쪽만 */
function unfence(s: string): string {
  const m = /```[a-z]*\n([\s\S]*?)```/.exec(s)
  return (m ? m[1] : s).trim()
}

/** "## 이름" 으로 나뉜 답에서 한 토막 */
export function section(answer: string, head: string): string {
  const re = new RegExp(`^##\\s*${escRe(head)}\\s*$`, 'm')
  const m = re.exec(answer)
  if (!m) return ''
  const rest = answer.slice(m.index + m[0].length)
  const next = /^##\s/m.exec(rest)
  return (next ? rest.slice(0, next.index) : rest).trim()
}

/**
 * "원래: 줄 / 고침: 줄" 쌍을 설계도에 적용한다. 고침이 비면 그 줄을 지운다.
 * 원래 줄은 앞뒤 빈칸을 무시하고 한 줄 통째로 맞춘다. 못 맞춘 쌍은 돌려준다.
 */
export function applyLineEdits(spec: string, edits: string): { text: string; applied: number; missed: string[] } {
  const lines = spec.split('\n')
  const missed: string[] = []
  let applied = 0
  const pairs: { from: string; to: string[] }[] = []
  let cur: { from: string; to: string[] } | null = null
  let inTo = false
  for (const raw of edits.split('\n')) {
    const l = raw.replace(/^\s*[-*]\s*/, '')
    const from = /^원래\s*[:：]\s?(.*)$/.exec(l)
    const to = /^고침\s*[:：]\s?(.*)$/.exec(l)
    if (from) {
      cur = { from: from[1].trim(), to: [] }
      pairs.push(cur)
      inTo = false
    } else if (to && cur) {
      if (to[1].trim()) cur.to.push(to[1])
      inTo = true
    } else if (inTo && cur && raw.trim() && !/^#/.test(raw)) {
      // 고침이 여러 줄이면 이어 붙인다(줄 늘리기)
      cur.to.push(raw.replace(/^\s{0,2}/, ''))
    } else if (!raw.trim()) inTo = false
  }
  for (const p of pairs) {
    if (!p.from) continue
    const i = lines.findIndex((l) => l.trim() === p.from)
    if (i < 0) {
      missed.push(p.from)
      continue
    }
    lines.splice(i, 1, ...p.to)
    applied++
  }
  return { text: lines.join('\n'), applied, missed }
}

/* ---------- 만들기 ---------- */

type Step = (s: string) => void

/** 근거 자료 하나에서 읽는 글자 수 */
const DIGEST_MAX = 72000

const ROLE = `당신은 한국 학교의 업무 담당 교사를 돕는 공문서 작성 전문가입니다.
학교 내부 계획서 · 안내문 · 보고서를 "기안문 붙임으로 결재 올릴 수 있는 수준"으로 씁니다.
- 근거 자료에 있는 사실(날짜 · 숫자 · 법령 이름 · 연락처 · 절차)만 쓰고, 없는 것은 지어내지 말고 ○○ 로 비워 둡니다.
- 문장은 공문서 개조식(~함, ~임, ~할 것)으로 짧게. 한 문단 두 줄을 넘지 않게.
- 표로 정리할 수 있는 것(역할 분담, 일정, 연락처, 점검표)은 표로.
- 가명(사람1, 연락처1 …)은 그대로 옮겨 씁니다.`

function sourceBlock(digests: { name: string; text: string }[]): string {
  return digests.map((d, i) => `### 자료 ${i + 1}: ${d.name}\n${d.text}`).join('\n\n')
}

/** 차례 답 → 큰 제목 목록 */
export function outlineHeads(outline: string): string[] {
  return outline
    .split('\n')
    .map((l) => (/^#\s+(.+)$/.exec(l.trim())?.[1] ?? '').split(/\s+[—–-]\s+/)[0].replace(/^(\d{1,2}|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ])[.)]?\s+/, '').trim())
    .filter(Boolean)
}

/** 큰 제목을 n 개씩 묶는다 */
export function groupHeads(heads: string[], per = 3): string[][] {
  const out: string[][] = []
  for (let i = 0; i < heads.length; i += per) out.push(heads.slice(i, i + per))
  return out
}

function imageOf(h: Held): StudioImage | null {
  const mime = IMAGE_EXT[path.extname(h.path).toLowerCase()]
  if (!mime || mime === 'image/bmp') return null
  const d = fs.readFileSync(h.path)
  if (d.length > 4 * 1024 * 1024) return null
  return { mime, data: d.toString('base64') }
}

export async function draftDoc(
  settings: LocalSettings,
  override: ModelChoice | null | undefined,
  req: StudioRequest,
  schoolName: string,
  step: Step,
  signal?: AbortSignal
): Promise<StudioDraft> {
  const notes: string[] = []
  try {
    if (!req.ask.trim()) throw new Error('무엇을 만들지 적어 주세요.')
    const texts = held.filter((h) => h.kind === 'text')
    const forms = held.filter((h) => h.kind === 'form')
    const pics = held.filter((h) => h.kind === 'image')
    const pairs = withNames(studioAliases([req.ask, req.hint ?? '', ...texts.map((t) => t.text), ...forms.map((f) => f.text)].join('\n')), req.names ?? [])
    const m = (s: string): string => maskWith(s, pairs)
    if (pairs.length) step(`이름 · 휴대전화 ${pairs.length}개를 가명으로 바꿔 보냅니다.`)

    const images: StudioImage[] = []
    const provider = studioProvider(settings, override)
    if (req.sendImages) {
      if (provider === 'exaone') notes.push('K-EXAONE 은 그림을 읽지 못해 사진 · 스캔은 보내지 않았습니다.')
      else {
        for (const p of pics) {
          const im = imageOf(p)
          if (im) images.push(im)
        }
        images.push(...req.scanImages)
        images.splice(8)
      }
    }

    // 1. 근거 정리
    const digests: { name: string; text: string }[] = []
    for (const t of texts) {
      const body = m(t.text).replace(/\n{3,}/g, '\n\n')
      if (body.length <= 7000) {
        digests.push({ name: t.name, text: body })
        continue
      }
      step(`근거 정리: ${t.name} (${body.length.toLocaleString()}자)`)
      if (body.length > DIGEST_MAX) notes.push(`「${t.name}」 은 길어서 앞 ${DIGEST_MAX.toLocaleString()}자까지만 근거로 썼습니다(전체 ${body.length.toLocaleString()}자). 뒤쪽이 필요하면 그 부분만 따로 떼어 넣어 주세요.`)
      const parts: string[] = []
      for (let i = 0; i < body.length && i < DIGEST_MAX; i += 24000) {
        const ans = await askStudio(
          settings,
          override,
          ROLE,
          `다음은 "${t.name}" 의 일부입니다. 이번 문서("${m(req.ask)}")를 쓰는 데 필요한 사실만 뽑아 주세요.
날짜 · 숫자 · 기관명 · 전화번호 · 법령 조항 · 절차 · 서식 이름은 원문 그대로. 설명 없이 - 목록으로만, 2500자 안으로.

${body.slice(i, i + 24000)}`,
          [],
          signal
        )
        parts.push(ans.trim())
      }
      digests.push({ name: t.name, text: parts.join('\n') })
    }
    const formList = forms.map((f) => `- ${f.name}: ${m(f.text).replace(/\s+/g, ' ').slice(0, 400)}`).join('\n')
    const picList = pics.map((p) => `- ${p.name}`).join('\n')
    const assets = `${formList ? `\n\n## 붙일 수 있는 서식 파일(문서 끝에 그대로 붙음)\n${formList}` : ''}${picList ? `\n\n## 넣을 수 있는 그림 파일\n${picList}` : ''}`
    const school = schoolName ? `학교: ${m(schoolName)}\n` : ''
    const hint = (req.hint ?? '').trim()
    const basis = `${school}## 요청\n${m(req.ask)}${hint ? `\n\n## 문서 종류 안내(참고)\n${m(hint).slice(0, 6000)}` : ''}\n\n## 근거 자료\n${sourceBlock(digests) || '(없음 — 일반적인 학교 업무 지식으로 쓰되 확인할 곳은 ○○)'}${assets}`

    // 2. 차례
    step('차례를 세웁니다.')
    const outline = await askStudio(
      settings,
      override,
      ROLE,
      `${basis}

이 문서의 차례를 세워 주세요. 형식:
제목: 문서 제목
# 큰 제목 — 이 장에 쓸 내용 한 줄
# …
붙임 계획: (붙일 서식 · 그림 · 별도 쪽이 있으면 한 줄씩, 없으면 "없음")

큰 제목은 4~9개. 학교 계획서라면 보통 목적 · 근거 · 방침 · 세부 추진 내용 · 역할 분담 · 행정 사항 순입니다.`,
      images,
      signal
    )
    const heads = outlineHeads(outline)
    if (!heads.length) throw new Error('차례를 세우지 못했습니다. 다른 모델로 해 보세요.')
    const groups = groupHeads(heads, 3)

    // 3. 나눠 쓰기
    const parts: string[] = []
    for (let g = 0; g < groups.length; g++) {
      const first = g === 0
      const last = g === groups.length - 1
      step(`쓰는 중 ${g + 1}/${groups.length}: ${groups[g].join(' · ')}`)
      const ans = await askStudio(
        settings,
        override,
        `${ROLE}\n\n${SPEC_GUIDE}`,
        `${basis}

## 전체 차례
${outline.trim()}

## 이번에 쓸 부분
${groups[g].map((h) => `# ${h}`).join('\n')}

위 부분만 설계도로 써 주세요.${first ? ' 맨 앞에 제목: (과 필요하면 부제:) 줄을 넣으세요.' : ' 제목: 줄은 넣지 마세요.'}${
          last
            ? ' 끝에 서명: 줄과(필요하면) 붙임: 목록을 넣고, 붙임 계획에 따라 쪽나눔 · 붙임표시: · 그림: · 서식: 줄로 붙임 쪽을 만드세요.'
            : ' 서명 · 붙임은 넣지 마세요.'
        }
설계도만 쓰고 다른 말은 하지 마세요.`,
        [],
        signal
      )
      parts.push(unfence(ans))
    }
    let spec = parts.join('\n\n')

    // 4. 검사
    step('근거와 맞춰 봅니다.')
    const check = await askStudio(
      settings,
      override,
      `${ROLE}\n\n${SPEC_GUIDE}`,
      `${basis}

## 설계도
${spec}

이 설계도를 근거 자료와 하나하나 맞춰 보세요. 다음 형식으로만 답하세요.

## 검사
- 근거와 다르거나 근거에 없는 내용, 빠진 중요한 내용, 겹치는 내용 (없으면 "없음")
## 물을 것
- 담당 교사가 채워야 할 것(○○ 로 남긴 자리 등) (없으면 "없음")
## 고칠 줄
원래: (설계도의 한 줄을 그대로)
고침: (바꿀 줄 — 여러 줄도 됨. 지우려면 비움)

(고칠 줄은 꼭 필요한 것만, 최대 20쌍)`,
      [],
      signal
    )
    const edits = section(check, '고칠 줄')
    if (edits) {
      const r = applyLineEdits(spec, edits)
      spec = r.text
      if (r.applied) step(`검사에서 ${r.applied}곳을 고쳤습니다.`)
      if (r.missed.length) notes.push(`검사가 고치라고 한 줄 ${r.missed.length}개는 찾지 못해 그대로 두었습니다.`)
    }
    const parsed = parseSpec(spec)
    notes.push(...parsed.warnings)
    return {
      ok: true,
      spec: unmaskWith(specToText(parsed), pairs),
      findings: unmaskWith(section(check, '검사'), pairs),
      questions: unmaskWith(section(check, '물을 것'), pairs),
      notes
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), spec: '', findings: '', questions: '', notes }
  }
}

/** 짠 쪽 그림을 보고 고칠 줄을 받는다. 한 번 부를 때 한 번만 본다(화면이 최대 2번 부른다) */
export async function visualCheck(
  settings: LocalSettings,
  override: ModelChoice | null | undefined,
  spec: string,
  pages: StudioImage[],
  signal?: AbortSignal
): Promise<StudioVisual> {
  try {
    if (studioProvider(settings, override) === 'exaone') throw new Error('K-EXAONE 은 그림을 읽지 못합니다. 다른 모델을 골라 주세요.')
    if (!pages.length) throw new Error('볼 쪽 그림이 없습니다.')
    const pairs = studioAliases(spec)
    const masked = maskWith(spec, pairs)
    const ans = await askStudio(
      settings,
      override,
      `당신은 학교 공문서의 편집 디자이너입니다. 한글로 짠 문서의 쪽 그림과 그 설계도를 받습니다.\n\n${SPEC_GUIDE}`,
      `## 설계도
${masked}

위 그림들은 이 설계도로 짠 문서의 쪽(${pages.length}쪽까지)입니다. 눈으로 보고 다음을 찾으세요.
- 한 글자만 다음 줄로 넘어간 줄, 칸에 비해 너무 긴 표 글, 너무 좁거나 넓은 열(표 2:5:2 같은 비율로 고침)
- 제목만 쪽 끝에 남고 내용은 다음 쪽으로 넘어간 곳(쪽나눔으로 고침), 거의 빈 쪽
- 표 대신 글로 길게 늘어놓은 곳, 들여쓰기 단계가 어색한 곳
문서 내용(사실)은 바꾸지 마세요. 다음 형식으로만 답하세요.

## 문제
- (없으면 "없음")
## 고칠 줄
원래: (설계도 한 줄 그대로)
고침: (바꿀 줄 — 여러 줄도 됨)`,
      pages,
      signal
    )
    const edits = section(ans, '고칠 줄')
    const r = edits ? applyLineEdits(masked, edits) : { text: masked, applied: 0, missed: [] }
    return { ok: true, spec: unmaskWith(r.text, pairs), problems: unmaskWith(section(ans, '문제'), pairs), applied: r.applied }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), spec, problems: '', applied: 0 }
  }
}

/* ---------- 서식 다듬기(한글 파일 안 XML) ---------- */

const xmlEsc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 구역(section) XML 의 맨 위 문단들 [시작, 끝) */
export function topParas(x: string): [number, number][] {
  const res: [number, number][] = []
  let depth = 0
  let start = 0
  const re = /<hp:p [^>]*?(\/?)>|<\/hp:p>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(x))) {
    if (m[0].startsWith('</')) {
      depth--
      if (depth === 0) res.push([start, m.index + m[0].length])
    } else if (m[1] === '/') {
      if (depth === 0) res.push([m.index, m.index + m[0].length])
    } else {
      if (depth === 0) start = m.index
      depth++
    }
  }
  return res
}

const paraText = (seg: string): string => [...seg.matchAll(/<hp:t>([^<]*)/g)].map((m) => m[1]).join('')
const squash = (s: string): string => s.replace(/\s+/g, '').replace(/&amp;/g, '&')

/**
 * 서식 한 개를 다듬는다: start 글로 시작하는 문단 앞을 잘라 내고(쪽 설정 문단은 글만 비워 남김), 글을 바꾼다.
 * 돌려주는 것은 새 .hwpx 바이트와 알림.
 */
export function trimForm(data: Uint8Array, start: string, replace: [string, string][]): { data: Uint8Array; notes: string[] } {
  const notes: string[] = []
  const files = unzipSync(data)
  const name = 'Contents/section0.xml'
  if (!files[name]) throw new Error('서식의 본문을 찾지 못했습니다.')
  let s0 = strFromU8(files[name])
  if (start.trim()) {
    const ps = topParas(s0)
    const want = squash(start)
    const idx = ps.findIndex(([a, b]) => squash(paraText(s0.slice(a, b))).startsWith(want))
    if (idx < 0) notes.push(`"${start}" 로 시작하는 곳을 찾지 못해 서식을 통째로 붙였습니다.`)
    else if (idx > 0) {
      const first = s0.slice(ps[0][0], ps[0][1]).replace(/<hp:t>[^<]*<\/hp:t>/g, '<hp:t/>')
      const keep = s0.slice(ps[idx][0], ps[ps.length - 1][1]).replace('pageBreak="1"', 'pageBreak="0"')
      s0 = s0.slice(0, ps[0][0]) + first + keep + s0.slice(ps[ps.length - 1][1])
    }
  }
  const bodies = Object.keys(files).filter((n) => /^Contents\/section\d+\.xml$/.test(n))
  for (const [a, b] of replace) {
    if (!a) continue
    let hits = 0
    const from = xmlEsc(a)
    const to = xmlEsc(b)
    for (const n of bodies) {
      const x = n === name ? s0 : strFromU8(files[n])
      const y = x.replace(/<hp:t>([^<]*)<\/hp:t>/g, (all, t: string) => {
        if (!t.includes(from)) return all
        hits += t.split(from).length - 1
        return `<hp:t>${t.split(from).join(to)}</hp:t>`
      })
      if (n === name) s0 = y
      else files[n] = strToU8(y)
    }
    if (!hits) notes.push(`서식에서 "${a}" 를 찾지 못했습니다(글이 여러 토막으로 나뉘어 있을 수 있습니다).`)
  }
  files[name] = strToU8(s0)
  const { mimetype, ...rest } = files
  const out = zipSync({ ...(mimetype ? { mimetype: [mimetype, { level: 0 }] as [Uint8Array, { level: 0 }] } : {}), ...rest })
  return { data: out, notes }
}

/* ---------- 짜기 · 마무리 ---------- */

let last: { hwpx: string; hwp: string; title: string } | null = null
const converted = new Map<string, string>()

export async function buildDoc(specText: string, signal?: AbortSignal): Promise<StudioBuild> {
  try {
    const spec = parseSpec(specText)
    if (!spec.blocks.length) throw new Error('설계도가 비어 있습니다.')
    const notes = [...spec.warnings]
    const want = specAssets(spec)
    const pics = held.filter((h) => h.kind === 'image')
    const images: ImageAsset[] = []
    for (const w of want.images) {
      const h = matchAsset(w, pics)
      if (h) images.push({ name: w, data: new Uint8Array(fs.readFileSync(h.path)) })
    }
    const built = buildHwpx(spec, images)
    notes.push(...built.notes)
    const title = (spec.blocks.find((b) => b.t === 'title') as Extract<DocBlock, { t: 'title' }> | undefined)?.text ?? '문서'
    const stamp = Date.now()
    const main = path.join(dir(), `doc-${stamp}.hwpx`)
    fs.writeFileSync(main, built.data)
    last = { hwpx: main, hwp: '', title }

    if (process.platform !== 'win32') {
      if (built.forms.length) notes.push('서식 붙이기와 미리보기는 윈도우의 한글이 있어야 됩니다.')
      return { ok: true, pages: 0, notes, formats: ['hwpx'] }
    }

    // 서식: 먼저 .hwpx 로(한 번 바꾼 것은 다시 쓰기), 잘라 내고 글 바꾸기
    const formSrc = held.filter((h) => h.kind === 'form')
    const todo: { id: string; input: string; output: string }[] = []
    const plan: { block: (typeof built.forms)[number]; src: Held }[] = []
    for (const f of built.forms) {
      const src = matchAsset(f.name, formSrc)
      if (!src) {
        notes.push(`서식 "${f.name}" 파일이 없어 붙이지 못했습니다. [서식 넣기]로 넣어 주세요.`)
        continue
      }
      plan.push({ block: f, src })
      if (!converted.has(src.id) && !todo.some((t) => t.id === src.id)) {
        todo.push({ id: src.id, input: src.path, output: path.join(dir(), `${src.id}-x.hwpx`) })
      }
    }
    if (todo.length) {
      const run = await runHancom(dir(), { op: 'tohwpx', items: todo }, signal)
      if (run.end !== 'done') {
        notes.push(hancomProblem(run.end))
        return { ok: true, pages: 0, notes, formats: ['hwpx'] }
      }
      for (const t of todo) {
        if (said(run, 'OK', t.id) && fs.existsSync(t.output)) converted.set(t.id, t.output)
        else notes.push(`서식 "${held.find((h) => h.id === t.id)?.name}" 을 한글이 열지 못했습니다.`)
      }
    }
    const forms: { id: string; path: string }[] = []
    plan.forEach((p, i) => {
      const src = converted.get(p.src.id)
      if (!src) return
      try {
        const r = trimForm(new Uint8Array(fs.readFileSync(src)), p.block.start, p.block.replace)
        notes.push(...r.notes.map((n) => `${p.src.name}: ${n}`))
        const out = path.join(dir(), `form-${stamp}-${i}.hwpx`)
        fs.writeFileSync(out, r.data)
        forms.push({ id: `f${i}`, path: out })
      } catch (e) {
        notes.push(`${p.src.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    })

    const outHwpx = path.join(dir(), `final-${stamp}.hwpx`)
    const outHwp = path.join(dir(), `final-${stamp}.hwp`)
    const outPdf = path.join(dir(), `final-${stamp}.pdf`)
    const run = await runHancom(
      dir(),
      {
        op: 'finish',
        main,
        forms,
        outputs: [
          { id: 'hwpx', path: outHwpx, format: 'HWPX' },
          { id: 'hwp', path: outHwp, format: 'HWP' },
          { id: 'pdf', path: outPdf, format: 'PDF' }
        ]
      },
      signal
    )
    if (run.end !== 'done' || !said(run, 'OK', 'main')) {
      const why = hancomProblem(run.end) || run.lines.find((l) => l.startsWith('FAIL')) || '한글이 문서를 마무리하지 못했습니다.'
      notes.push(`${why} — 서식 없이 .hwpx 로만 저장할 수 있습니다.`)
      return { ok: true, pages: 0, notes, formats: ['hwpx'] }
    }
    for (const f of forms) if (!said(run, 'FORM_OK', f.id)) notes.push('서식 하나를 붙이지 못했습니다.')
    const pages = Number(run.lines.find((l) => l.startsWith('PAGES '))?.slice(6) ?? 0)
    last = {
      hwpx: said(run, 'SAVED', 'hwpx') ? outHwpx : main,
      hwp: said(run, 'SAVED', 'hwp') ? outHwp : '',
      title
    }
    const formats: ('hwp' | 'hwpx')[] = last.hwp ? ['hwp', 'hwpx'] : ['hwpx']
    const pdf = said(run, 'SAVED', 'pdf') && fs.existsSync(outPdf) ? new Uint8Array(fs.readFileSync(outPdf)) : undefined
    return { ok: true, pdf, pages, notes, formats }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), pages: 0, notes: [], formats: [] }
  }
}

/* ---------- 양식을 틀로 (학교 문서 만들기 ② 양식 등록, 3.8.6~) ---------- */

/** 넣어 둔 근거 자료의 글 — 양식으로 쓸 때 [넣을 내용] 뒤에 붙인다 */
export function sourceTexts(): { name: string; text: string }[] {
  return held.filter((h) => h.kind === 'text').map((h) => ({ name: h.name, text: h.text }))
}

/**
 * 등록한 양식을 틀로 설계도를 짠다 — 양식 엔진(ai.ts composeFromForm)을 그대로 쓴다.
 * 양식의 제목 · 구성 · 문단 · 표는 그대로 두고 내용이 바뀌어야 할 곳만 바꾸며, 양식에 없는 단락을 지어내지 않는다.
 * 이름 · 학번은 가명(관련인A · 학번A)으로, 휴대전화 · 주민번호는 지워서 보낸다(maskText). 되돌리기는 composeFromForm 이 한다.
 */
export async function draftWithForm(
  settings: LocalSettings,
  override: ModelChoice | null | undefined,
  args: { formName: string; data: Uint8Array; title: string; content: string; hint?: string; names?: string[]; schoolName: string; schoolInfo?: string },
  step: Step
): Promise<StudioFormDraft> {
  const none = { plan: '', findings: '', questions: '', notes: [] as string[], sentToAi: '' }
  try {
    if (!args.title.trim() && !args.content.trim()) throw new Error('문서 제목이나 내용을 적어 주세요.')
    const content = formContent(args.title, args.content, sourceTexts())
    const hint = (args.hint ?? '').trim()
    const all = `${content}\n${hint}`
    const aliases = buildAliases([
      ...(args.names ?? []).map((n) => ({ name: String(n), role: '관련인' })),
      ...findNameCandidates(all).map((n) => ({ name: n, role: '관련인' })),
      ...findIdNumbers(all).map((n) => ({ name: n, role: '학번' }))
    ])
    if (aliases.length) step(`이름 · 학번 ${aliases.length}개를 가명으로 바꿔 보냅니다(휴대전화 · 주민번호는 지웁니다).`)
    step('양식을 읽고, 양식의 제목 · 구성 · 표를 그대로 두고 새 문서를 씁니다. 검사관이 양식과 한 문단씩 맞춰 봅니다.')
    const r = await composeFromForm(settings, {
      formName: args.formName,
      data: args.data,
      content,
      aliases,
      schoolName: args.schoolName,
      guide: hint ? maskText(hint, aliases) : '',
      schoolInfo: args.schoolInfo,
      override: override ?? undefined
    })
    if (!r.ok) return { ...none, ok: false, error: r.error ?? '양식으로 쓰지 못했습니다.', sentToAi: r.sentToAi }
    const frame = readFrame(args.data)
    return { ok: true, plan: planOfItems(r.items), ...reviewText(r.review, r.note), notes: frame.notes, sentToAi: r.sentToAi }
  } catch (e) {
    return { ...none, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * 양식 설계도로 한글 파일을 짠다(hwpgen.ts — 양식의 글꼴 · 문단 모양을 입힌다).
 * 한글이 있으면 넣어 둔 붙임 서식을 끝에 통째로 붙이고 .hwpx · .hwp · 미리보기(PDF)를 만든다.
 * 한글이 없으면 양식과 같은 꼴로만 저장할 수 있다.
 */
export async function buildWithForm(form: { data: Uint8Array; kind: 'hwp' | 'hwpx'; name: string }, plan: string, title: string, signal?: AbortSignal): Promise<StudioBuild> {
  try {
    const items = itemsOfPlan(plan)
    if (!items.length) throw new Error('설계도가 비어 있습니다.')
    const notes = planProblems(plan)
    const built = buildFromFrame(form.data, items)
    notes.push(...built.notes)
    const stamp = Date.now()
    const main = path.join(dir(), `form-doc-${stamp}.${form.kind}`)
    fs.writeFileSync(main, built.data)
    const name = title.trim() || form.name
    const own = (): StudioBuild['formats'] => [form.kind]
    last = form.kind === 'hwp' ? { hwpx: '', hwp: main, title: name } : { hwpx: main, hwp: '', title: name }
    const attach = held.filter((h) => h.kind === 'form')
    if (process.platform !== 'win32') {
      notes.push(`미리보기 · 붙임 서식 · 다른 꼴 저장은 윈도우의 한글이 있어야 됩니다. 양식과 같은 .${form.kind} 로 저장할 수 있습니다.`)
      return { ok: true, pages: 0, notes, formats: own() }
    }
    const outHwpx = path.join(dir(), `final-${stamp}.hwpx`)
    const outHwp = path.join(dir(), `final-${stamp}.hwp`)
    const outPdf = path.join(dir(), `final-${stamp}.pdf`)
    const run = await runHancom(
      dir(),
      {
        op: 'finish',
        main,
        mainFormat: form.kind === 'hwp' ? 'HWP' : 'HWPX',
        forms: attach.map((h, i) => ({ id: `f${i}`, path: h.path })),
        outputs: [
          { id: 'hwpx', path: outHwpx, format: 'HWPX' },
          { id: 'hwp', path: outHwp, format: 'HWP' },
          { id: 'pdf', path: outPdf, format: 'PDF' }
        ]
      },
      signal
    )
    if (run.end !== 'done' || !said(run, 'OK', 'main')) {
      const why = hancomProblem(run.end) || run.lines.find((l) => l.startsWith('FAIL')) || '한글이 문서를 마무리하지 못했습니다.'
      notes.push(`${why} — 미리보기 없이 양식과 같은 .${form.kind} 로만 저장할 수 있습니다.${attach.length ? ' 붙임 서식도 붙지 않았습니다.' : ''}`)
      return { ok: true, pages: 0, notes, formats: own() }
    }
    attach.forEach((h, i) => {
      if (!said(run, 'FORM_OK', `f${i}`)) notes.push(`붙임 서식 "${h.name}" 을 붙이지 못했습니다.`)
    })
    const pages = Number(run.lines.find((l) => l.startsWith('PAGES '))?.slice(6) ?? 0)
    last = {
      hwpx: said(run, 'SAVED', 'hwpx') ? outHwpx : form.kind === 'hwpx' ? main : '',
      hwp: said(run, 'SAVED', 'hwp') ? outHwp : form.kind === 'hwp' ? main : '',
      title: name
    }
    const formats: StudioBuild['formats'] = [...(last.hwp ? (['hwp'] as const) : []), ...(last.hwpx ? (['hwpx'] as const) : [])]
    const pdf = said(run, 'SAVED', 'pdf') && fs.existsSync(outPdf) ? new Uint8Array(fs.readFileSync(outPdf)) : undefined
    return { ok: true, pdf, pages, notes, formats }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), pages: 0, notes: [], formats: [] }
  }
}

/** 마지막으로 짠 문서(저장용) */
export function lastBuilt(format: 'hwp' | 'hwpx'): { file: string; title: string } | null {
  if (!last) return null
  const file = format === 'hwp' ? last.hwp : last.hwpx
  return file && fs.existsSync(file) ? { file, title: last.title } : null
}

/** 앱을 닫을 때 임시 폴더 정리 */
export function cleanupStudio(): void {
  if (!workDir) return
  try {
    fs.rmSync(workDir, { recursive: true, force: true })
  } catch {
    // 한글이 잡고 있으면 남는다 — 다음 정리 때
  }
}
