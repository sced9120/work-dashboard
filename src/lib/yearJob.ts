import { useSyncExternalStore } from 'react'
import { parseNoticeName } from '../../shared/notice'
import { schoolYearOf } from '../../shared/types'
import { makePlan, mergeNotices, noticesOf, planTasks, readList, splitSeen, type ListRead, type YearFile, type YearNotice, type YearPlan } from '../../shared/yearplan'
import { NOTICE } from '../../shared/gongmun'

/**
 * 전임자 공문으로 한 해 흐름 만들기가 어디까지 갔는지 (3.9.15~).
 * 수백 개를 읽는 동안 다른 화면에 다녀와도 이어지게 화면 밖에 둔다 (learnJob.ts 와 같은 방식).
 */
interface Row extends YearFile {
  state: '대기' | '읽음' | '실패' | '이름만'
  why: string
}

export interface YearJob {
  phase: '고르기' | '읽는 중' | '확인' | '넣는 중'
  folder: string
  list: { name: string; used: ListRead['used']; rows: number; skipped: number } | null
  rows: Row[]
  listed: YearNotice[]
  total: number
  done: number
  now: string
  stopping: boolean
  /** 원문도 보관 */
  keep: boolean
  skipped: { name: string; why: string }[]
  more: boolean
  /** 어느 공문의 붙임인지 모르는 파일 */
  loose: string[]
  /** 이미 넣은 공문 */
  old: YearNotice[]
  found: number
  plan: YearPlan | null
}

const EMPTY: YearJob = { phase: '고르기', folder: '', list: null, rows: [], listed: [], total: 0, done: 0, now: '', stopping: false, keep: true, skipped: [], more: false, loose: [], old: [], found: 0, plan: null }

let state = EMPTY
const listeners = new Set<() => void>()
const set = (patch: Partial<YearJob>): void => {
  state = { ...state, ...patch }
  for (const fn of listeners) fn()
}
export const getYearJob = (): YearJob => state
export const useYearJob = (): YearJob =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    getYearJob,
    getYearJob
  )

export const setYearKeep = (keep: boolean): void => set({ keep })
export const setYearPlan = (plan: YearPlan): void => set({ plan })
export const stopYear = (): void => {
  if (state.phase === '읽는 중') set({ stopping: true })
}
export const clearYear = (): void => set({ ...EMPTY, keep: state.keep })

/** 읽은 것으로 계획을 새로 짠다 */
async function rebuild(): Promise<void> {
  const got = noticesOf(state.rows.filter((r) => r.state !== '대기'))
  const all = mergeNotices(got.notices, state.listed)
  const { fresh, old } = splitSeen(all, await window.api.year.seen())
  set({ loose: got.loose, old, found: all.length, plan: makePlan(fresh), phase: '확인', now: '', stopping: false })
}

/** 대기 중인 파일을 차례로 읽는다. 멈추면 읽은 것까지로 계획을 짠다 */
export async function readWaiting(): Promise<void> {
  const wait = state.rows.filter((r) => r.state === '대기')
  set({ phase: '읽는 중', total: wait.length, done: 0, stopping: false })
  try {
    for (const row of wait) {
      if (state.stopping) break
      set({ now: row.name })
      let next: Partial<Row>
      // 원문을 보관하지 않으면 첨부는 이름만 있으면 된다
      if (!state.keep && parseNoticeName(row.name)?.part === '첨부') next = { state: '이름만' }
      else {
        const doc = await window.api.files.extract(row.path)
        next = doc.error ? { state: '실패', why: doc.error, text: '' } : { state: '읽음', text: doc.text }
      }
      Object.assign(row, next)
      set({ done: state.done + 1 })
    }
  } finally {
    await rebuild()
  }
}

export async function addFolder(): Promise<string> {
  const got = await window.api.year.pickFolder()
  if (!got) return ''
  const have = new Set(state.rows.map((r) => r.path))
  const rows = got.files.filter((f) => !have.has(f.path)).map((f): Row => ({ ...f, text: '', state: '대기', why: '' }))
  if (!rows.length && !got.skipped.length) return have.size ? '이미 읽은 폴더입니다.' : '폴더에 파일이 없습니다.'
  set({ folder: state.folder ? `${state.folder}, ${got.folder}` : got.folder, rows: [...state.rows, ...rows], skipped: [...state.skipped, ...got.skipped], more: got.more })
  await readWaiting()
  return ''
}

