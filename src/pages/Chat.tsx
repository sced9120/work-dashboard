import Icon from '../components/Icon'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { ChatAttachment, ChatMeta, ChatMode } from '../../shared/chat'
import { geminiReady } from '../../shared/gemini'
import { SUB_SERVICE, filesGoSub, isSubProvider, keyReady, subFileNote, subOn } from '../../shared/subscription'
import { CHAT_MODES, chatGroup } from '../../shared/chat'
import type { HwpForm } from '../../shared/hwpform'
import { extractTables } from '../../shared/mdtable'
import { exportIntent, firstHeading, prepareAnswerMd } from '../../shared/answerdoc'
import type { ModelChoice } from '../../shared/types'
import type { PageId } from '../App'
import { queueCommitteeTab, takeChat, takeChatFiles } from '../lib/chatBridge'
import { PHOTO_NOTE } from '../../shared/privacy'
import PrivacyBox from '../components/PrivacyBox'
import { openBundle } from '../lib/originals'
import type { ChatDoc, Msg, Rec } from '../lib/chatStore'
import { UNSEEN_SOURCES,
  docsOf,
  sentTexts,
  altInfo,
  editQuestion,
  folderChat,
  showAlt,
  allPresets,
  deletePreset,
  initChats,
  isSaved,
  liveText,
  newChat,
  openChat,
  regenerate,
  removeChat,
  renameChat,
  runPlan,
  planSummary,
  savePreset,
  sendChat,
  setHide,
  setInstruction,
  setMode,
  setTrust,
  setWeb,
  stopChat,
  updateMsg,
  useChats,
  type SendResult
} from '../lib/chatStore'
import { useConfirm } from '../lib/confirm'
import { useToast } from '../lib/toast'
import { todayStr } from '../lib/util'
import FormFillCard from '../components/FormFillCard'
import FlowCard from '../components/FlowCard'
import Markdown from '../components/Markdown'
import { WebSources } from '../components/WebSources'
import { citesToList, stripCites } from '../../shared/websearch'
import ModelPicker from '../components/ModelPicker'
import StepList from '../components/StepList'
import { requestSettingsSection } from '../lib/settingsNav'
import { useStickScroll } from '../lib/stickScroll'
import { loadTopicData } from '../lib/topicStore'
import { UNSORTED } from '../../shared/topics'
import MemoryBox from '../components/MemoryBox'

interface Props {
  jobTitle: string
  onGo: (p: PageId) => void
}

const SUGGESTIONS = [
  '9월 16일부터 11월 30일까지 매주 목요일 방과후 1-7반으로 넣어 줘',
  '올해 이 업무에서 놓치면 안 되는 기한들을 정리해 줘',
  '이 업무가 접수되면 처리 절차를 순서대로 알려 줘',
  '이 업무를 처음 맡는 사람에게 3월에 할 일을 알려 줘',
  '올해 이 업무의 월별 할 일을 표로 정리해 줘. 엑셀로 받을 거야'
]

const FREE_SUGGESTIONS = [
  '올린 탐구 보고서로 교과 세특 초안을 써 줘',
  '이 글을 가정통신문 말투로 다듬어 줘',
  '학부모 상담 전에 확인할 질문 목록을 만들어 줘',
  '수업 시작 5분 동안 할 수 있는 활동을 추천해 줘'
]

const SIDE_KEY = 'wd_chat_side'
const WIDE_KEY = 'wd_chat_wide'
const BY_KEY = 'wd_chat_by'
const NEW_FOLDER = ' new'

