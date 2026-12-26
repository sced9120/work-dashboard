import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Task, WfEdge, WfNode, Workflow } from '../../shared/types'
import { WF_KINDS } from '../../shared/types'
import { useConfirm } from '../lib/confirm'
import { flowPng } from '../lib/flowImage'
import { routeEdge } from '../lib/flowRoute'
import { useToast } from '../lib/toast'
import { draftWorkflow, NODE_W, nodeHeight, uid } from '../lib/workflow'

interface Props {
  /** 지금 그리고 있는 주제 */
  topic: string
  value: Workflow
  onChange: (next: Workflow) => void
  /** 인수인계로 받아 보기만 할 때는 손대지 못하게 한다 */
  readOnly?: boolean
  /** 등록된 업무로 처음 그림을 짤 때 쓴다 */
  tasks?: Task[]
}

const GRID = 10

/**
 * 상자 글을 상자 안에서 바로 고친다 — 따로 뜬 입력칸 없이 보이던 글 그대로, 상자는 글만큼 늘어난다.
 * Enter 는 줄바꿈, Esc 나 바깥을 누르면 마친다. 글을 React 가 다시 그리면 커서가 튀므로 처음 한 번만 넣는다.
 */
function NodeTextEdit({
  text,
  selectAll,
  onChange,
  onDone
}: {
  text: string
  selectAll: boolean
  onChange: (text: string) => void
  onDone: () => void
}): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.textContent = text
    el.focus()
    const r = document.createRange()
    r.selectNodeContents(el)
    if (!selectAll) r.collapse(false)
    const s = window.getSelection()
    s?.removeAllRanges()
    s?.addRange(r)
    // 처음 열 때만 — 그 뒤 글은 이 칸이 들고 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <span
      ref={ref}
      className="wf-node-text wf-node-live"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label="상자 글"
      spellCheck={false}
      onInput={(e) => onChange((e.currentTarget.innerText || '').replace(/\n$/, ''))}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  )
}

/** 상자의 네 변 */
export type Side = 'top' | 'right' | 'bottom' | 'left'

const SIDES: Side[] = ['top', 'right', 'bottom', 'left']

/** 그 변의 가운데 점이 판 위 어디인지 */
function handlePoint(n: WfNode, side: Side): { x: number; y: number } {
  const h = nodeHeight(n)
  if (side === 'top') return { x: n.x + n.w / 2, y: n.y }
  if (side === 'bottom') return { x: n.x + n.w / 2, y: n.y + h }
  if (side === 'left') return { x: n.x, y: n.y + h / 2 }
  return { x: n.x + n.w, y: n.y + h / 2 }
}

/** 되돌릴 수 있는 걸음 수 */
const HISTORY = 60
const shape = (w: Workflow): string => JSON.stringify([w.nodes, w.edges])

