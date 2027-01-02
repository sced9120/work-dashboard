// 구독에서 쓸 수 있는 모델 — agy 목록 읽기 · 구독용과 API 용 선택을 섞지 않기 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const picker = require('fs').readFileSync(require('path').join(__dirname, '../src/components/ModelPicker.tsx'), 'utf8')
const S = loadShared('subscription')
const T = loadShared('types')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

console.log('1. agy models 읽기')
const row = (id, name) => ['high', 'xhigh', 'medium', 'low'].map((e) => `${id}-${e}\t${name} (${e})`).join('\n')
const text = [row('gemini-4-neon', 'Gemini Neon'), row('gemini-4-carbon', 'Gemini Carbon'), row('gemini-helium', 'Gemini Helium'), row('gemini-4-hydrogen', 'Gemini Hydrogen'), 'gemini-pro-orchestrator-neon\tOrchestrator (Neon)', 'gemini-pro-orchestrator\tOrchestrator (Carbon)', row('claude-opus-5-5', 'Claude Opus 5.5')].join('\r\n')
ok(eq(S.parseAgyModels(text), ['gemini-4-neon', 'gemini-helium', 'gemini-4-hydrogen']), `기본 이름만 · Carbon · 오케스트레이터 · Claude 제외: ${S.parseAgyModels(text)}`)
ok(eq(S.parseAgyModels(text), [...S.SUB_GEMINI_MODELS]), '내장 목록과 같음')
ok(eq(S.parseAgyModels('gemini-5-xenon-low\tGemini Xenon (Low)\n'), ['gemini-5-xenon']), '새 모델이 나오면 따라감')
ok(eq(S.parseAgyModels(''), []) && eq(S.parseAgyModels('Error: not logged in\nGemini Neon (High)'), []), '모르는 모양이면 빈 목록')

const base = { provider: 'gemini', gemini_model: 'gemini-3.6-flash', openai_model: 'gpt-6.2-sol', claude_model: 'claude-opus-5-6', exaone_model: 'k-exaone', feature_models: { chat: { provider: 'gemini', model: 'gemini-3.5-flash-lite' } } }
const on = { ...base, sub_login: { gemini: true, claude: true, openai: true } }