/** 도우미가 내민 한글 파일 만들기 카드 */
function DocCard({
  doc,
  forms,
  model,
  onChange,
  onGo
}: {
  doc: ChatDoc
  forms: HwpForm[]
  model: ModelChoice | null
  onChange: (next: ChatDoc) => void
  onGo: (p: PageId) => void
}): JSX.Element {
  const toast = useToast()
  const [draft, setDraft] = useState(doc.req.content)
  const [name, setName] = useState(doc.req.fileName || `문서_${todayStr()}`)
  const [busy, setBusy] = useState(false)
  const fileName = doc.req.fileName || `${doc.formName}_${todayStr()}`

  // 양식을 찾았으면 곧바로 양식을 틀로 새 문서를 쓴다 (저장은 확인한 뒤)
  if (doc.req.form && doc.ref && doc.kind) {
    return (
      <div className="plan">
        <details className="doc-content">
          <summary className="small muted">도우미가 정리한 내용 ({doc.req.content.length.toLocaleString()}자) — 고쳐서 다시 쓰게 할 수 있습니다</summary>
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} style={{ minHeight: 140, marginTop: 6 }} />
          <div className="row" style={{ marginTop: 6 }}>
            <button
              className="btn btn-sm"
              onClick={() => onChange({ ...doc, req: { ...doc.req, content: draft }, round: doc.round + 1 })}
              disabled={!draft.trim()}
            >
              이 내용으로 다시 쓰기
            </button>
          </div>
        </details>
        <FormFillCard key={doc.round} form={doc.ref} formName={doc.formName} kind={doc.kind} content={doc.req.content} fileName={fileName} model={model} compact />
      </div>
    )
  }

  if (doc.req.form) {
    return (
      <div className="plan">
        <div className="note note-warn">
          「{doc.req.form}」 양식을 찾지 못했습니다.{' '}
          {forms.length ? <>넣어 둔 양식: {forms.map((f) => `「${f.name}」`).join(', ')}</> : '넣어 둔 양식이 없습니다.'}
        </div>
        <div className="plan-foot">
          <span className="spacer" />
          <button
            className="btn btn-sm"
            onClick={() => {
              queueCommitteeTab('보관함')
              onGo('위원회')
            }}
          >
            양식 넣으러 가기
          </button>
          <button className="btn btn-sm btn-primary" onClick={() => onChange({ ...doc, req: { ...doc.req, form: '' } })}>
            양식 없이 한글 파일로
          </button>
        </div>
      </div>
    )
  }

  // 양식 없이 한글 기본 모양으로
  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const res = await window.api.hwp.newDoc({ name, text: draft })
      toast(res.message, res.ok ? 'ok' : 'err')
      if (res.ok && res.path) onChange({ ...doc, saved: res.path })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="plan">
      <div className="plan-head">
        <b>한글 파일로 만들까요?</b>
        <span className="badge">양식 없이 · .hwpx</span>
      </div>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} style={{ minHeight: 160 }} />
      <div className="row" style={{ marginTop: 8, alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
          <label>저장할 파일 이름</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={() => void save()} disabled={busy || !draft.trim()}>
          {busy ? '만드는 중…' : '한글 파일로 저장'}
        </button>
      </div>
      {doc.saved && (
        <div className="note note-ok" style={{ marginTop: 8 }}>
          저장했습니다: {doc.saved}
          <div className="row" style={{ marginTop: 6 }}>
            <button className="btn btn-sm btn-primary" onClick={() => void window.api.hwp.open(doc.saved ?? '')}>
              한글로 열기
            </button>
            <button className="btn btn-sm" onClick={() => void window.api.hwp.reveal(doc.saved ?? '')}>
              폴더 열기
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const kindIcon = (a: ChatAttachment): JSX.Element => <Icon name={a.kind === 'image' ? 'image' : 'file'} size={14} className="att-ico" />
const kindNote = (a: ChatAttachment): string =>
  a.kind === 'text' ? `${(a.text ?? '').length.toLocaleString()}자` : a.kind === 'image' ? '사진 그대로' : '스캔본 · 파일 그대로'

/** 왼쪽 대화 목록 */
function ChatList({ currentId, busyIds, onMemory }: { currentId: string; busyIds: Set<string>; onMemory: () => void }): JSX.Element {
  const { metas, memory } = useChats()
  const ask = useConfirm()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState('')
  const [title, setTitle] = useState('')
  // 날짜별 · 묶음별 (3.9.12~)
  const [by, setBy] = useState<'date' | 'folder'>(() => (window.localStorage.getItem(BY_KEY) === 'folder' ? 'folder' : 'date'))
  const [filing, setFiling] = useState('')
  const [naming, setNaming] = useState<string | null>(null)
  const [bundles, setBundles] = useState<string[]>([])
  const pickBy = (v: 'date' | 'folder'): void => {
    setBy(v)
    window.localStorage.setItem(BY_KEY, v)
  }
  const folders = useMemo(() => [...new Set(metas.map((m) => m.folder ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko')), [metas])
  const startFiling = (id: string): void => {
    setFiling(filing === id ? '' : id)
    setNaming(null)
    // 내 업무의 묶음 이름을 그대로 고를 수 있게
    void loadTopicData().then((d) => setBundles([...new Set(Object.values(d.pins))].filter((b) => b !== UNSORTED).sort((a, b) => a.localeCompare(b, 'ko')))).catch(() => undefined)
  }
  const file = async (m: ChatMeta, folder: string): Promise<void> => {
    setFiling('')
    setNaming(null)
    await folderChat(m.id, folder)
    if (folder.trim()) pickBy('folder')
  }
  // 대화 속 말로도 찾는다 — 치는 동안 잠깐 기다렸다가 메인에 묻는다
  const [inside, setInside] = useState<{ q: string; hits: Map<string, string> }>({ q: '', hits: new Map() })
  useEffect(() => {
    const k = q.trim()
    if (!k) return
    let on = true
    const t = window.setTimeout(() => {
      void window.api.chats.search(k).then((r) => on && setInside({ q: k, hits: new Map(r.map((x) => [x.id, x.snippet])) }))
    }, 200)
    return () => {
      on = false
      window.clearTimeout(t)
    }
  }, [q, metas])
  const hits = q.trim() ? inside.hits : null
  const waiting = !!q.trim() && inside.q !== q.trim()
  const list = useMemo(() => {
    const k = q.replace(/\s+/g, '').toLowerCase()
    return k ? metas.filter((m) => m.title.replace(/\s+/g, '').toLowerCase().includes(k) || hits?.has(m.id)) : metas
  }, [metas, q, hits])
  const groups = useMemo(() => {
    const out: { name: string; items: ChatMeta[]; folder?: string }[] = []
    if (by === 'folder') {
      // 최근에 쓴 묶음이 위로, 묶지 않은 대화는 맨 아래로
      for (const m of list) {
        const f = m.folder ?? ''
        const g = out.find((x) => x.folder === f)
        if (g) g.items.push(m)
        else out.push({ name: f || '묶지 않은 대화', folder: f, items: [m] })
      }
      return [...out.filter((g) => g.folder), ...out.filter((g) => !g.folder)]
    }
    for (const m of list) {
      const g = chatGroup(m.updated)
      const last = out[out.length - 1]
      if (last && last.name === g) last.items.push(m)
      else out.push({ name: g, items: [m] })
    }
    return out
  }, [list, by])

  const remove = async (m: ChatMeta): Promise<void> => {
    const ok = await ask({
      title: '이 대화를 지울까요?',
      body: `「${m.title}」 대화를 이 PC 에서 지웁니다. 자동 백업(최근 7개)에 들어 있는 동안에는 [자료 · 인수인계 → 백업] 에서 되살릴 수 있습니다.\n(대화에 올린 파일 자체는 지우지 않습니다. 붙여 넣은 캡처는 함께 지웁니다.)`,
      okText: '지우기',
      danger: true
    })
    if (ok) await removeChat(m.id)
  }
  const commit = async (id: string): Promise<void> => {
    await renameChat(id, title)
    setEditing('')
  }

  return (
    <aside className="chat-side">
      <button className="btn btn-primary btn-sm chat-new" onClick={() => newChat()}>
        ＋ 새 채팅
      </button>
      <input type="search" className="chat-search" placeholder="제목 · 내용으로 찾기" aria-label="대화를 제목과 내용으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      {metas.length > 0 && (
        <div className="chat-by" role="radiogroup" aria-label="대화 목록 보는 법">
          <button role="radio" aria-checked={by === 'date'} className={by === 'date' ? 'on' : ''} onClick={() => pickBy('date')}>
            날짜별
          </button>
          <button role="radio" aria-checked={by === 'folder'} className={by === 'folder' ? 'on' : ''} onClick={() => pickBy('folder')}>
            묶음별
          </button>
        </div>
      )}
      <div className="chat-side-list">
        {by === 'folder' && metas.length > 0 && !folders.length && <p className="hint">대화 옆의 폴더 단추를 누르면 업무 묶음에 넣을 수 있습니다.</p>}
        {!metas.length && <p className="hint">보관한 대화가 없습니다. 첫 질문을 보내면 여기에 남습니다.</p>}
        {metas.length > 0 && !list.length && !waiting && <p className="hint">「{q}」 이(가) 들어간 대화가 없습니다.</p>}
        {groups.map((g) => (
          <div key={g.name}>
            <div className="chat-side-group">
              <span>{g.name}</span>
              {g.folder && (
                <button className="chat-side-add" title={`「${g.folder}」 묶음에서 새 채팅`} aria-label={`${g.folder} 묶음에서 새 채팅`} onClick={() => newChat(undefined, g.folder)}>
                  ＋
                </button>
              )}
            </div>
            {g.items.map((m) =>
              editing === m.id ? (
                <div key={m.id} className="chat-side-item active">
                  <input
                    autoFocus
                    className="chat-rename"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) void commit(m.id)
                      if (e.key === 'Escape') setEditing('')
                    }}
                    onBlur={() => void commit(m.id)}
                    aria-label="대화 이름"
                  />
                </div>
              ) : (
                <Fragment key={m.id}>
                <div className={`chat-side-item ${m.id === currentId ? 'active' : ''}`}>
                  <button className="chat-side-open" onClick={() => void openChat(m.id)} title={m.title}>
                    <span className="chat-side-icon">
                      <Icon name={m.mode === 'free' ? 'chat' : 'book'} size={15} />
                    </span>
                    <span className="chat-side-text">
                      <span className="chat-side-title">{m.title}</span>
                      {hits?.get(m.id) && <span className="chat-side-snip">{hits.get(m.id)}</span>}
                    </span>
                    {busyIds.has(m.id) && <span className="chat-side-busy" title="답을 받는 중" />}
                  </button>
                  <button className="chat-side-act" title={m.folder ? `묶음: ${m.folder}` : '묶음에 넣기'} aria-label={`${m.title} 묶음에 넣기`} aria-expanded={filing === m.id} onClick={() => startFiling(m.id)}>
                    <Icon name="folder" size={15} />
                  </button>
                  <button
                    className="chat-side-act"
                    title="이름 바꾸기"
                    aria-label={`${m.title} 이름 바꾸기`}
                    onClick={() => {
                      setTitle(m.title)
                      setEditing(m.id)
                    }}
                  >
                    <Icon name="edit" size={15} />
                  </button>
                  <button className="chat-side-act" title="지우기" aria-label={`${m.title} 지우기`} onClick={() => void remove(m)}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
                {filing === m.id &&
                  (naming === null ? (
                    <select
                      autoFocus
                      className="chat-side-file"
                      aria-label="넣을 묶음"
                      value={m.folder ?? ''}
                      onChange={(e) => {
                        if (e.target.value === NEW_FOLDER) setNaming('')
                        else void file(m, e.target.value)
                      }}
                    >
                      <option value="">묶지 않음</option>
                      {folders.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                      {bundles.some((b) => !folders.includes(b)) && (
                        <optgroup label="내 업무 묶음">
                          {bundles
                            .filter((b) => !folders.includes(b))
                            .map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                        </optgroup>
                      )}
                      <option value={NEW_FOLDER}>＋ 새 묶음 이름 적기…</option>
                    </select>
                  ) : (
                    <input
                      autoFocus
                      className="chat-side-file"
                      aria-label="새 묶음 이름"
                      placeholder="예: 방과후학교 (Enter)"
                      value={naming}
                      onChange={(e) => setNaming(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && naming.trim()) void file(m, naming)
                        if (e.key === 'Escape') setFiling('')
                      }}
                    />
                  ))}
                </Fragment>
              )
            )}
          </div>
        ))}
      </div>
      <button className="chat-side-memory" onClick={onMemory} title="담당 업무 · 좋아하는 말투처럼 모든 대화에서 늘 알고 있을 것을 적어 둡니다">
        <span>늘 기억할 것</span>
        <span className="muted">{memory.trim() ? `${memory.trim().split('\n').filter((l) => l.trim()).length}줄` : '없음'}</span>
      </button>
    </aside>
  )
}

/** 일반 대화의 지침 — 이 대화 내내 따른다. 저장해 두고 다시 쓸 수 있다 */
function InstructionBox({ rec, locked }: { rec: Rec; locked: boolean }): JSX.Element {
  const toast = useToast()
  const ask = useConfirm()
  useChats()
  const presets = allPresets()
  const [open, setOpen] = useState(!rec.messages.length)
  const [name, setName] = useState('')
  const firstLine = rec.instruction.trim().split('\n')[0] ?? ''
  // 새 대화에서는 펴 두고, 첫 마디를 보내면 접는다 (대화 칸을 넓게)
  const empty = !rec.messages.length
  useEffect(() => setOpen(empty), [rec.id, empty])

  const save = async (): Promise<void> => {
    const n = name.trim() || firstLine.slice(0, 30)
    const p = await savePreset(n, rec.instruction)
    if (p) {
      toast(`지침 「${p.name}」 을(를) 저장했습니다. 다음 대화에서 골라 쓸 수 있습니다.`, 'ok')
      setName('')
    }
  }
  const mine = presets.filter((p) => !p.builtin)

  return (
    <div className={`chat-inst ${open ? 'open' : ''}`}>
      <button className="chat-inst-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="chat-inst-label">지침</span>
        <span className="chat-inst-sum">{firstLine ? firstLine : '없음 — 눌러서 이 대화에서 따를 지침을 적을 수 있습니다'}</span>
        <span className="muted small">{open ? '접기 ▲' : '펴기 ▼'}</span>
      </button>
      {open && (
        <div className="chat-inst-body">
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <select
              value=""
              onChange={(e) => {
                const p = presets.find((x) => x.id === e.target.value)
                if (p) setInstruction(rec.id, p.text)
              }}
              disabled={locked}
              style={{ width: 'auto', minWidth: 200 }}
              aria-label="저장한 지침 불러오기"
            >
              <option value="">저장한 지침 불러오기…</option>
              {mine.length > 0 && (
                <optgroup label="내 지침">
                  {mine.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="보기">
                {presets
                  .filter((p) => p.builtin)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </optgroup>
            </select>
            {mine.length > 0 && (
              <select
                value=""
                onChange={async (e) => {
                  const p = mine.find((x) => x.id === e.target.value)
                  if (!p) return
                  if (await ask({ title: `지침 「${p.name}」 을(를) 지울까요?`, okText: '지우기', danger: true })) await deletePreset(p.id)
                }}
                style={{ width: 'auto' }}
                aria-label="저장한 지침 지우기"
              >
                <option value="">지침 지우기…</option>
                {mine.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <textarea
            className="chat-inst-text"
            value={rec.instruction}
            onChange={(e) => setInstruction(rec.id, e.target.value)}
            rows={4}
            disabled={locked}
            placeholder={'이 대화에서 AI 가 따를 지침. 예)\n- 올린 보고서를 바탕으로 교과 세특 초안을 500자 안팎으로 쓴다\n- 문장은 ~함. ~임. 으로 끝낸다\n- 결과물에 없는 활동은 지어내지 않는다'}
          />
          <div className="row" style={{ gap: 6, marginTop: 6 }}>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="지침 이름 (예: 수학 세특)" style={{ maxWidth: 240 }} />
            <button className="btn btn-sm" onClick={() => void save()} disabled={!rec.instruction.trim()}>
              이 지침 저장
            </button>
            <span className="hint" style={{ margin: 0 }}>
              지침은 대화마다 따로 저장되고, 대화 중에도 고칠 수 있습니다.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Chat({ jobTitle, onGo }: Props): JSX.Element {
  const toast = useToast()
  const chats = useChats()
  const rec = chats.recs[chats.currentId]
  const id = chats.currentId
  const live = chats.live[id]
  /** 늘 기억할 것 칸 — 열려 있으면 더할 말('' 이면 그냥 보기) */
  const [memo, setMemo] = useState<string | null>(null)
  const busy = !!live
  const busyIds = useMemo(() => new Set(Object.keys(chats.live)), [chats.live])

  const [input, setInput] = useState('')
  const [hasKey, setHasKey] = useState(true)
  const [docCount, setDocCount] = useState(0)
  const [model, setModel] = useState<ModelChoice | null>(null)
  const [files, setFiles] = useState<ChatAttachment[]>([])
  const [reading, setReading] = useState(false)
  const [forms, setForms] = useState<HwpForm[]>([])
  const [drag, setDrag] = useState(0)
  const [side, setSide] = useState(() => {
    try {
      return window.localStorage.getItem(SIDE_KEY) !== '0'
    } catch {
      return true
    }
  })
  // 넓게 보기 — 대화 칸을 화면 너비만큼 (Open WebUI 의 Widescreen)
  const [wide, setWide] = useState(() => {
    try {
      return window.localStorage.getItem(WIDE_KEY) === '1'
    } catch {
      return false
    }
  })
  // 보낸 질문이 늘거나 대화를 바꾸면 맨 아래부터, 받는 동안 위로 올려 읽으면 그대로 둔다
  const asked = rec?.messages.filter((m) => m.role === 'user').length ?? 0
  const scroll = useStickScroll(`${id}:${asked}`, [rec?.messages.length, live?.text, live?.steps.length])
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // 구독으로 갈 사진 · PDF 가 있으면 보내기 전에 알린다 (앞에서 올린 것도 이어 묻는 질문에 다시 실린다)
  const isBin = (f: ChatAttachment): boolean => f.kind !== 'text'
  const photos = files.some(isBin) || !!rec?.messages.some((m) => m.attachments?.some(isBin))
  const subNote = filesGoSub(model) && photos

  // 입력칸은 적는 만큼 늘어난다 (화면 높이의 40% 까지)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, Math.round(window.innerHeight * 0.4))}px`
  }, [input])

  useEffect(() => {
    void initChats()
    void (async () => {
      setDocCount(await window.api.docs.count())
      setForms(await window.api.hwp.list())
      const s = await window.api.local.load()
      setHasKey(!!(keyReady(s, 'openai') || geminiReady(s) || keyReady(s, 'claude') || s.exaone_key))
    })()
    // 다른 화면에서 [💬 도우미와 대화로] 를 눌러 왔으면 새 업무 도우미 대화에 첫 마디를 적어 둔다
    const take = async (): Promise<void> => {
      const draft = takeChat()
      const { files: with_, send: now } = takeChatFiles()
      if (!draft && !with_.length) return
      const made = newChat('work')
      if (now) {
        const s = await window.api.local.load()
        // 사진 · 스캔은 가릴 수 없다 — 바로 보내지 않고 입력 칸의 안내를 먼저 보게
        const look = with_.some((f) => f.kind !== 'text')
        if (!look && (keyReady(s, 'openai') || geminiReady(s) || keyReady(s, 'claude') || s.exaone_key)) {
          void sendChat(made, draft, with_, { jobTitle, model: null })
          return
        }
      }
      setInput(draft)
      setTimeout(() => {
        // 대화가 바뀌며 올린 파일이 비워진 뒤에
        setFiles(with_)
        const el = inputRef.current
        if (!el) return
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      }, 0)
    }
    void take()
    const on = (): void => void take()
    window.addEventListener('wd:chat-queued', on)
    return () => window.removeEventListener('wd:chat-queued', on)
    // 열 때 한 번만 — 그 뒤로는 소식을 듣고
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 대화를 바꾸면 올려 둔 파일은 비운다 (그 대화에 보낼 것이 아니므로)
  useEffect(() => setFiles([]), [id])

  const toggleWide = (): void => {
    setWide(!wide)
    try {
      window.localStorage.setItem(WIDE_KEY, wide ? '0' : '1')
    } catch {
      // 이번에만
    }
  }

  const toggleSide = (): void => {
    setSide(!side)
    try {
      window.localStorage.setItem(SIDE_KEY, side ? '0' : '1')
    } catch {
      // 이번에만
    }
  }

  const addPaths = async (paths: string[]): Promise<void> => {
    if (!paths.length) return
    setReading(true)
    try {
      const { attachments, errors } = await window.api.chats.attach(paths)
      for (const e of errors) toast(e, 'err')
      if (attachments.length) {
        setFiles((prev) => [...prev, ...attachments.filter((a) => !prev.some((p) => p.path && p.path === a.path))])
        const scans = attachments.filter((a) => a.kind !== 'text').length
        toast(
          `${attachments.length}개를 올렸습니다.${scans ? ` 사진 · 스캔본 ${scans}개는 AI 가 그림으로 읽습니다.` : ''} 이어서 무엇을 할지 적어 주세요.`,
          'ok'
        )
      }
    } finally {
      setReading(false)
    }
  }

  // 화면 캡처 붙여넣기 (Ctrl+V). 엑셀 · 한글에서 복사한 글은 그림이 함께 와도 글로 붙인다
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    const list = [...e.clipboardData.files]
    if (!list.length || e.clipboardData.getData('text/plain').trim()) return
    e.preventDefault()
    if (busy || reading) {
      toast('답을 다 받은 뒤에 붙여 넣어 주세요.', 'err')
      return
    }
    void (async () => {
      const paths = list.map((f) => window.api.files.pathOf(f)).filter(Boolean)
      if (paths.length) return addPaths(paths)
      for (const f of list) {
        const r = await window.api.chats.paste(f.type, new Uint8Array(await f.arrayBuffer()))
        if (r.attachment) {
          const a = r.attachment
          setFiles((prev) => [...prev, a])
          toast('캡처를 올렸습니다. 이어서 무엇을 할지 적어 주세요.', 'ok')
        } else toast(r.error ?? '붙여 넣지 못했습니다.', 'err')
      }
    })()
  }

  const attach = async (): Promise<void> => addPaths(await window.api.chats.pick())

  const after = (r: SendResult): void => {
    if (r.inserted) toast(planSummary(r.inserted), 'ok')
    else if (!r.ok && r.error) toast(r.error, 'err')
  }

  const send = async (text: string): Promise<void> => {
    if ((!text.trim() && !files.length) || busy || !rec) return
    if (!hasKey) {
      toast('먼저 설정에서 API 키를 넣어 주세요.', 'err')
      return
    }
    const sent = files
    setInput('')
    setFiles([])
    after(await sendChat(id, text, sent, { jobTitle, model }))
  }

  // 보낸 질문 고치기
  const [editAt, setEditAt] = useState<{ id: string; i: number; text: string } | null>(null)
  const sendEdit = async (): Promise<void> => {
    if (!editAt || busy) return
    const was = editAt
    setEditAt(null)
    const r = await editQuestion(was.id, was.i, was.text, { jobTitle, model })
    if (r.copied) toast('고치기 전 대화는 왼쪽 목록에 「… (고치기 전)」으로 남겼습니다.', 'ok')
    // 새 답을 못 받아 앞의 것으로 되돌렸으면 고치던 글을 돌려준다
    if (r.kept) setEditAt(was)
    after(r)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(input)
    }
  }

  const doRunPlan = async (at: number, m: Msg): Promise<void> => {
    const items = (m.plan ?? []).filter((_, pi) => m.picked?.[pi])
    if (!items.length) {
      toast('넣을 것을 하나 이상 골라 주세요.', 'err')
      return
    }
    const n = await runPlan(id, at, items)
    toast(planSummary(n), 'ok')
  }

  const copy = async (text: string): Promise<void> => {
    await window.api.clipboard.write(text)
    toast('답을 복사했습니다.', 'ok')
  }

  // 답 안의 Markdown 표를 엑셀로 — 표마다 시트 하나 (스캔 문서 → 엑셀과 같은 모양)
  const saveXlsx = async (text: string): Promise<void> => {
    const tables = extractTables(text)
    if (!tables.length) return
    const title = rec && isSaved(rec.id) ? rec.title : tables[0].title || (free ? 'AI_대화_표' : '업무도우미_표')
    const r = await window.api.ocr.save(tables, title)
    if (r.message !== '취소했습니다.') toast(r.message, r.ok ? 'ok' : 'err')
  }

  // 답 전체를 한글 문서로 — 제목 · 목록 · 표 · 굵게를 살린다. 저장 창은 언제나 뜬다
  const [hwpSaved, setHwpSaved] = useState<Record<string, string>>({})
  const saveHwp = async (text: string, key: string): Promise<void> => {
    if (!prepareAnswerMd(text).trim()) return
    const saved = rec && isSaved(rec.id) ? rec.title : ''
    const res = await window.api.hwp.answerDoc({ name: saved || firstHeading(text), markdown: text })
    if (res.message === '저장을 취소했습니다.') return
    toast(res.message, res.ok ? 'ok' : 'err')
    // 토스트에는 단추를 달 수 없어, 저장한 답 아래에 [한글로 열기] 줄을 남긴다(한글 카드와 같은 모양)
    if (res.ok && res.path) setHwpSaved((p) => ({ ...p, [key]: res.path ?? '' }))
  }

  // 끌어 놓기 — 창 어디에 놓아도 이 화면이면 올린다
  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    setDrag(0)
    if (busy || !hasKey) return
    const paths = [...e.dataTransfer.files].map((f) => window.api.files.pathOf(f)).filter(Boolean)
    if (!paths.length) {
      toast('파일을 끌어 놓아 주세요. (글 조각 · 웹 그림은 올릴 수 없습니다)', 'err')
      return
    }
    void addPaths(paths)
  }
  const hasFiles = (e: React.DragEvent): boolean => [...e.dataTransfer.types].includes('Files')

  const mode: ChatMode = rec?.mode ?? 'work'
  const free = mode === 'free'
  const msgs = rec?.messages ?? []
  const lastAssistant = msgs.length && msgs[msgs.length - 1].role === 'assistant' ? msgs.length - 1 : -1
  const trust = !!chats.trust[id]

  const welcome = free ? (
    <div className="chat-welcome">
      <div className="chat-welcome-emoji">
        <Icon name="chat" size={32} />
      </div>
      <div className="chat-welcome-title">무엇이든 이야기해 보세요</div>
      <p className="chat-welcome-sub">
        보관한 공문 · 업무는 싣지 않고 그냥 대화합니다. 위 <b>지침</b>에 적은 대로 대화 내내 따릅니다.
        <br />
        학생 결과물(보고서 · 활동지 · 사진 · 스캔 PDF)을 <b>끌어 놓거나 [파일]</b>로 올리고 세특 초안을 부탁해 보세요. 그림을 만들어 주지는 않습니다.
      </p>
      <div className="chat-suggest">
        {FREE_SUGGESTIONS.map((s) => (
          <button key={s} className="chat-suggest-btn" onClick={() => (setInput(s), inputRef.current?.focus())} disabled={busy}>
            {s}
          </button>
        ))}
      </div>
    </div>
  ) : (
    <div className="chat-welcome">
      <div className="chat-welcome-emoji">
        <Icon name="book" size={32} />
      </div>
      <div className="chat-welcome-title">무엇을 도와드릴까요?</div>
      <p className="chat-welcome-sub">
        {docCount > 0 ? (
          <>보관된 공문 원문 {docCount.toLocaleString()}건과 등록된 업무·일지를 근거로 답합니다.</>
        ) : (
          <>
            아직 보관된 공문이 없습니다.{' '}
            <button className="link" onClick={() => onGo('학습')}>
              [문서로 업무 만들기]
            </button>{' '}
            에서 공문을 올리면 그 내용을 근거로 답할 수 있습니다.
          </>
        )}
        <br />
        <b>일정이나 업무를 넣어 달라고 하셔도 됩니다.</b> 넣을 목록을 먼저 보여 드리고, 누르시면 그때 들어갑니다.
        <br />
        <b>"이런 내용으로 회의록 양식에 맞춰 만들어 줘"</b> 처럼 부탁하시면 넣어 둔 한글 양식의 모양으로 새 한글 파일을 만들어 드립니다. [파일] 로 올린 한글
        파일을 양식으로 써도 됩니다.
        <br />
        <b>"전입생 처리하는 방법을 흐름도로 그려 줘"</b> 처럼 부탁하시면 등록한 업무가 아니어도 갈림길까지 그려 드립니다.
        <br />
        교육청 <b>학교업무 도움자료</b>(업무흐름도·서식) 가운데 질문에 맞는 자료 폴더도 함께 찾아 드립니다.
      </p>
      <div className="chat-suggest">
        {[...(forms.length ? [`「${forms[0].name}」 양식에 맞춰 한글 파일로 만들어 줘`] : []), ...SUGGESTIONS].map((s) => (
          <button key={s} className="chat-suggest-btn" onClick={() => void send(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>
    </div>
  )

  const avatar = (
    <div className="chat-avatar" aria-hidden="true">
      <Icon name={free ? 'chat' : 'book'} size={16} />
    </div>
  )
  const who = <div className="chat-who">{free ? 'AI' : '업무 도우미'}</div>

  const bubble = (m: Msg, i: number): JSX.Element => {
    const editing = editAt?.id === id && editAt.i === i
    const alt = altInfo(m)
    return (
    <div key={i} className={`chat-row ${m.role} ${editing ? 'editing' : ''}`}>
      {m.role === 'assistant' && avatar}
      <div className={`chat-bubble ${m.role} ${m.error ? 'err' : ''}`}>
        {m.role === 'assistant' && who}
        {m.role === 'assistant' && m.steps && m.steps.length > 0 && <StepList steps={m.steps} done />}
        {m.role === 'assistant' && m.routed && (
          <div className="muted small" style={{ margin: '-2px 0 6px' }} title="자동 모델이 이 답에 고른 모델입니다">
            {m.routed}
          </div>
        )}
        {m.attachments && m.attachments.length > 0 && (
          <div className="chat-files">
            {m.attachments.map((a, ai) => (
              <span key={`${a.name}${ai}`} className="chat-file-chip" title={a.name}>
                {kindIcon(a)} {a.name}
              </span>
            ))}
          </div>
        )}
        {m.content &&
          (m.role === 'assistant' && !m.error ? (
            <div className="chat-md">
              <Markdown text={m.content} />
            </div>
          ) : (
            !editing && <div className="chat-text">{m.content}</div>
          ))}
        {editing && (
          <div className="chat-edit">
            <textarea
              autoFocus
              aria-label="보낸 질문 고치기"
              value={editAt.text}
              rows={Math.min(10, editAt.text.split('\n').length + 1)}
              onChange={(e) => setEditAt({ ...editAt, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditAt(null)
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void sendEdit()
                }
              }}
            />
            <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
              <button className="btn btn-sm" onClick={() => setEditAt(null)}>
                취소
              </button>
              <button className="btn btn-sm btn-primary" onClick={() => void sendEdit()} disabled={busy || (!editAt.text.trim() && !m.attachments?.length)}>
                고쳐서 묻기
              </button>
            </div>
          </div>
        )}
        {m.role === 'user' && !editing && !busy && hasKey && (
          <button className="chat-edit-btn" onClick={() => setEditAt({ id, i, text: m.content })} title="이 질문을 고쳐 다시 묻습니다">
            고치기
          </button>
        )}
        {m.role === 'user' && !editing && /기억\s*해/.test(m.content) && (
          <button className="chat-edit-btn chat-memo-btn" onClick={() => setMemo(m.content.trim().slice(0, 500))} title="다음 대화에서도 알고 있도록 [늘 기억할 것] 에 옮겨 적습니다">
            늘 기억할 것에 적기
          </button>
        )}
        {!!m.dropped && (
          <div className="chat-dropped">대화가 길어 앞의 {m.dropped}마디는 빼고 답했습니다. 앞에서 한 이야기가 필요하면 다시 적어 주시거나 새 대화로 시작해 주세요.</div>
        )}
        {m.stopped && <div className="chat-stopped">멈춘 곳까지 받았습니다</div>}

        {m.plan && (
          <div className="plan">
            <div className="plan-head">
              <b>이렇게 넣을까요?</b>
              <span className="badge badge-accent">{m.plan.length}건</span>
              {m.planDone && <span className={`badge ${m.planDone === '넣음' ? 'badge-accent' : ''}`}>{m.planDone === '넣음' ? `${m.planCount}건 넣었습니다` : '넣지 않았습니다'}</span>}
            </div>
            <div className="plan-list">
              {m.plan.map((p, pi) => (
                <label key={pi} className={`plan-item ${m.planDone || p.bad ? 'locked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={m.picked?.[pi] ?? false}
                    disabled={!!m.planDone || !!p.bad}
                    onChange={() => updateMsg(id, i, { picked: (m.picked ?? []).map((v, vi) => (vi === pi ? !v : v)) })}
                  />
                  <span className="plan-kind">{p.kind}</span>
                  <span className="plan-label">
                    {p.label}
                    {p.bad && <b className="plan-bad"> — {p.bad}</b>}
                  </span>
                </label>
              ))}
            </div>
            {!m.planDone ? (
              <div className="plan-foot">
                <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={trust} onChange={(e) => setTrust(id, e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--accent)' }} />
                  <span className="small muted">이 대화에서는 묻지 않고 바로 넣기</span>
                </label>
                <span className="spacer" />
                <button className="btn btn-sm" onClick={() => updateMsg(id, i, { planDone: '안 함', planCount: 0 })}>
                  안 넣기
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => void doRunPlan(i, m)}>
                  {(m.picked ?? []).filter(Boolean).length}건 넣기
                </button>
              </div>
            ) : (
              m.planDone === '넣음' && (
                <div className="plan-foot">
                  <span className="spacer" />
                  <button className="btn btn-sm" onClick={() => onGo('달력')}>
                    달력에서 보기
                  </button>
                  <button className="btn btn-sm" onClick={() => onGo('로드맵')}>
                    업무에서 보기
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {m.flow && <FlowCard flow={m.flow} onGo={onGo} onChange={(flow) => updateMsg(id, i, { flow })} />}

        {docsOf(m).map((d, k, all) => (
          <DocCard
            key={k}
            doc={d}
            forms={forms}
            model={model}
            onGo={onGo}
            onChange={(next) => updateMsg(id, i, m.docs ? { docs: all.map((x, j) => (j === k ? next : x)) } : { doc: next })}
          />
        ))}

        {m.links && m.links.length > 0 && (
          <div className="chat-sources">
            <span className="chat-sources-label">도움자료</span>
            {m.links.map((l) => (
              <button key={l.url} className="chat-source-chip chat-link-chip" title="교육청 학교업무 도움자료의 자료 폴더를 브라우저로 엽니다" onClick={() => void window.api.shell.open(l.url)}>
                {l.title} ↗
              </button>
            ))}
          </div>
        )}

        {m.role === 'assistant' && m.web && <WebSources web={m.web} />}

        {m.sources && m.sources.length > 0 && (
          <div className="chat-sources">
            <span className="chat-sources-label">근거</span>
            {m.sources.map((s, si) => {
              const o = m.origins?.find((x) => x.label === s)
              return o ? (
                <button key={si} className="chat-source-chip chat-link-chip" title="이 공문의 원본과 첨부를 봅니다" onClick={() => openBundle({ docId: o.id })}>
                  [{si + 1}] 원본 보기 · {s.replace(/^공문: /, '')}
                </button>
              ) : (
                <span key={si} className="chat-source-chip" title={s}>
                  [{si + 1}] {s}
                </span>
              )
            })}
          </div>
        )}

        {m.role === 'assistant' && !m.error && m.content && (
          <div className="chat-acts">
            {alt.n > 1 && (
              <span className="chat-alts" role="group" aria-label="같은 질문으로 받은 답 넘겨 보기">
                <button className="chat-act" onClick={() => showAlt(id, i, alt.at - 2)} disabled={busy || alt.at <= 1} aria-label="앞의 답" title="앞에 받은 답">
                  ‹
                </button>
                {alt.at} / {alt.n}
                <button className="chat-act" onClick={() => showAlt(id, i, alt.at)} disabled={busy || alt.at >= alt.n} aria-label="다음 답" title="다음에 받은 답">
                  ›
                </button>
              </span>
            )}
            <button className="chat-act" onClick={() => void copy(citesToList(m.content, m.web))} title="답을 복사합니다">
              복사
            </button>
            {(() => {
              const n = extractTables(m.content).length
              // 바로 앞 질문이 엑셀 · 한글을 달라는 말이면 그 단추를 돋보이게 — 저장은 언제나 클릭 + 저장 창
              const want = exportIntent(i > 0 && msgs[i - 1]?.role === 'user' ? msgs[i - 1].content : '')
              return (
                <>
                  {n > 0 && (
                    <button className={`chat-act chat-act-xlsx ${want.xlsx ? 'chat-act-hot' : ''}`} onClick={() => void saveXlsx(stripCites(m.content))} title={n > 1 ? `답의 표 ${n}개를 시트 ${n}장짜리 엑셀 파일로 저장합니다` : '답의 표를 엑셀 파일로 저장합니다'}>
                      엑셀로 저장{n > 1 ? ` (표 ${n}개)` : ''}
                    </button>
                  )}
                  <button className={`chat-act chat-act-hwp ${want.hwp ? 'chat-act-hot' : ''}`} onClick={() => void saveHwp(citesToList(m.content, m.web), `${id}:${i}`)} title="이 답을 제목 · 목록 · 표를 살린 한글 파일(.hwpx)로 저장합니다">
                    한글로 저장
                  </button>
                </>
              )
            })()}
            {i === lastAssistant && (
              <button className="chat-act" onClick={() => void regenerate(id, { jobTitle, model }).then(after)} disabled={busy} title="같은 질문으로 답을 다시 받습니다. 지금 답은 넘겨 볼 수 있게 남습니다">
                다시 받기
              </button>
            )}
          </div>
        )}
        {m.role === 'assistant' && hwpSaved[`${id}:${i}`] && (
          <div className="note note-ok" style={{ marginTop: 6 }}>
            한글 파일로 저장했습니다: {hwpSaved[`${id}:${i}`]}
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn btn-sm btn-primary" onClick={() => void window.api.hwp.open(hwpSaved[`${id}:${i}`])}>
                한글로 열기
              </button>
              <button className="btn btn-sm" onClick={() => void window.api.hwp.reveal(hwpSaved[`${id}:${i}`])}>
                폴더 열기
              </button>
            </div>
          </div>
        )}
        {m.error && i === lastAssistant && (
          <div className="chat-acts">
            <button className="chat-act" onClick={() => void regenerate(id, { jobTitle, model }).then(after)} disabled={busy}>
              다시 해 보기
            </button>
          </div>
        )}
      </div>
    </div>
    )
  }

  return (
    <div
      className="chat-page"
      data-drop=""
      onDragEnter={(e) => hasFiles(e) && setDrag((n) => n + 1)}
      onDragLeave={(e) => hasFiles(e) && setDrag((n) => Math.max(0, n - 1))}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDrop={onDrop}
    >
      {!hasKey && (
        <div className="note note-warn" style={{ marginBottom: 10 }}>
          AI 도우미는 API 키가 있어야 씁니다.{' '}
          <button className="link" onClick={() => {
            requestSettingsSection('ai')
            onGo('설정')
          }}>
            설정에서 키 넣기
          </button>
        </div>
      )}

      <div className={`chat-layout ${side ? '' : 'side-closed'}`}>
        {side && <ChatList currentId={id} busyIds={busyIds} onMemory={() => setMemo(memo === null ? '' : null)} />}

        <div className="chat-main">
          <div className="chat-bar">
            <button className="btn btn-sm btn-ghost" onClick={toggleSide} title={side ? '대화 목록 숨기기' : '대화 목록 보기'} aria-label={side ? '대화 목록 숨기기' : '대화 목록 보기'}>
              {side ? '◀' : ''}
            </button>
            {!side && (
              <button className="btn btn-sm" onClick={() => newChat()}>
                ＋ 새 채팅
              </button>
            )}
            <div className="chat-modes" role="radiogroup" aria-label="대화 모드">
              {CHAT_MODES.map((m) => (
                <button
                  key={m.id}
                  role="radio"
                  aria-checked={mode === m.id}
                  className={`chat-mode ${mode === m.id ? 'active' : ''}`}
                  onClick={() => rec && void setMode(rec.id, m.id)}
                  disabled={busy}
                  title={m.desc}
                >
                  <Icon name={m.id === 'free' ? 'chat' : 'book'} size={15} /> {m.label}
                </button>
              ))}
            </div>
            {hasKey && <ModelPicker feature="chat" label="모델" onReady={setModel} onChange={setModel} />}
            <span className="chat-bar-title" title={rec?.title}>
              {rec && isSaved(rec.id) ? rec.title : ''}
            </span>
            <button className={`btn btn-sm btn-ghost chat-wide-btn ${wide ? 'on' : ''}`} onClick={toggleWide} title={wide ? '대화 칸을 가운데로 모아 보기' : '대화 칸을 화면 너비만큼 넓게 보기'}>
              {wide ? '⇥⇤ 가운데로' : '⇤⇥ 넓게'}
            </button>
          </div>

          {memo !== null && <MemoryBox key={memo} add={memo} onClose={() => setMemo(null)} />}
          <div className="chat-thread" ref={scroll.ref}>
            <div className={`chat-col ${wide ? 'wide' : ''}`}>
              {free && rec && <InstructionBox rec={rec} locked={busy} />}
              {msgs.length === 0 && !busy ? (
                welcome
              ) : (
                <div className="chat-list">
                  {msgs.map(bubble)}
                  {busy && (
                    <div className="chat-row assistant">
                      {avatar}
                      <div className="chat-bubble assistant">
                        {who}
                        <StepList steps={live.steps} />
                        {liveText(rec, live.text).trim() ? (
                          <div className="chat-md">
                            <Markdown text={liveText(rec, live.text)} />
                          </div>
                        ) : (
                          <span className="chat-typing">
                            <i />
                            <i />
                            <i />
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className={`chat-composer-wrap ${wide ? 'wide' : ''}`}>
            {scroll.away && (
              <button className="chat-down" onClick={scroll.toBottom}>
                ↓ 맨 아래로
              </button>
            )}
            {photos && (
              <div className="note note-warn small" role="note" style={{ marginBottom: 8 }}>
                {PHOTO_NOTE}
                {subNote && model && isSubProvider(model.provider) && <> 사진 · PDF 는 {SUB_SERVICE[model.provider].name} 구독 로그인으로 보냅니다. {subFileNote(model)}</>}
              </div>
            )}
            {hasKey && (
              <PrivacyBox
                chatId={id}
                disabled={busy}
                on={!chats.bare[id]}
                onToggle={(on) => setHide(id, on)}
                texts={() => sentTexts(rec, chats.memory, input, files)}
                unseen={rec?.mode === 'free' ? undefined : UNSEEN_SOURCES}
              />
            )}
            <div className="chat-composer">
              {files.length > 0 && (
                <div className="chat-attached">
                  {files.map((f, i) => (
                    <span key={`${f.name}${i}`} className="chat-file-chip">
                      {kindIcon(f)} {f.name} <span className="muted">{kindNote(f)}</span>
                      <button className="chat-file-x" title="빼기" onClick={() => setFiles((prev) => prev.filter((_, xi) => xi !== i))}>
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <textarea
                ref={inputRef}
                className="chat-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                placeholder={
                  !hasKey
                    ? '설정에서 API 키를 먼저 넣어 주세요.'
                    : free
                      ? '무엇이든 적어 보세요. 파일을 끌어 놓아도 됩니다. (Enter 전송 · Shift+Enter 줄바꿈)'
                      : '무엇이든 물어보세요. 넣어 달라고 하셔도 됩니다. (Enter 전송 · Shift+Enter 줄바꿈)'
                }
                rows={1}
                disabled={!hasKey}
              />
              <div className="chat-composer-foot">
                <button className="chat-tool" onClick={() => void attach()} disabled={busy || reading || !hasKey} title="문서 · 사진을 올려 함께 보며 이야기합니다. 끌어 놓거나, 화면 캡처를 Ctrl+V 로 붙여 넣어도 됩니다.">
                  {reading ? '읽는 중…' : '파일 올리기'}
                </button>
                <button
                  className={`chat-tool ${chats.web && !chats.bare[id] ? 'on' : ''}`}
                  aria-pressed={chats.web && !chats.bare[id]}
                  onClick={() => setWeb(!chats.web)}
                  disabled={busy || !hasKey || !!chats.bare[id]}
                  title={chats.bare[id] ? '개인정보 가리기를 끈 대화에서는 인터넷 검색을 쓰지 않습니다.' : chats.web ? '켜짐 — AI 가 필요할 때만 인터넷에서 찾아보고 출처를 답니다. 찾을 때마다 AI 회사가 요금을 조금 받습니다. 누르면 끕니다.' : '꺼짐 — 인터넷에서 찾지 않고 답합니다. 누르면 켭니다.'}
                >
                  인터넷 검색 {chats.web && !chats.bare[id] ? '켜짐' : '꺼짐'}
                </button>
                <span className="spacer" />
                {busy ? (
                  <button className="chat-send stop" onClick={() => stopChat(id)} title="답 받기를 멈춥니다" aria-label="멈추기">
                    ■
                  </button>
                ) : (
                  <button className="chat-send" onClick={() => void send(input)} disabled={(!input.trim() && !files.length) || !hasKey} title="보내기 (Enter)" aria-label="보내기">
                    ↑
                  </button>
                )}
              </div>
            </div>
            <p className="hint chat-foot-hint">
              답은 AI가 만든 것이라 틀릴 수 있습니다.{' '}
              {free ? (
                <>적은 글 · 올린 파일의 이름 · 연락처는 가명으로 바꿔 보냅니다. 빠뜨릴 수 있으니 [가려진 것 보기]로 확인해 주세요.</>
              ) : (
                <>
                  <b>넣기 전에 날짜와 건수를, 저장하기 전에 칸마다 들어갈 글을 꼭 확인하세요.</b> 도우미는 더하기만 할 수 있고, 지우거나 고치지는 못합니다.
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {drag > 0 && hasKey && !busy && (
        <div className="drop-cover">
          <div className="drop-cover-box">여기에 놓으면 대화에 올립니다</div>
        </div>
      )}
    </div>
  )
}
