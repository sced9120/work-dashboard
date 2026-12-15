/**
 * 학교 문서 만들기 + AI 문서 작업실 합치기 (3.8.6~).
 *
 * 화면은 하나 — ① 문서 제목 ② 양식 등록(골라도 · 안 골라도) ③ 문서 내용(아무렇게나) ④ 설계도 ⑤ 미리보기.
 *  - 양식을 넣으면: 양식을 틀로 쓰는 엔진(ai.ts composeFromForm · hwpgen.ts)이 양식의 제목 · 구성 · 문단 · 표 · 글꼴을
 *    그대로 두고 내용이 바뀌어야 할 곳만 바꿔 쓴다. 설계도는 "[P3] 문단" · "[T0] + | 칸 |" 줄이다.
 *  - 양식이 없으면: 문서 작업실(docstudio.ts)이 차례를 세우고 나눠 써서 설계도(shared/docspec.ts)를 짠다.
 * 여기에는 화면 · 메인이 함께 쓰는, 부르기만 하면 되는 도움 함수를 둔다(빌드 없이 시험한다).
 */
import type { DocForm } from './docforms'
import type { ComposeReview, DocItem, HwpForm } from './hwpform'
import { parseComposed } from './hwpform'

/* ---------- 양식 설계도 (양식 문단 번호 줄) ---------- */

/** 표 칸 글을 한 줄로 — | 는 \| 로, 칸 안 줄바꿈은 <br> 로 (parseComposed 가 되돌린다) */
function cellOut(c: string): string {
  return c.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>').trim()
}

/** 양식으로 쓴 새 문서 → 고칠 수 있는 설계도 글 */
export function planOfItems(items: DocItem[]): string {
  const out: string[] = []
  for (const it of items) {
    if (it.kind === 'p') out.push(`[${it.sample}] ${it.text.replace(/\s*\n\s*/g, ' ')}`.trimEnd())
    else {
      out.push(`[${it.sample}]`)
      for (const r of it.rows) out.push(`| ${r.map(cellOut).join(' | ')} |`)
    }
  }
  return out.join('\n')
}

/** 설계도 글 → 양식 엔진에 넘길 새 문서. 메모: 줄은 빠진다 */
export function itemsOfPlan(plan: string): DocItem[] {
  return parseComposed(plan).items
}

/** 양식 설계도가 맞게 생겼는지 — 양식 번호가 하나도 없으면 짤 수 없다 */
export function planProblems(plan: string): string[] {
  const items = itemsOfPlan(plan)
  if (!items.length) return ['설계도가 비어 있습니다.']
  const out: string[] = []
  if (!items.some((it) => /^[PTB]\d+$/.test(it.sample))) out.push('줄 앞의 양식 번호([P3] · [T0])가 없습니다. 지운 번호를 되살려 주세요.')
  const orphan = items.filter((it) => it.kind === 'p' && !it.sample).length
  if (orphan) out.push(`양식 번호 없이 시작한 줄 ${orphan}개는 앞 문단 모양을 따르지 못해 본문 모양이 됩니다.`)
  return out
}

/* ---------- AI 에게 넘길 글 ---------- */

/** 고른 문서 종류의 쓰는 법 — AI 에게 "참고" 로 넘긴다(양식이 있으면 구성은 양식이 먼저) */
export function docHint(form: DocForm | null, examples: string[] = []): string {
  const lines: string[] = []
  if (form) {
    lines.push(`문서: ${form.name}${form.summary ? ` — ${form.summary}` : ''}`)
    if (form.outline.length) lines.push(`들어가는 항목(참고): ${form.outline.join(' / ')}`)
    if (form.guide) lines.push(`쓰는 법: ${form.guide}`)
  }
  const ex = examples.map((e) => e.trim()).filter(Boolean)
  if (ex.length) {
    lines.push('우리 학교에서 쓰던 글(형식 · 말투만 참고, 내용은 옮기지 말 것):')
    let room = 4000
    for (const e of ex) {
      if (room <= 0) break
      const piece = e.slice(0, room)
      lines.push(`---\n${piece}`)
      room -= piece.length
    }
  }
  return lines.join('\n')
}

/** 양식이 없을 때 작업실에 넘길 요청 — 제목이 먼저, 그 다음 적은 내용 */
export function studioAsk(title: string, content: string): string {
  const t = title.trim()
  const c = content.trim()
  if (!t) return c
  return c ? `문서 제목: ${t}\n\n${c}` : `문서 제목: ${t}`
}

/** 양식으로 만들 때 [넣을 내용] — 제목 · 적은 내용 · 근거 자료(길면 자름) */
export function formContent(title: string, content: string, sources: { name: string; text: string }[] = [], limit = 16000): string {
  const parts: string[] = []
  if (title.trim()) parts.push(`문서 제목: ${title.trim()}`)
  if (content.trim()) parts.push(content.trim())
  let room = limit - parts.join('\n\n').length
  const src: string[] = []
  for (const s of sources) {
    if (room <= 200) break
    const body = s.text.replace(/\n{3,}/g, '\n\n').trim()
    if (!body) continue
    const piece = body.length > Math.min(room, 6000) ? `${body.slice(0, Math.min(room, 6000))}\n…(뒤는 줄임)` : body
    src.push(`### ${s.name}\n${piece}`)
    room -= piece.length + s.name.length + 6
  }
  if (src.length) parts.push(`[근거 자료 — 이 안의 사실만 쓰세요]\n${src.join('\n\n')}`)
  return parts.join('\n\n')
}

/** 문서 종류를 고르면 미리 골라 둘 양식 — 그 문서로 묶어 둔 것 가운데 첫 번째. 없으면 null */
export function linkedFormId(docId: string, forms: HwpForm[]): number | null {
  if (!docId) return null
  return forms.find((f) => f.doc_kind === docId)?.id ?? null
}

/** 양식 쪽 검사관 결과 → 작업실 화면의 "맞춰 본 결과 · 채울 것" 글 */
export function reviewText(review: ComposeReview | undefined, note = ''): { findings: string; questions: string } {
  if (!review) return { findings: note ? `- AI 메모: ${note}` : '', questions: '' }
  const f: string[] = []
  if (review.skipped) f.push(`- ${review.skipped}`)
  for (const x of review.fixed) f.push(`- 고침: ${x}`)
  for (const x of review.remain) f.push(`- 아직 양식과 다름: ${x}`)
  if (note.trim()) f.push(`- AI 메모: ${note.trim()}`)
  const q = review.ask.map((a) => `- ${a.q}${a.hint ? ` (지금: ${a.hint})` : ''}`)
  return { findings: f.join('\n'), questions: q.join('\n') }
}

/** "홍길동, 김철수" 처럼 적은 더 가릴 이름 → 목록 */
export function extraNames(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split(/[,\n、·]/)) {
    const n = raw.trim()
    if (n.length >= 2 && !out.includes(n)) out.push(n)
  }
  return out.slice(0, 50)
}

/** 문서 종류의 칸 이름으로 [문서 내용]에 넣어 줄 틀 (원하는 사람만) */
export function fieldSkeleton(form: DocForm | null): string {
  if (!form) return ''
  return form.fields.map((f) => `${f.label}: `).join('\n')
}
