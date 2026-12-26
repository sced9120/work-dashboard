import type { PageId } from '../App'
import { formFor, type BundlePart } from '../../shared/bundle'
import { queueChat } from './chatBridge'
import { requestStepDoc } from './stepDoc'

/**
 * 공문 원본 · 첨부 보기 창을 여는 곳 (3.9.11~). 창은 App 이 하나만 띄워 두고(BundleViewer), 어느 화면에서나 이 부탁으로 연다.
 */
export interface OpenBundle {
  docId: number
  /** 어느 업무에서 열었는지 — 만든 문서를 그 업무의 자료로 붙인다 */
  task?: { id: number; title: string; stepId?: number; stepTitle?: string }
}

const EVENT = 'wd:open-bundle'
export const openBundle = (d: OpenBundle): void => void window.dispatchEvent(new CustomEvent(EVENT, { detail: d }))
export function onOpenBundle(cb: (d: OpenBundle) => void): () => void {
  const on = (e: Event): void => cb((e as CustomEvent<OpenBundle>).detail)
  window.addEventListener(EVENT, on)
  return () => window.removeEventListener(EVENT, on)
}

let go: (p: PageId) => void = () => undefined
export const setGo = (f: (p: PageId) => void): void => void (go = f)

/** 공문과 고른 첨부를 올린 새 도우미 대화로. 글을 읽지 못해 빠진 첨부 이름을 돌려준다 */
export async function askBundle(docId: number, names: string[], question: string): Promise<string[]> {
  const { attachments, skipped } = await window.api.origin.chatFiles(docId, names)
  queueChat(question, attachments, !!question.trim())
  go('도우미')
  return skipped
}

/** 공문 · 첨부를 근거로 문서 만들기를 연다. 닮은 첨부 서식이 있으면 그 서식에 채운다 */
export async function makeAttachment(a: {
  title: string
  docId: number
  docTitle: string
  names: string[]
  parts: BundlePart[]
  /** 이 서식으로 (안 주면 이름이 닮은 것을 찾는다) */
  form?: BundlePart
  /** 이 문서를 붙일 기안문 */
  gianmun?: string
  task?: OpenBundle['task']
}): Promise<{ form: string; problem: string }> {
  const form = a.form ?? formFor(a.title, a.parts)
  const got = form ? await window.api.origin.toForm(form.fileId) : { id: 0, message: '' }
  requestStepDoc({
    taskId: a.task?.id ?? 0,
    taskTitle: a.task?.title ?? a.docTitle,
    stepId: a.task?.stepId ?? 0,
    stepTitle: a.task?.stepTitle ?? '',
    title: a.title,
    content: [`「${a.docTitle}」 공문에 따라 내는 붙임 문서입니다. 근거 자료의 공문과 첨부에 맞춰 써 주세요.`, a.gianmun?.trim() ? `이 문서를 붙일 기안문:\n${a.gianmun.trim()}` : ''].filter(Boolean).join('\n\n'),
    docId: a.docId,
    names: a.names,
    formId: got.id || undefined
  })
  go('위원회')
  return { form: got.id ? form!.title : '', problem: got.message }
}