console.log('\n1-2. agy 가 한 번에 여는 쪽 · 구독으로 갈 때만 안내')
const op = (...a) => S.agyPagesOpened(...a).join('~')
ok(op(25) === '1~10' && op(6) === '1~6' && op(25, 3) === '3~12' && op(25, 20) === '20~25', '안 적으면 앞 10쪽 · 처음만 적으면 거기서 10쪽')
ok(op(25, undefined, 14) === '5~14' && op(25, undefined, 7) === '1~7', '끝만 적으면 그 끝까지의 10쪽')
ok(op(25, 1, 25) === '1~25' && op(130, 1, 130) === '1~100' && op(130, 31, 130) === '31~130', '둘 다 적으면 100쪽까지')
// 3.9.16~ 세 구독 모두 사진 · PDF 를 받는다 — 안내 글은 구독마다 다르다(subFileNote)
ok(S.filesGoSub({ provider: 'gemini', model: 'x', sub: true }) && !S.filesGoSub({ provider: 'gemini', model: 'x' }) && S.filesGoSub({ provider: 'claude', model: 'x', sub: true }) && !S.filesGoSub(null), '구독으로 갈 때만 안내 (3.9.16~ 세 구독 모두)')
ok(/\.gemini/.test(S.subFileNote({ provider: 'gemini', model: 'x', sub: true })) && !/\.gemini/.test(S.subFileNote({ provider: 'claude', model: 'x', sub: true })), '사본이 남는다는 안내는 Gemini 구독일 때만')
const src = (f) => require('fs').readFileSync(require('path').join(__dirname, '../src/pages', f), 'utf8')
ok(/photos && \([\s\S]{0,160}PHOTO_NOTE[\s\S]{0,160}subNote && [\s\S]{0,200}subFileNote\(model\)[\s\S]{0,800}chat-composer/.test(src('Chat.tsx')), '업무 도우미: 입력 칸 바로 위에 (가릴 수 없다는 알림과 함께)')
ok((src('committee/CommitteeWorkspace.tsx').match(/filesGoSub\(model\)[\s\S]{0,500}\{subFileNote\(model\)\}/g) || []).length === 2, '문서 작업실: 그림 보내기 · 쪽 보고 고치기 둘 다')

console.log('\n2. 기본 모델')
ok(S.defaultModelOf(base, 'gemini') === 'gemini-3.6-flash' && S.defaultModelOf(on, 'gemini') === 'gemini-4-neon', '구독을 켜면 구독용, 끄면 API 용')
ok(S.defaultModelOf(on, 'claude') === 'opus' && S.defaultModelOf(on, 'openai') === 'gpt-6.2-sol', 'Claude 는 고른 등급의 별칭 · OpenAI 는 지금 모델')
ok(S.defaultModelOf({ ...on, sub_models: { gemini: 'gemini-helium', claude: 'haiku' } }, 'gemini') === 'gemini-helium', '구독용으로 고른 것')
ok(S.defaultModelOf(on, 'gemini', true) === 'gemini-3.6-flash', '사진 · PDF 를 읽는 기능은 구독을 켰어도 API 용')
ok(S.defaultModelOf({ ...base, claude_model: 'sonnet' }, 'claude') === T.DEFAULT_MODELS.claude, '별칭이 API 칸에 저장돼 있었으면 처음 값')

console.log('\n3. 연결에 맞추기')
const fit = (l, provider, model, sub, api) => S.fitChoice(l, { provider, model, ...(sub ? { sub } : {}) }, api).model
ok(fit(base, 'claude', 'sonnet') === 'claude-opus-5-6' && fit(base, 'claude', 'fable', true) === 'claude-opus-5-6', '구독을 끄면 별칭은 API 모델로')
ok(fit(base, 'gemini', 'gemini-5-xenon', true) === 'gemini-3.6-flash' && fit(base, 'gemini', 'gemini-4-neon-high') === 'gemini-3.6-flash', '구독에서 고른 Gemini 이름도 새지 않음')
ok(['minimal', 'max', 'xhigh', 'HIGH'].every((e) => fit(base, 'gemini', `gemini-4-neon-${e}`) === 'gemini-3.6-flash') && fit(base, 'claude', 'Sonnet') === 'claude-opus-5-6', '생각 정도는 목록 읽기와 같은 것을 거름(대소문자도)')
ok(fit(on, 'openai', 'gpt-auto') === 'gpt-6.2-sol' && fit(on, 'openai', 'gpt-auto', true) === 'gpt-6.2-sol' && fit(base, 'openai', 'gpt-auto') === 'gpt-auto', 'GPT 자동은 API 로 쓸 때만')
ok(S.savedChoice({ ...on, sub_feature_models: { chat: { provider: 'openai', model: 'gpt-auto' } } }, 'chat').model === 'gpt-6.2-sol', '구독에 저장돼 있던 GPT 자동도')
ok(!/\(p === 'openai' \|\| p === 'gemini'\) && \(/.test(picker) && /&& !viaSub\(p\) && \(/.test(picker), '고르개도 구독이면 자동을 숨김')
ok(fit(base, 'gemini', 'gemini-4-neon') === 'gemini-4-neon' && fit(base, 'exaone', 'k-exaone') === 'k-exaone', 'API 에서 고른 이름은 그대로')
ok(fit(on, 'gemini', 'gemini-3.8-flash') === 'gemini-4-neon' && fit(on, 'claude', 'claude-sonnet-5-6') === 'sonnet', 'API 이름을 들고 있던 화면은 구독용으로')
ok(fit(on, 'claude', 'sonnet', true, true) === 'claude-opus-5-6', '구독 중에도 API 로 가는 기능에는 별칭이 안 감')

console.log('\n4. 화면별 선택 저장')
const picked = S.withChoice(on, 'chat', { provider: 'gemini', model: 'gemini-helium', sub: true })
ok(picked.feature_models.chat.model === 'gemini-3.5-flash-lite' && S.savedChoice(picked, 'chat').model === 'gemini-helium', 'API 용 선택을 덮어쓰지 않음')
ok(S.savedChoice({ ...picked, sub_login: {} }, 'chat').model === 'gemini-3.5-flash-lite', '구독을 끄면 전에 고른 API 모델')
ok(S.savedChoice(picked, 'chat', true).model === 'gemini-3.5-flash-lite', 'API 로 가는 기능은 API 용 선택')
const back = S.withChoice(picked, 'chat', { provider: 'exaone', model: 'k-exaone' })
ok(S.savedChoice(back, 'chat').provider === 'exaone' && !back.sub_feature_models.chat, '다른 서비스를 고르면 그것이 마지막 선택')
ok(S.savedChoice(on, 'summary') === null, '고른 적 없으면 없음')

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
