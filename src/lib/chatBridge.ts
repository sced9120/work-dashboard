import type { ChatAttachment } from '../../shared/chat'

/**
 * 화면 사이에 한 번만 넘기는 부탁.
 *
 * 학교 문서 만들기에서 [💬 도우미와 대화로] 를 누르면 도우미 입력칸에 글을 미리 적어 두고,
 * 도우미에서 [양식 넣으러 가기] 를 누르면 학교 문서 만들기를 양식 보관함 탭으로 연다.
 * 화면을 옮기면 앞 화면이 사라지므로, 넘길 것을 여기 잠깐 맡겨 두었다가 새 화면이 꺼내 간다.
 */

let chatDraft = ''
let chatFiles: ChatAttachment[] = []
let chatSend = false
let committeeTab = ''

/** files 를 함께 올리고, send 면 바로 묻는다 (공문 원본 보기 창에서, 3.9.11~) */
export function queueChat(text: string, files: ChatAttachment[] = [], send = false): void {
  chatDraft = text
  chatFiles = files
  chatSend = send
  // 도우미 화면이 이미 열려 있으면 이 소식을 듣고 바로 가져간다
  window.dispatchEvent(new Event('wd:chat-queued'))
}

export function takeChatFiles(): { files: ChatAttachment[]; send: boolean } {
  const r = { files: chatFiles, send: chatSend }
  chatFiles = []
  chatSend = false
  return r
}

export function takeChat(): string {
  const t = chatDraft
  chatDraft = ''
  return t
}

export function queueCommitteeTab(tab: string): void {
  committeeTab = tab
}

export function takeCommitteeTab(): string {
  const t = committeeTab
  committeeTab = ''
  return t
}

/** 새 화면의 물어보기 바에서 [찾기] — 통합 검색이 열리면 이 낱말로 바로 찾는다 */
let searchDraft = ''

export function queueSearch(text: string): void {
  searchDraft = text
}

export function takeSearch(): string {
  const t = searchDraft
  searchDraft = ''
  return t
}
