// shared/seteuk.ts — 내 규칙(끈 검사 · 내 금지어 · 더할 규칙 · 뺄 칸) (빌드 없이). 이름은 지어낸 것
const { loadShared: load } = require('./tsload.cjs')
const S = load('seteuk.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

console.log('1. 읽기 · 기본값')
const d = S.defaultConfig()
ok(d.off.length === 0 && d.mine.length === 0 && d.sections.avoid && d.sections.frame && d.sections.view, '처음엔 모두 켜짐')
const bad = S.readConfig(JSON.stringify({ off: ['없는 규칙', S.RULE_GROUPS[0].rules[0].re], mine: [{ words: ' 열정적 ', level: 'x' }, { words: '' }], sections: { avoid: false }, extra: 5 }))
ok(bad.off.length === 1 && bad.mine.length === 1 && bad.mine[0].level === 'check' && bad.mine[0].words === '열정적' && !bad.sections.avoid && bad.sections.frame && bad.extra === '5', '모르는 규칙 · 빈 금지어는 버리고 틀린 값은 기본값')
ok(S.readConfig('망가짐').sections.view === true, '망가진 설정')
ok(S.RULE_GROUPS.map((g) => g.key).join() === 'neis,format,ai,hard' && S.RULE_GROUPS.every((g) => g.rules.length > 0), '기본 검사 네 묶음')

console.log('\n2. 검사')
const text = '학급 회의에서 리더십을 발휘함. 토익 점수를 말함. 이를 통해 협력함.'
let v = S.validateSeteuk(text, 0)
ok(v.issues.some((x) => x.label === '공인어학시험') && v.issues.some((x) => x.label.startsWith('AI 투')), '기본 — 기재 금지 · AI 말투')
const toeic = S.RULE_GROUPS[0].rules.find((r) => r.label === '공인어학시험').re
S.setSeteukConfig({ ...S.defaultConfig(), off: [toeic], mine: [{ words: '리더십을 발휘함, 솔선수범', level: 'block', why: '우리 학교에서 쓰지 않음' }] })
v = S.validateSeteuk(text, 0)
ok(!v.issues.some((x) => x.label === '공인어학시험'), '끈 검사는 걸리지 않음')
const mine = v.issues.find((x) => x.label === '내 금지어')
ok(mine && mine.level === 'block' && mine.hit === '리더십을 발휘함' && mine.why === '우리 학교에서 쓰지 않음' && !v.ok, '내 금지어 — 고침 수준 · 이유')
ok(S.validateSeteuk('a.b(c)', 0) && S.myRules({ ...S.defaultConfig(), mine: [{ words: 'a.b(c)', level: 'check', why: '' }] })[0].re === 'a\\.b\\(c\\)', '낱말 속 기호는 글자 그대로 찾음')
ok(S.validateSeteuk('글 a.b(c) 끝.', 0, S.myRules({ ...S.defaultConfig(), mine: [{ words: 'a.b(c)', level: 'check', why: '' }] })).issues.length === 1 && S.validateSeteuk('axb(c)', 0, S.myRules({ ...S.defaultConfig(), mine: [{ words: 'a.b(c)', level: 'check', why: '' }] })).issues.length === 0, '점은 아무 글자가 아님')
ok(S.wordsOf('가, 나，다、라\n마,,') .join() === '가,나,다,라,마', '쉼표 · 줄바꿈으로 나눔')

console.log('\n3. 쓰는 규칙')
const act = S.newActivity('x', { rec: '과세특' })
S.setSeteukConfig(S.defaultConfig())
const base = S.buildSeteukPrompt(act)
ok(base.includes('# 피할 표현') && base.includes('# 서술 관점과 역량') && base.includes('계기(수업 속 질문)'), '기본 — 모든 칸')
S.setSeteukConfig({ off: [], mine: [{ words: '열정적, 솔선수범', level: 'check', why: '' }], extra: '- 한 문장은 80자를 넘기지 않는다\n\n수업 차시를 밝히지 않는다', sections: { avoid: false, frame: false, view: false } })
const p = S.buildSeteukPrompt(act)
ok(!p.includes('# 피할 표현') && !p.includes('# 서술 관점과 역량') && !p.includes('계기(수업 속 질문)'), '끈 칸은 빠짐')
ok(p.includes('- 한 문장은 80자를 넘기지 않는다\n- 수업 차시를 밝히지 않는다') && p.indexOf('수업 차시') < p.indexOf('# 학생부 기재 금지사항'), '더한 규칙은 서술 규칙 끝에 한 줄씩')
ok(p.includes('- 선생님이 정한 금지어: 열정적, 솔선수범'), '내 금지어는 기재 금지사항에')
ok(['# 배경', '# 서술 규칙', '# 학생부 기재 금지사항', '# 분량', '# 출력'].every((h) => p.includes(h)), '기재요령의 틀(서술 규칙 · 금지사항 · 분량 · 출력)은 늘 있음')
ok(S.buildSeteukPrompt(act, { config: S.defaultConfig() }).includes('# 피할 표현'), '설정을 넘겨 미리 보기')
S.setSeteukConfig(S.defaultConfig())

console.log('\n숨은 역량 (3.8.3~)')
const club = S.newActivity('c', { rec: '동아리', name: '태양 추적 패널' })
const pj = S.buildSeteukPrompt(club, { config: S.defaultConfig() })
ok(pj.includes('# 숨은 역량 — 교사의 관찰 판단') && pj.includes('모둠 안에서 맡은 몫과 협업') && pj.includes('교사가 읽어 낸 판단으로 끝맺는다'), '기본으로 켜짐 · 기록 영역에 맞는 역량')
ok(!S.buildSeteukPrompt(club, { config: { ...S.defaultConfig(), sections: { ...S.defaultConfig().sections, judge: false } } }).includes('# 숨은 역량'), '끄면 빠짐')
ok(S.readConfig('{"sections":{"view":false}}').sections.judge === true, '예전 설정은 켜진 채로 읽음')
const facts = '태양 추적 패널을 만들어 고정식 패널과 발전량을 비교함. '.repeat(8)
ok(S.validateSeteuk(facts, 1500).issues.some((x) => x.label === '결과만 나열'), '긴 글에 판단 문장이 없으면 결과만 나열')
ok(!S.validateSeteuk(facts + '순 발전량을 다시 계산한 점에서 결과를 스스로 검증하는 태도가 드러남.', 1500).issues.some((x) => x.label === '결과만 나열'), '판단이 하나라도 있으면 통과')
ok(!S.validateSeteuk('포스터에서 평균과 중앙값이 다른 예를 설명함.', 1500).issues.some((x) => x.label === '결과만 나열'), '짧은 글은 보지 않음')
ok(S.validateSeteuk('이에 그치지 않고 후속 탐구를 구상하며 필요성을 역설함.', 1500).issues.some((x) => x.label === 'AI 투 · 총평'), '총평 표현')
const many = 'ㄱ에서 모습이 보임. ㄴ에서 역량을 보임. ㄷ에서 태도가 드러남. ㄹ로 판단됨.'
ok(S.validateSeteuk(many, 1500).issues.some((x) => x.label === '판단 문장 많음') && !S.validateSeteuk('ㄱ에서 모습이 보임. ㄴ에서 역량을 보임. ㄷ에서 태도가 드러남.', 1500).issues.some((x) => x.label === '판단 문장 많음'), '판단 네 번부터 알림')
ok(!S.validateSeteuk('ㄱ에서 모습을 보임. ㄴ에서 모습을 보임.', 1500).issues.some((x) => /되풀이/.test(x.label)), "'모습을 보임' 되풀이는 더 이상 AI 투가 아님")

console.log(fails ? `\n실패 ${fails}` : '\n모두 통과')
process.exit(fails ? 1 : 0)
