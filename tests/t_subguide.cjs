// 구독 연결 안내 팝업 (3.9.15~) — 상태에 맞는 단계 · 저절로 여는 때 · [다음] 막기 · 막혔을 때 글 · 설치 명령 · 저장된 PATH 읽기
const { loadShared } = require('./tsload.cjs')
const G = loadShared('subguide')
const S = loadShared('subscription')
let fails = 0
const eq = (a, b, m) => { const c = JSON.stringify(a) === JSON.stringify(b); console.log(c ? '  ✓' : '  ✗', m + (c ? '' : ` — ${JSON.stringify(a)}`)); if (!c) fails++ }
const ok = (c, m) => eq(!!c, true, m)

const none = { installed: false, loggedIn: null }
const out = { installed: true, loggedIn: false }
const unsure = { installed: true, loggedIn: null }
const inn = { installed: true, loggedIn: true }

console.log('1. 상태별로 여는 단계')
for (const p of ['gemini', 'openai', 'claude']) {
  eq([none, out, unsure, inn].map((s) => G.startStep(s, false)), ['ready', 'login', 'login', 'on'], `${p}: 없음 → 준비, 로그인 전 · 모름 → 로그인, 됨 → 켜기`)
  eq(G.startStep(inn, true), 'done', `${p}: 쓰고 있으면 마침`)
  eq(G.startStep(none, true), 'ready', `${p}: 켜 두었어도 프로그램이 없으면 준비부터`)
  ok([none, out, unsure, inn].every((s) => G.guideSteps(p).includes(G.startStep(s, false))), `${p}: 그 서비스에 있는 단계만 연다`)
}
eq(G.startStep(null, false), 'ready', '상태를 못 봤으면 준비부터')
eq(G.guideSteps('gemini').length, 6, 'Gemini 는 여섯 단계')

console.log('\n2. 확인란을 켰을 때 저절로 열기')
eq([none, out, unsure, inn, null].map(G.needsGuide), [true, true, false, false, false], '없거나 로그인 전일 때만')

console.log('\n3. [다음] 막기')
ok(G.stepBlock('gemini', 'check', none, false), '설치가 안 됐으면 확인 단계를 못 넘김')
eq(G.stepBlock('gemini', 'install', none, false), '', 'Gemini 설치 단계는 다음(설치 확인)으로 갈 수 있음')
ok(G.stepBlock('claude', 'install', none, false), 'Claude 는 설치 단계에서 바로 확인')
eq(G.stepBlock('gemini', 'check', out, false), '', '설치됐으면 넘어감')
ok(G.stepBlock('gemini', 'login', out, false), '로그인 전이면 못 넘김')
eq([unsure, inn].map((s) => G.stepBlock('gemini', 'login', s, false)), ['', ''], '로그인됐거나 알 수 없으면 넘어감')
ok(G.stepBlock('gemini', 'on', inn, false), '저장해서 켜기 전에는 마침으로 못 감')
eq(G.stepBlock('gemini', 'on', inn, true), '', '켰으면 마침')

console.log('\n4. 막혔을 때 · 설치 명령')
const qs = G.guideTroubles('gemini').map((t) => t.q).join('|')
ok(/학교 PC/.test(qs) && /로그인 창이 안 열/.test(qs) && /"로그인 필요"/.test(qs) && /한도/.test(qs), '네 가지가 모두 있음')
ok(/로그인/.test(G.troublesAt('gemini', 'login')[0].q), '로그인 단계에서는 로그인 이야기가 먼저')
ok(/학교/.test(G.GEMINI_SCHOOL_NOTE) && /antigravity\.google\/docs\/workspace/.test(G.GEMINI_SCHOOL_URL), '학교 계정은 안 된다는 안내')
eq(S.SUB_INFO.gemini.install, 'irm https://antigravity.google/cli/install.ps1 | iex', 'agy 공식 설치 명령')
ok(Object.values(S.SUB_INFO).every((i) => !/npm/.test(i.install) && /https:\/\/\S+\/install\.ps1/.test(i.install) && /^https:/.test(i.installUrl)), '셋 다 Node 없이 되는 공식 명령 · 안내 페이지')

console.log('\n5. 저장된 PATH 읽기 (오르빗을 다시 켜지 않아도 찾기)')
const reg = '\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %LocalAppData%\\agy\\bin;"C:\\My Tools";;%없는것%\\x\r\n\r\n'
eq(S.savedPathDirs(reg, { LOCALAPPDATA: 'C:\\U\\AppData\\Local' }), ['C:\\U\\AppData\\Local\\agy\\bin', 'C:\\My Tools', '%없는것%\\x'], '%이름% 풀기 · 따옴표 · 빈 칸')
eq(S.savedPathDirs('오류: 찾을 수 없습니다.', {}), [], '값이 없으면 빈 목록')

console.log('\n6. 바뀐 칸만 저장')
{
  const saved = { provider: 'openai', sub_login: { claude: true }, sub_use_model: true }
  const on = G.guidePatch(saved, 'gemini', { use: true, pass: true, main: false })
  eq(on, { sub_login: { gemini: true } }, '손대지 않은 모델 이름 넘기기 · 기본 서비스는 담지 않음')
  eq(G.guidePatch(saved, 'gemini', { use: true, pass: false, main: true }), { sub_login: { gemini: true }, sub_use_model: false, provider: 'gemini' }, '바꾼 것만 담음')
  eq(G.mergeSaved({ provider: 'claude', sub_login: { openai: true, claude: false }, sub_use_model: false }, on), { provider: 'claude', sub_login: { openai: true, claude: false, gemini: true }, sub_use_model: false }, '설정 화면에서 아직 저장하지 않은 다른 구독 · 칸은 그대로')
}

console.log('\n7. 늦은 PATH')
eq(S.addDirs(['C:\\a'], []), ['C:\\a'], '이번에 답이 늦어도 앞서 안 폴더를 잊지 않음')
eq(S.withDirs({ Path: 'C:\\w;C:\\A', X: '1' }, ['C:\\a', 'C:\\new'], ';'), { Path: 'C:\\w;C:\\A;C:\\new', X: '1' }, '돌릴 때의 PATH 에도 새 폴더 (이름 대소문자 · 중복)')

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
