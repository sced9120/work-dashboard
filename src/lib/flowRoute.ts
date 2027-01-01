import type { WfNode } from '../../shared/types'
import { nodeHeight } from './workflow'

/** 흐름도의 화살표가 지나갈 길 — 화면과 그림 복사가 같이 쓴다 */

/** 두 상자 사이를 잇는 선. 세로로 늘어선 경우가 많아 위·아래를 먼저 본다. */
function anchors(
  a: WfNode,
  b: WfNode
): { x1: number; y1: number; x2: number; y2: number; vertical: boolean; sign: number } {
  const ah = nodeHeight(a)
  const bh = nodeHeight(b)
  const ac = { x: a.x + a.w / 2, y: a.y + ah / 2 }
  const bc = { x: b.x + b.w / 2, y: b.y + bh / 2 }

  const dx = bc.x - ac.x
  const dy = bc.y - ac.y

  // 가로로 더 멀면 옆구리끼리, 아니면 위아래끼리 잇는다
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0
      ? { x1: a.x + a.w, y1: ac.y, x2: b.x, y2: bc.y, vertical: false, sign: 1 }
      : { x1: a.x, y1: ac.y, x2: b.x + b.w, y2: bc.y, vertical: false, sign: -1 }
  }
  return dy > 0
    ? { x1: ac.x, y1: a.y + ah, x2: bc.x, y2: b.y, vertical: true, sign: 1 }
    : { x1: ac.x, y1: a.y, x2: bc.x, y2: b.y + bh, vertical: true, sign: -1 }
}

/* ---------- 선이 상자를 뚫고 지나가지 않게 ---------- */

/** 상자를 감싸는 네모 (조금 넉넉하게) */
function box(n: WfNode, pad = 12): { l: number; r: number; t: number; b: number } {
  return { l: n.x - pad, r: n.x + n.w + pad, t: n.y - pad, b: n.y + nodeHeight(n) + pad }
}

/** 선분이 네모를 지나가는가 (가로·세로 선분만 다룬다) */
function hits(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  r: { l: number; r: number; t: number; b: number }
): boolean {
  const lo = (a: number, b: number): number => Math.min(a, b)
  const hi = (a: number, b: number): number => Math.max(a, b)
  return (
    hi(p1.x, p2.x) > r.l && lo(p1.x, p2.x) < r.r && hi(p1.y, p2.y) > r.t && lo(p1.y, p2.y) < r.b
  )
}

/** 꺾인 점들을 모서리가 둥근 길로 그린다 */
function roundedPath(pts: { x: number; y: number }[], radius = 10): string {
  if (pts.length < 2) return ''
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]
    const cur = pts[i]
    const next = pts[i + 1]
    // 모서리 앞뒤로 조금씩 잘라 내고 그 사이를 곡선으로 잇는다
    const r1 = Math.min(radius, Math.hypot(cur.x - prev.x, cur.y - prev.y) / 2)
    const r2 = Math.min(radius, Math.hypot(next.x - cur.x, next.y - cur.y) / 2)
    const r = Math.min(r1, r2)
    const a = {
      x: cur.x + Math.sign(prev.x - cur.x) * r,
      y: cur.y + Math.sign(prev.y - cur.y) * r
    }
    const b = {
      x: cur.x + Math.sign(next.x - cur.x) * r,
      y: cur.y + Math.sign(next.y - cur.y) * r
    }
    d += ` L ${a.x} ${a.y} Q ${cur.x} ${cur.y} ${b.x} ${b.y}`
  }
  const last = pts[pts.length - 1]
  d += ` L ${last.x} ${last.y}`
  return d
}

/** 상자에서 나오고 들어갈 때 곧게 뻗는 길이 */
const STUB = 22
/** 되돌아가는 길을 상자에서 떼어 놓는 거리 */
const BACK = 72

/**
 * 두 상자를 잇는 길을 낸다.
 *
 * 곧게 이으면 사이에 낀 상자를 뚫고 지나가 선이 보이지 않는다.
 * 그래서 직각으로 꺾어 가되, 가는 길에 걸리는 상자가 있으면 **옆으로 비켜**
 * 지나간다. 비킬 쪽은 걸린 상자들의 왼쪽·오른쪽 가운데 가까운 쪽을 고른다.
 */
