// t_settings_nav.cjs 가 묶어 돌린다 — 설정 화면 옆 메뉴: 어느 묶음이 열리는지 · 나머지는 숨는지
// 카드 속(나이스 · 테마 · 메뉴 …)은 t_settings_nav.cjs 가 이름표만 그리는 가짜로 바꿔 끼운다.
import { renderToStaticMarkup } from 'react-dom/server'
import Settings from '../src/pages/Settings'
import { lastSettingsSection, rememberSettingsSection, requestSettingsSection } from '../src/lib/settingsNav'
import { requestMenuEdit, takeMenuEdit } from '../src/lib/nav'

const g = globalThis as unknown as { window: unknown; __feedback: string }
g.window = {
  dispatchEvent: () => true,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  api: {}
}

let fails = 0
const ok = (c: boolean, msg: string, extra = ''): void => {
  if (!c) fails++
  console.log(c ? '  ✓' : '  ✗', msg, c ? '' : extra)
}

const render = (): string => renderToStaticMarkup(<Settings onProfileChanged={async () => undefined} />)
/** 보이는 묶음(hidden 이 없는 set-panel) 이름들 */
const openPanels = (h: string): string[] => {
  const out: string[] = []
  const re = /<div class="set-panel"( hidden="")?>([\s\S]*?)<\/div>(?=<div class="set-panel"|<\/section>)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(h))) if (!m[1]) out.push(m[2])
  return out
}
const navLabels = (h: string): string[] => Array.from(h.matchAll(/<span class="set-nav-label">([^<]*)<\/span>/g)).map((m) => m[1])
const current = (h: string): string => (h.match(/aria-current="page"[^>]*>[\s\S]*?<span class="set-nav-label">([^<]*)</) ?? [])[1] ?? ''

g.__feedback = 'https://example.com/form'

// 1. 처음 — 화면 · 테마
let h = render()
ok(navLabels(h).join('|') === '화면 · 테마|메뉴 · 바로가기|담당 업무|나이스 연결|학교 서버|AI 연결|알림 · 자동 실행|의견 보내기', '옆 메뉴 여덟 묶음 · 차례', navLabels(h).join('|'))
ok(current(h) === '화면 · 테마', '처음에는 화면 · 테마', current(h))
ok((h.match(/aria-current="page"/g) ?? []).length === 1, '고른 단추는 하나')
let open = openPanels(h)
ok(open.length === 1 && open[0].includes('[ShellSettings]') && open[0].includes('[ThemeSettings]'), '화면 구성 · 테마 카드만 보인다', open.join(' / '))
ok((h.match(/class="set-panel"/g) ?? []).length === 8, '여덟 묶음 모두 그려 두고(입력 중인 칸 유지) 나머지는 숨긴다')
ok(h.indexOf('class="set-nav"') < h.indexOf('class="set-body"'), '메뉴가 글 앞(키보드 · 화면 읽기 순서), 오른쪽 자리는 CSS 가 정한다')

// 2. 다른 화면에서 맡긴 묶음
const want: [Parameters<typeof requestSettingsSection>[0], string, string][] = [
  ['neis', '나이스 연결', '[NeisSettings]'],
  ['ai', 'AI 연결', 'AI 연결</div>'],
  ['work', '담당 업무', '담당 업무</div>'],
  ['notify', '알림 · 자동 실행', '기한 알림 · 자동 실행'],
  ['menu', '메뉴 · 바로가기', '[MenuSettings]'],
  ['feedback', '의견 보내기', '[FeedbackCard]']
]
for (const [id, label, mark] of want) {
  requestSettingsSection(id)
  h = render()
  open = openPanels(h)
  ok(current(h) === label && open.length === 1 && open[0].includes(mark), `맡긴 묶음 '${label}' 이 열린다`, `${current(h)} / ${open.length}`)
}

// 3. 맡김은 한 번만 — 그다음은 지난번에 본 묶음
rememberSettingsSection('ai')
h = render()
ok(current(h) === 'AI 연결' && lastSettingsSection() === 'ai', '다시 들어오면 지난번에 본 묶음')

// 4. [메뉴 편집]
requestMenuEdit()
h = render()
ok(current(h) === '메뉴 · 바로가기', '[메뉴 편집] 으로 오면 메뉴 · 바로가기')
takeMenuEdit()

// 5. 의견 설문지 주소가 없으면
g.__feedback = ''
requestSettingsSection('feedback')
h = render()
ok(!navLabels(h).includes('의견 보내기'), '설문지 주소가 없으면 의견 보내기 묶음이 없다')
ok(current(h) === '화면 · 테마' && openPanels(h).length === 1, '그 묶음을 맡겼어도 첫 묶음을 보여 준다', current(h))

console.log(fails ? `${fails}개 실패` : '모두 통과')
if (fails) process.exitCode = 1
