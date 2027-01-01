// 구독 연결 안내 팝업을 가짜 React 로 한 번 그려 본다 (3.9.15~) — 상태를 보는 동안의 초점 · 저장된 값으로 시작 · 바뀐 칸만 저장
const { loadSrc } = require('./tsload.cjs')
let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

/** 훅과 ref 만 있는 작은 React */
function mount(Comp, props) {
  const slots = []
  const effects = []
  let at = 0
  let tree
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]))
  const react = {
    useState: (v) => { const i = at++; if (!(i in slots)) slots[i] = typeof v === 'function' ? v() : v; return [slots[i], (n) => { slots[i] = typeof n === 'function' ? n(slots[i]) : n }] },
    useRef: (v) => { const i = at++; return (slots[i] ??= { current: v }) },
    useCallback: (f, d) => { const i = at++; if (!slots[i] || !same(slots[i].d, d)) slots[i] = { f, d }; return slots[i].f },
    useEffect: (f, d) => { const i = at++; if (!slots[i] || !same(slots[i], d)) { slots[i] = d; effects.push(f) } }
  }
  const walk = (n, fn) => { if (Array.isArray(n)) n.forEach((x) => walk(x, fn)); else if (n && typeof n === 'object') { fn(n); walk(n.props?.children, fn) } }
  const host = { react, 'react-dom': { createPortal: (x) => x }, 'react/jsx-runtime': { jsx: (type, p) => ({ type, props: p, ref: p.ref }), jsxs: (type, p) => ({ type, props: p, ref: p.ref }), Fragment: 'f' }, 'lib/toast': { useToast: () => () => {} }, 'lib/subModels': { LOCAL_SAVED: 'x' } }
  const C = loadSrc(Comp, host).default
  const draw = () => {
    at = 0
    tree = C(props)
    walk(tree, (n) => { if (n.ref) n.ref.current = { type: n.type, focus: () => { global.document.activeElement = n.ref.current }, scrollTo() {}, contains: () => true, querySelectorAll: () => [] } })
    for (const f of effects.splice(0)) f()
  }
  draw()
  return { draw, find: (test) => { let hit; walk(tree, (n) => { if (!hit && test(n)) hit = n }); return hit } }
}
const label = (n) => JSON.stringify(n?.props?.children ?? '')
const tick = () => new Promise((r) => setTimeout(r, 5))

;(async () => {
  const outside = { focus() {} }
  let disk = { provider: 'openai', openai_key: 'k', sub_login: { claude: true }, sub_use_model: true }
  let wrote = null
  let patch = null
  let done
  global.document = { activeElement: outside, body: {} }
  global.Event = global.Event ?? class {}
  global.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, api: {
    local: { load: async () => disk, save: async (l) => { wrote = l } },
    sub: { status: () => new Promise((r) => (done = r)) },
    ai: { test: async () => ({ ok: true, message: '됨' }) }
  } }
  const ui = mount('src/components/SubGuide.tsx', { provider: 'gemini', onSaved: (p) => (patch = p), onClose() {} })
  ok(document.activeElement !== outside && document.activeElement.type === 'div', '상태를 확인하는 동안 초점이 팝업 안에 있음')
  done({ provider: 'gemini', installed: true, loggedIn: true, detail: '로그인됨' })
  await tick()
  ui.draw()
  ok(document.activeElement.type === 'h3', '단계가 열리면 제목으로')
  const box = ui.find((n) => n.type === 'label' && label(n).includes('기본 모델 이름'))
  ok(box.props.children[0].props.checked === true, '[기본 모델 이름을 그대로 넘기기] 는 저장된 값으로 시작')
  ui.find((n) => n.type === 'button' && label(n).includes('저장하고 연결 확인')).props.onClick()
  await tick()
  ok(wrote.sub_use_model === true && wrote.sub_login.claude === true && wrote.sub_login.gemini === true && wrote.provider === 'openai', '손대지 않은 값은 그대로 저장')
  ok(JSON.stringify(patch) === '{"sub_login":{"gemini":true}}', `부른 화면에는 바뀐 칸만: ${JSON.stringify(patch)}`)
  console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
  process.exit(fails ? 1 : 0)
})()