export function routeEdge(a: WfNode, b: WfNode, all: WfNode[]): { d: string; mid: { x: number; y: number }; pts: { x: number; y: number }[] } {
  const { x1, y1, x2, y2, vertical, sign } = anchors(a, b)
  const others = all.filter((n) => n.id !== a.id && n.id !== b.id)

  const pts: { x: number; y: number }[] = []

  if (vertical) {
    const sy = y1 + STUB * sign
    const ey = y2 - STUB * sign
    // 곧게 갈 수 있으면 그대로 간다
    const straight = [{ x: x1, y: y1 }, { x: x1, y: sy }, { x: x2, y: ey }, { x: x2, y: y2 }]
    const blocked = others.filter((n) =>
      hits({ x: Math.min(x1, x2), y: sy }, { x: Math.max(x1, x2), y: ey }, box(n))
    )
    if (blocked.length && sign < 0) {
      // 위로 되돌아가는 길(되풀이 · 반려)은 옆구리로 나가 옆구리로 들어온다 — 내려가는 화살표와 겹치지 않고 글자 자리도 생긴다
      const all = [a, b, ...blocked]
      const left = Math.min(...all.map((n) => n.x)) - BACK
      const side = left >= 10
      const x = side ? left : Math.max(...all.map((n) => n.x + n.w)) + BACK
      const ay = a.y + nodeHeight(a) / 2
      const by = b.y + nodeHeight(b) / 2
      pts.push({ x: side ? a.x : a.x + a.w, y: ay }, { x, y: ay }, { x, y: by }, { x: side ? b.x : b.x + b.w, y: by })
    } else if (!blocked.length) {
      pts.push(...(x1 === x2 ? [{ x: x1, y: y1 }, { x: x2, y: y2 }] : straight))
    } else {
      // 걸리는 상자들을 통째로 비켜 갈 x 를 고른다
      const leftOf = Math.min(...blocked.map((n) => box(n).l)) - 18
      const rightOf = Math.max(...blocked.map((n) => box(n).r)) + 18
      const detour = Math.abs(leftOf - x1) <= Math.abs(rightOf - x1) ? leftOf : rightOf
      pts.push(
        { x: x1, y: y1 },
        { x: x1, y: sy },
        { x: detour, y: sy },
        { x: detour, y: ey },
        { x: x2, y: ey },
        { x: x2, y: y2 }
      )
    }
  } else {
    const sx = x1 + STUB * sign
    const ex = x2 - STUB * sign
    const blocked = others.filter((n) =>
      hits({ x: sx, y: Math.min(y1, y2) }, { x: ex, y: Math.max(y1, y2) }, box(n))
    )
    if (!blocked.length) {
      pts.push(
        ...(y1 === y2
          ? [{ x: x1, y: y1 }, { x: x2, y: y2 }]
          : [{ x: x1, y: y1 }, { x: sx, y: y1 }, { x: sx, y: y2 }, { x: x2, y: y2 }])
      )
    } else {
      const above = Math.min(...blocked.map((n) => box(n).t)) - 18
      const below = Math.max(...blocked.map((n) => box(n).b)) + 18
      const detour = Math.abs(above - y1) <= Math.abs(below - y1) ? above : below
      pts.push(
        { x: x1, y: y1 },
        { x: sx, y: y1 },
        { x: sx, y: detour },
        { x: ex, y: detour },
        { x: ex, y: y2 },
        { x: x2, y: y2 }
      )
    }
  }

  // 글자와 단추를 놓을 자리 — 길의 한가운데
  const mid = pts.length % 2 === 1
    ? pts[(pts.length - 1) / 2]
    : {
        x: (pts[pts.length / 2 - 1].x + pts[pts.length / 2].x) / 2,
        y: (pts[pts.length / 2 - 1].y + pts[pts.length / 2].y) / 2
      }

  return { d: roundedPath(pts), mid, pts }
}
