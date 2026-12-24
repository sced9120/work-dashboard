// 설정 화면 옆 메뉴 (빌드 없이: esbuild 로 t_settings_nav.tsx 를 묶어 돌린다)
// 카드 속 컴포넌트 · 아이콘 · 알림 · 도구 모음 목록은 가짜로 바꿔 끼운다(창 · window.api 없이 그리기만 본다).
const fs = require('fs')
const path = require('path')
const esbuild = require(path.join(__dirname, '../node_modules/esbuild'))

const fakes = {
  NeisSettings: "export default () => '[NeisSettings]'",
  ThemeSettings: "export default () => '[ThemeSettings]'",
  ShellSettings: "export default () => '[ShellSettings]'",
  MenuSettings: "export default () => '[MenuSettings]'",
  FeedbackCard: "export default () => '[FeedbackCard]'",
  Icon: "export default () => null",
  toast: 'export const useToast = () => () => undefined',
  setup: 'export const openLook = () => undefined; export const openSetup = () => undefined',
  catalog: 'export const useCatalog = () => ({ catalog: { feedback: globalThis.__feedback, themes: [] } })'
}
const fake = {
  name: 'fake',
  setup(b) {
    b.onResolve({ filter: /\/(components\/(NeisSettings|ThemeSettings|ShellSettings|MenuSettings|FeedbackCard|Icon)|lib\/(toast|catalog|setup))$/ }, (a) => ({
      path: a.path.split('/').pop(),
      namespace: 'fake'
    }))
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: fakes[a.path], loader: 'js' }))
  }
}

let fails = 0
const ok = (c, msg) => {
  console.log(c ? '  ✓' : '  ✗', msg)
  if (!c) fails++
}

// 다른 화면의 [설정으로] — 묶음을 맡긴 뒤 설정을 연다
const src = path.join(__dirname, '../src')
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []))
const bare = []
for (const f of walk(src)) {
  const lines = fs.readFileSync(f, 'utf8').split('\n')
  lines.forEach((l, i) => {
    if (!/onGo\((?:'설정'|def\.page!|note\.includes)/.test(l)) return
    if (!lines.slice(Math.max(0, i - 2), i + 1).some((x) => x.includes('requestSettingsSection'))) bare.push(`${path.relative(src, f)}:${i + 1}`)
  })
}
ok(bare.length === 0, `[설정으로] 단추는 알맞은 묶음을 맡기고 연다${bare.length ? ' — 빠짐: ' + bare.join(', ') : ''}`)

// 따라 배우기가 누르는 메뉴 글자가 실제 메뉴에 있다
const settings = fs.readFileSync(path.join(src, 'pages/Settings.tsx'), 'utf8')
const labels = Array.from(settings.matchAll(/label: '([^']+)', desc:/g)).map((m) => m[1])
const tours = fs.readFileSync(path.join(src, 'lib/tours.ts'), 'utf8')
const asked = Array.from(tours.matchAll(/\.\.\.nav\('([^']+)'\)/g)).map((m) => m[1])
const missing = asked.filter((a) => !labels.includes(a))
ok(asked.length >= 5 && missing.length === 0, `따라 배우기의 설정 메뉴 단추 ${asked.length}개가 메뉴에 있다${missing.length ? ' — 없음: ' + missing.join(', ') : ''}`)

esbuild
  .build({
    entryPoints: [path.join(__dirname, 't_settings_nav.tsx')],
    bundle: true,
    platform: 'node',
    jsx: 'automatic',
    write: false,
    logLevel: 'warning',
    plugins: [fake]
  })
  .then((out) => {
    new Function('module', 'exports', 'require', out.outputFiles[0].text)({ exports: {} }, {}, require)
    if (fails) {
      console.log(`${fails}개 실패`)
      process.exitCode = 1
    }
  })
