import { GUIDE, stepsToSave, whenOf } from '../../shared/gongmun'
import { schoolYearOf, type DocKind, type DraftFile, type TaskDraft } from '../../shared/types'
import { isYmd } from '../../shared/work'

/** 이 업무가 어느 학년도 일인지 — 손으로 고른 해, 없으면 마감 · 첫 날짜가 든 학년도, 그것도 없으면 화면의 해 */
export function yearOfDraft(d: TaskDraft, year: number): number {
  const day = d.due || (d.steps ?? []).filter((s) => s.on && s.due_date).map((s) => s.due_date).sort()[0]
  return d.school_year || (isYmd(day) ? schoolYearOf(day) : year)
}

/** 올린 원문을 보관함에 넣고 파일 자리 → 문서 id 를 돌려준다. 이미 있는 것은 그 id 가 온다 */
async function storeOriginals(files: { f: DraftFile; kind: DocKind; year: number }[]): Promise<Map<string, number>> {
  const one = [...new Map(files.filter((x) => x.f.text).map((x) => [x.f.path, x])).values()]
  if (!one.length) return new Map()
  const payload = await Promise.all(
    one.map(async ({ f, kind, year }) => ({ filename: f.name, doc_kind: kind, doc_date: await window.api.docs.guessDate(f.text), added_at: '', content: f.text, school_year: year }))
  )
  // 한 번에 넘긴다. 건마다 넘기면 그때마다 DB 전체가 다시 쓰인다.
  const ids = await window.api.docs.addMany(payload)
  return new Map(one.map((x, i) => [x.f.path, ids[i]]))
}

/**
 * 확인한 것을 업무로 등록한다. 원문을 보관하고(keep), 공문 · 기안문이면 올린 파일을 그 업무의 자료로 붙인다.
 * also 는 업무로 고르지 않았지만 원문은 함께 보관할 것.
 */
export async function saveDrafts(list: TaskDraft[], opt: { year: number; keep: boolean; also?: TaskDraft[] }): Promise<{ ids: number[]; docs: number; lost: string[] }> {
  const stored = opt.keep
    ? await storeOriginals([...list, ...(opt.also ?? [])].flatMap((d) => (d.originals ?? []).map((f) => ({ f, kind: d.kind ?? GUIDE, year: d.kind && d.kind !== GUIDE ? yearOfDraft(d, opt.year) : opt.year }))))
    : new Map<string, number>()
  // 올린 파일 자체도 — 나중에 원래 모양으로 열어 본다 (3.9.11~). 글을 못 읽은 첨부도 함께
  const lost: string[] = []
  if (opt.keep)
    for (const d of [...list, ...(opt.also ?? [])]) {
      const all = d.originals ?? []
      const head = all.map((f) => stored.get(f.path) ?? 0).find(Boolean)
      if (head) lost.push(...(await window.api.origin.keep(head, all.map((f) => ({ path: f.path, docId: stored.get(f.path) ?? 0 })))))
    }
  const headDoc = (d: TaskDraft): number => d.document_id ?? stored.get(d.originals?.[0]?.path ?? '') ?? 0
  const ids = await window.api.tasks.addMany(
    list.map((d) => ({
      title: d.title,
      task_date_display: d.steps ? whenOf(d.due, d.steps) : d.task_date_display,
      task_date_raw: d.steps ? (d.due_source ?? '') : d.task_date_raw,
      task_type: d.kind ?? GUIDE,
      workflow: d.workflow,
      draft_full: d.draft_full,
      key_points: d.key_points,
      filename: d.filename,
      is_completed: 0,
      document_id: headDoc(d),
      school_year: d.steps ? yearOfDraft(d, opt.year) : d.school_year || opt.year,
      ...(d.steps ? { steps: stepsToSave(d.steps), workflow: stepsToSave(d.steps).length ? d.workflow : '' } : {}),
      ...(d.bundle ? { bundle: d.bundle } : {})
    }))
  )
  for (const [i, d] of list.entries()) {
    if (!d.steps) continue
    const head = headDoc(d)
    const docs = [...(d.docs ?? []), ...(d.originals ?? []).map((f) => ({ id: stored.get(f.path) ?? 0, name: f.name }))]
    for (const x of docs) if (x.id && x.id !== head) await window.api.work.addDoc(ids[i], x.id, x.name)
    for (const f of d.originals ?? []) await window.api.work.addPicked(ids[i], f.path)
  }
  return { ids, docs: stored.size, lost: [...new Set(lost)] }
}