export async function addList(): Promise<string> {
  const got = await window.api.year.pickList()
  if (!got) return ''
  if (got.error) return got.error
  const read = readList(got.sheets, got.name)
  if (read.error) return read.error
  set({ list: { name: got.name, used: read.used, rows: read.notices.length, skipped: read.skipped }, listed: mergeNotices(state.listed, read.notices) })
  await rebuild()
  return ''
}

/** 원문 보관을 끄고 읽어 이름만 아는 첨부 — 보관을 켜고 넣으면 그때 읽는다 */
async function readNamed(paths: Set<string>): Promise<void> {
  for (const row of state.rows.filter((r) => r.state === '이름만' && paths.has(r.path))) {
    set({ now: row.name })
    try {
      const doc = await window.api.files.extract(row.path)
      Object.assign(row, doc.error ? { state: '실패', why: doc.error } : { state: '읽음', text: doc.text })
    } catch (e) {
      Object.assign(row, { state: '실패', why: e instanceof Error ? e.message : String(e) })
    }
  }
}

/** 확인한 계획을 업무로 넣는다. 지금 있는 업무 · 자료는 건드리지 않고 새로 더하기만 한다 */
export async function saveYear(year: number): Promise<{ ids: number[]; docs: number; lost: string[]; missed: number }> {
  const planned = planTasks(state.plan!, year)
  set({ phase: '넣는 중', total: planned.length, done: 0, now: '업무를 넣는 중' })
  try {
    // 앞서 넣다가 답을 못 받은 것이 실제로는 들어가 있을 수 있다 — 다시 눌러도 두 번 넣지 않는다
    const have = new Set((await window.api.year.seen()).keys)
    const made = planned.filter((m) => !m.task.import_keys?.length || !m.task.import_keys.every((k) => have.has(k)))
    if (state.keep) await readNamed(new Set(made.flatMap((m) => m.notices.flatMap((n) => n.files.map((f) => f.path)))))
    const rowOf = new Map(state.rows.map((r) => [r.path, r]))
    const docOf = new Map<string, number>()
    if (state.keep) {
      const all = made.flatMap((m) => m.notices.flatMap((n) => n.files.map((f) => ({ n, row: rowOf.get(f.path) })))).filter((x) => x.row?.text)
      const ids = await window.api.docs.addMany(
        all.map(({ n, row }) => ({ filename: row!.name, doc_kind: NOTICE, doc_date: n.ymd, added_at: '', content: row!.text, school_year: n.year || (n.ymd ? schoolYearOf(n.ymd) : 0) }))
      )
      all.forEach((x, i) => docOf.set(x.row!.path, ids[i]))
    }
    const headOf = (n: YearNotice): number => n.files.map((f) => docOf.get(f.path) ?? 0).find(Boolean) ?? 0
    const ids = await window.api.tasks.addMany(made.map((m) => ({ ...m.task, document_id: m.notices.map(headOf).find(Boolean) ?? 0 })))
    // 여기부터는 업무가 들어간 뒤다. 실패해도 [확인] 으로 돌아가지 않고 못 한 것만 알린다
    const lost: string[] = []
    let missed = 0
    const attempt = async (n: number, fn: () => Promise<unknown>): Promise<void> => {
      try {
        await fn()
      } catch (e) {
        missed += n
        lost.push(e instanceof Error ? e.message : String(e))
      }
    }
    for (const [i, m] of made.entries()) {
      const main = m.notices.map(headOf).find(Boolean) ?? 0
      for (const n of state.keep ? m.notices : []) {
        const head = headOf(n)
        if (head)
          await attempt(n.files.length, async () => {
            const bad = await window.api.origin.keep(head, n.files.map((f) => ({ path: f.path, docId: docOf.get(f.path) ?? 0 })))
            missed += bad.length
            lost.push(...bad)
          })
        for (const f of n.files) {
          const id = docOf.get(f.path) ?? 0
          if (id && id !== main) await attempt(1, () => window.api.work.addDoc(ids[i], id, f.name))
        }
      }
      set({ done: i + 1 })
    }
    const docs = docOf.size
    clearYear()
    return { ids, docs, lost: [...new Set(lost)], missed }
  } catch (e) {
    set({ phase: '확인' })
    throw e
  }
}