export default function WorkflowEditor({
  topic,
  value,
  onChange: emit,
  readOnly = false,
  tasks = []
}: Props): JSX.Element {
  const ask = useConfirm()
  const toast = useToast()
  const rootRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  /* ---- 되돌리기 (3.9.12~) — 상자 하나를 끄는 동안, 글을 한 번 고치는 동안은 한 걸음으로 친다 ---- */
  const hist = useRef<{ past: Workflow[]; next: Workflow[]; last: string; key: string }>({ past: [], next: [], last: shape(value), key: '' })
  // 밖에서 그림이 바뀌면(다시 그리기 · 다른 흐름도 열기) 옛 걸음은 버린다
  if (hist.current.last !== shape(value)) hist.current = { past: [], next: [], last: shape(value), key: '' }
  const onChange = useCallback(
    (w: Workflow, key = '') => {
      const h = hist.current
      const now = shape(w)
      if (now !== h.last) {
        if (!key || key !== h.key) h.past = [...h.past, value].slice(-HISTORY)
        h.next = []
        h.key = key
        h.last = now
      }
      emit(w)
    },
    [emit, value]
  )
  /** 한 걸음 끝 — 다음에 고치는 것은 새 걸음이다 */
  const endStep = (): void => {
    hist.current.key = ''
  }
  const travel = (back: boolean): void => {
    const h = hist.current
    const from = back ? h.past : h.next
    const w = from[from.length - 1]
    if (!w) return
    hist.current = back
      ? { past: h.past.slice(0, -1), next: [...h.next, value], last: shape(w), key: '' }
      : { past: [...h.past, value], next: h.next.slice(0, -1), last: shape(w), key: '' }
    setSelected(null)
    setEditingText(null)
    setPickedEdge(null)
    setEdgeLabelDraft(null)
    emit(w)
  }
  const travelRef = useRef(travel)
  travelRef.current = travel

  // Ctrl+Z / Ctrl+Y — 이 그림을 마지막으로 눌렀고 글을 고치는 중이 아닐 때만
  useEffect(() => {
    if (readOnly) return
    let mine = false
    const onDown = (e: PointerEvent): void => {
      mine = e.target instanceof Node && !!rootRef.current?.contains(e.target)
    }
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (!mine || !(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing || t?.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '')) return
      const back = e.code === 'KeyZ' && !e.shiftKey
      if (!back && !(e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) return
      e.preventDefault()
      travelRef.current(back)
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [readOnly])

  /** 그림으로 — 한글 · 메신저에 붙여 넣거나 파일로 */
  const picture = async (to: 'copy' | 'save'): Promise<void> => {
    try {
      const png = await flowPng(value)
      if (to === 'copy') {
        const ok = await window.api.clipboard.writeImage(png)
        toast(ok ? '그림으로 복사했습니다. 한글 문서나 메신저에 붙여 넣으세요(Ctrl+V).' : '복사하지 못했습니다. [그림 저장] 을 써 주세요.', ok ? 'ok' : 'err')
      } else {
        const r = await window.api.clipboard.saveImage(topic, png)
        if (r.message !== '취소했습니다.') toast(r.message, r.ok ? 'ok' : 'err')
      }
    } catch (e) {
      toast(`그림으로 만들지 못했습니다. (${e instanceof Error ? e.message : e})`, 'err')
    }
  }
  const [selected, setSelected] = useState<string | null>(null)
  const [editingText, setEditingText] = useState<string | null>(null)

  /** 눌러 고른 화살표. 고르면 가운데에 [−] [✎] 가 뜬다. */
  const [pickedEdge, setPickedEdge] = useState<string | null>(null)
  /** 화살표에 붙일 말을 고치는 중이면 그 값 */
  const [edgeLabel, setEdgeLabelDraft] = useState<string | null>(null)

  /**
   * 연결선을 끌고 있는 중.
   *
   * 고른 상자의 네 변 가운데 점을 잡아 끌면, 커서를 따라 선이 따라오다가
   * 다른 상자에 놓는 순간 화살표가 된다. over 는 지금 커서가 얹힌 상자로,
   * 놓기 전에 어디로 이어지는지 보여 주려고 들고 있다.
   */
  const [link, setLink] = useState<{
    from: string
    x1: number
    y1: number
    x2: number
    y2: number
    over: string | null
  } | null>(null)

  /** 창 전체에서 받는 손가락 움직임이 최신 값을 보게 하는 그릇 */
  const linkRef = useRef(link)
  linkRef.current = link

  /** 끌고 있는 상자와, 상자 안에서 붙잡은 지점 */
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)
  /** 누른 순간 — 이미 골라 둔 상자였는지, 그 뒤 끌었는지 (끌지 않고 다시 누른 것만 글 고치기로) */
  const press = useRef<{ id: string; x: number; y: number; was: boolean; moved: boolean } | null>(null)

  const byId = useMemo(() => {
    const m = new Map<string, WfNode>()
    for (const n of value.nodes) m.set(n.id, n)
    return m
  }, [value.nodes])

  /** 판 크기 — 상자들을 다 담고 여유를 둔다 */
  const size = useMemo(() => {
    let w = 900
    let h = 520
    for (const n of value.nodes) {
      w = Math.max(w, n.x + n.w + 80)
      h = Math.max(h, n.y + nodeHeight(n) + 80)
    }
    return { w, h }
  }, [value.nodes])

  const patch = useCallback(
    (next: Partial<Workflow>, key = '') => onChange({ ...value, ...next }, key),
    [onChange, value]
  )

  const moveNode = useCallback(
    (id: string, x: number, y: number) => {
      patch(
        {
          nodes: value.nodes.map((n) =>
            n.id === id
              ? { ...n, x: Math.max(0, Math.round(x / GRID) * GRID), y: Math.max(0, Math.round(y / GRID) * GRID) }
              : n
          )
        },
        `move:${id}`
      )
    },
    [patch, value.nodes]
  )

  /** 화면 위의 자리를 판 위의 자리로 옮긴다 (스크롤한 만큼 더해 준다) */
  const toCanvas = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const el = wrapRef.current
    if (!el) return { x: 0, y: 0 }
    const r = el.getBoundingClientRect()
    return { x: clientX - r.left + el.scrollLeft, y: clientY - r.top + el.scrollTop }
  }, [])

  /** 그 자리에 있는 상자의 id. 연결선을 놓을 곳을 찾을 때 쓴다. */
  const nodeAt = (clientX: number, clientY: number): string | null => {
    const el = document.elementFromPoint(clientX, clientY)
    const host = el instanceof Element ? el.closest('[data-node]') : null
    return host?.getAttribute('data-node') ?? null
  }

  const connect = useCallback(
    (from: string, to: string) => {
      if (from === to) return
      if (value.edges.some((e) => e.from === from && e.to === to)) return
      patch({ edges: [...value.edges, { id: uid('e'), from, to, label: '' }] })
    },
    [patch, value.edges]
  )

  // 끌기 — 판 전체에서 받아야 빨리 움직여도 놓치지 않는다
  useEffect(() => {
    if (readOnly) return

    const onMove = (e: PointerEvent): void => {
      // 연결선을 끄는 중이면 선 끝을 커서에 붙인다
      const l = linkRef.current
      if (l) {
        const p = toCanvas(e.clientX, e.clientY)
        const over = nodeAt(e.clientX, e.clientY)
        setLink({ ...l, x2: p.x, y2: p.y, over: over && over !== l.from ? over : null })
        return
      }
      if (!drag.current) return
      const p = toCanvas(e.clientX, e.clientY)
      const s = press.current
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 4) s.moved = true
      moveNode(drag.current.id, p.x - drag.current.dx, p.y - drag.current.dy)
    }

    const onUp = (e: PointerEvent): void => {
      const l = linkRef.current
      if (l) {
        const to = nodeAt(e.clientX, e.clientY)
        if (to) connect(l.from, to)
        setLink(null)
      }
      if (drag.current) endStep()
      drag.current = null
    }

    // 끌던 도중 Esc 를 누르면 없던 일로 한다
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && linkRef.current) setLink(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [moveNode, readOnly, toCanvas, connect])

  const startDrag = (e: React.PointerEvent, n: WfNode): void => {
    if (readOnly || editingText === n.id) return
    const p = toCanvas(e.clientX, e.clientY)
    drag.current = { id: n.id, dx: p.x - n.x, dy: p.y - n.y }
    press.current = { id: n.id, x: e.clientX, y: e.clientY, was: selected === n.id, moved: false }
    setSelected(n.id)
  }

  /** 네 변의 가운데 점을 잡고 끌기 시작 */
  const startLink = (e: React.PointerEvent, n: WfNode, side: Side): void => {
    if (readOnly) return
    // 상자 끌기로 넘어가지 않게 막는다
    e.stopPropagation()
    e.preventDefault()
    const p = handlePoint(n, side)
    setLink({ from: n.id, x1: p.x, y1: p.y, x2: p.x, y2: p.y, over: null })
  }

  const addNode = (kind: WfNode['kind']): void => {
    const n: WfNode = {
      id: uid('n'),
      x: 60 + ((value.nodes.length * 30) % 240),
      y: 40 + ((value.nodes.length * 40) % 300),
      w: NODE_W,
      text: kind === 'decision' ? '조건?' : '새 단계',
      kind
    }
    patch({ nodes: [...value.nodes, n] })
    setSelected(n.id)
    setEditingText(n.id)
  }

  const removeNode = (id: string): void => {
    patch({
      nodes: value.nodes.filter((n) => n.id !== id),
      edges: value.edges.filter((e) => e.from !== id && e.to !== id)
    })
    setSelected(null)
  }

  const setText = (id: string, text: string): void => {
    patch({ nodes: value.nodes.map((n) => (n.id === id ? { ...n, text } : n)) }, `text:${id}`)
  }

  const setKind = (id: string, kind: WfNode['kind']): void => {
    patch({ nodes: value.nodes.map((n) => (n.id === id ? { ...n, kind } : n)) })
  }

  const resize = (id: string, delta: number): void => {
    patch({
      nodes: value.nodes.map((n) =>
        n.id === id ? { ...n, w: Math.min(360, Math.max(120, n.w + delta)) } : n
      )
    })
  }

  const clickNode = (n: WfNode): void => {
    if (readOnly) return
    // 이미 고른 상자를 한 번 더 누르면 그 자리에서 글을 고친다 (두 번 눌러도 된다)
    const s = press.current
    if (s && s.id === n.id && s.was && !s.moved) setEditingText(n.id)
    setSelected(n.id)
  }

  const removeEdge = (id: string): void => {
    patch({ edges: value.edges.filter((e) => e.id !== id) })
  }

  const setEdgeLabel = (id: string, label: string): void => {
    patch({ edges: value.edges.map((e) => (e.id === id ? { ...e, label } : e)) })
  }

  const sel = selected ? byId.get(selected) : null

  const pictures = value.nodes.length > 0 && (
    <>
      <button className="btn btn-sm" onClick={() => void picture('copy')} title="흐름도를 그림으로 복사합니다. 한글 문서 · 메신저에 붙여 넣을 수 있습니다">
        그림 복사
      </button>
      <button className="btn btn-sm" onClick={() => void picture('save')} title="흐름도를 그림 파일(PNG)로 저장합니다">
        그림 저장
      </button>
    </>
  )

  return (
    <div className={`wf ${readOnly ? 'ro' : ''}`} ref={rootRef}>
      {readOnly && pictures && <div className="wf-bar wf-bar-ro">{pictures}</div>}
      {!readOnly && (
        <div className="wf-bar">
          {WF_KINDS.map((k) => (
            <button key={k.id} className="btn btn-sm" onClick={() => addNode(k.id)}>
              ＋ {k.label}
            </button>
          ))}
          <button className="btn btn-sm" onClick={() => travel(true)} disabled={!hist.current.past.length} title="방금 고친 것을 되돌립니다 (Ctrl+Z)">
            ↶ 되돌리기
          </button>
          <button className="btn btn-sm" onClick={() => travel(false)} disabled={!hist.current.next.length} title="되돌린 것을 다시 합니다 (Ctrl+Y)">
            ↷ 다시 하기
          </button>
          <span className="spacer" />
          {pictures}
          {tasks.length > 0 && (
            <button
              className="btn btn-sm"
              title="등록된 업무와 절차를 차례로 세워 첫 그림을 만듭니다"
              onClick={() =>
                void (async () => {
                  if (value.nodes.length) {
                    const ok = await ask({
                      title: '지금 그림을 지우고 새로 그릴까요?',
                      body: '등록된 업무를 시기 순으로 세우고, 업무에 적힌 절차를 단계로 그립니다.',
                      okText: '새로 그리기',
                      danger: true
                    })
                    if (!ok) return
                  }
                  onChange(draftWorkflow(tasks))
                  setSelected(null)
                })()
              }
            >
              업무로 자동 배치
            </button>
          )}
        </div>
      )}

      {/*
        안내 띠는 판 위에 떠 있다. 흐름대로 자리를 차지하면 띠가 나타나는 순간
        판이 아래로 밀려, 끌던 손 밑에서 상자가 움직여 엉뚱한 곳에 놓인다.
      */}
      <div className="wf-stage">
        {link && (
          <div className="note note-info wf-hint">
            <b>이을 상자에 놓으세요.</b>{' '}
            {link.over ? (
              <>
                <b>{byId.get(link.from)?.text.split('\n')[0]}</b> →{' '}
                <b>{byId.get(link.over)?.text.split('\n')[0]}</b> 로 이어집니다.
              </>
            ) : (
              <>빈 곳에 놓거나 Esc 를 누르면 그만둡니다.</>
            )}
          </div>
        )}

        <div className="wf-canvas-wrap" ref={wrapRef}>
        <div
          className="wf-canvas"
          style={{ width: size.w, height: size.h }}
          onClick={(e) => {
            // 빈 바닥을 눌렀을 때만 — 상자나 선을 누른 것은 그대로 둔다
            if (e.target !== e.currentTarget) return
            setPickedEdge(null)
            setEdgeLabelDraft(null)
            setSelected(null)
          }}
        >
          <svg width={size.w} height={size.h} className="wf-svg">
            <defs>
              <marker
                id="wf-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--border-strong)" />
              </marker>
              <marker
                id="wf-arrow-live"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
              </marker>
            </defs>

            {value.edges.map((e) => {
              const a = byId.get(e.from)
              const b = byId.get(e.to)
              if (!a || !b) return null
              // 사이에 낀 상자를 피해 직각으로 돌아간다
              const { d, mid } = routeEdge(a, b, value.nodes)
              const on = pickedEdge === e.id
              return (
                <g key={e.id} className={`wf-edge ${on ? 'on' : ''}`}>
                  <path d={d} fill="none" className="wf-edge-line" markerEnd="url(#wf-arrow)" />

                  {/* 눈에 보이는 선은 얇아서 누르기 어렵다. 넓은 선을 겹쳐 둔다. */}
                  {!readOnly && (
                    <path
                      d={d}
                      fill="none"
                      className="wf-edge-grab"
                      onClick={() => setPickedEdge(on ? null : e.id)}
                    >
                      <title>누르면 지우거나 글자를 넣을 수 있습니다</title>
                    </path>
                  )}

                  {e.label && !on && (
                    <text x={mid.x} y={mid.y - 8} className="wf-edge-label" textAnchor="middle">
                      {e.label}
                    </text>
                  )}
                </g>
              )
            })}

            {/* 끌고 있는 연결선 — 놓을 상자에 얹히면 파랗게 바뀐다 */}
            {link && (
              <line
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                className={`wf-link-preview ${link.over ? 'on' : ''}`}
                markerEnd="url(#wf-arrow-live)"
              />
            )}
          </svg>

          {value.nodes.map((n) => (
            <div
              key={n.id}
              data-node={n.id}
              className={`wf-node k-${n.kind} ${selected === n.id ? 'sel' : ''} ${
                link?.over === n.id ? 'drop' : ''
              } ${link?.from === n.id ? 'linking' : ''}`}
              style={{ left: n.x, top: n.y, width: n.w, minHeight: nodeHeight(n) }}
              onPointerDown={(e) => startDrag(e, n)}
              onClick={() => clickNode(n)}
              onDoubleClick={() => !readOnly && setEditingText(n.id)}
            >
              {editingText === n.id ? (
                <NodeTextEdit
                  text={n.text}
                  selectAll={n.text === '새 단계' || n.text === '조건?'}
                  onChange={(t) => setText(n.id, t)}
                  onDone={() => {
                    endStep()
                    setEditingText(null)
                  }}
                />
              ) : (
                <span className="wf-node-text">{n.text}</span>
              )}

              {/* 고른 상자의 네 변 가운데 점. 끌어다 다른 상자에 놓으면 이어진다. */}
              {!readOnly &&
                selected === n.id &&
                editingText !== n.id &&
                SIDES.map((side) => (
                  <span
                    key={side}
                    className={`wf-handle h-${side}`}
                    onPointerDown={(e) => startLink(e, n, side)}
                    title="끌어다 다른 상자에 놓으면 화살표가 이어집니다"
                  />
                ))}
            </div>
          ))}

          {/* 고른 화살표의 단추 — 길 한가운데에 뜬다 */}
          {!readOnly &&
            pickedEdge &&
            (() => {
              const e = value.edges.find((x) => x.id === pickedEdge)
              const a = e && byId.get(e.from)
              const b = e && byId.get(e.to)
              if (!e || !a || !b) return null
              const { mid } = routeEdge(a, b, value.nodes)
              return (
                <div className="wf-edge-tools" style={{ left: mid.x, top: mid.y }}>
                  {edgeLabel === null ? (
                    <>
                      <button
                        className="wf-edge-btn del"
                        title="이 화살표를 지웁니다"
                        onClick={() => {
                          removeEdge(e.id)
                          setPickedEdge(null)
                        }}
                      >
                        −
                      </button>
                      <button
                        className="wf-edge-btn"
                        title="화살표에 붙일 말 (예 / 아니오 같은 것)"
                        onClick={() => setEdgeLabelDraft(e.label)}
                      >
                        ✎
                      </button>
                    </>
                  ) : (
                    <input
                      type="text"
                      className="wf-edge-input"
                      value={edgeLabel}
                      autoFocus
                      placeholder="예 / 아니오"
                      onChange={(ev) => setEdgeLabelDraft(ev.target.value)}
                      onBlur={() => {
                        setEdgeLabel(e.id, edgeLabel.trim())
                        setEdgeLabelDraft(null)
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') {
                          setEdgeLabel(e.id, edgeLabel.trim())
                          setEdgeLabelDraft(null)
                        }
                        if (ev.key === 'Escape') setEdgeLabelDraft(null)
                      }}
                    />
                  )}
                </div>
              )
            })()}
          </div>
        </div>
      </div>

      {!readOnly && (
        <div className="wf-foot">
          {sel ? (
            <>
              <span className="muted small">고른 상자</span>
              <select
                value={sel.kind}
                onChange={(e) => setKind(sel.id, e.target.value as WfNode['kind'])}
              >
                {WF_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
              <button className="btn btn-sm" onClick={() => setEditingText(sel.id)}>
                ✎ 글자
              </button>
              <button className="btn btn-sm" onClick={() => resize(sel.id, -30)}>
                ￩ 좁게
              </button>
              <button className="btn btn-sm" onClick={() => resize(sel.id, 30)}>
                넓게 ￫
              </button>
              <span className="muted small">
                네 변의 <b>파란 점</b>을 끌어다 다른 상자에 놓으면 이어집니다
              </span>
              <span className="spacer" />
              <button className="btn btn-sm btn-danger" onClick={() => removeNode(sel.id)}>
                삭제
              </button>
            </>
          ) : (
            <span className="muted small">
              상자를 <b>끌어서</b> 옮기고, <b>두 번 누르면</b>(고른 상자는 한 번 더 누르면) 상자 안에서 바로 글을 고칩니다. 상자를 한 번 누르면
              네 변에 <b>파란 점</b>이 생기는데, 그것을 <b>끌어다 다른 상자에 놓으면</b> 화살표가
              이어집니다. — {topic}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
