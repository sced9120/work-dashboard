// shared/docspec.ts — 문서 작업실 설계도 읽기 · 표 합치기 · 열 너비 · 되쓰기 (빌드 없이)
const { loadShared: load } = require('./tsload.cjs')
const D = load('docspec.ts')

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }

console.log('1. 줄 머리로 종류 정하기')
const src = [
  '```',
  '제목: 2026학년도 교내 외부인 출입관리 계획',
  '부제: ○○고등학교',
  '# 1. 관련 근거',
  '가. 학교보건법 제○조',
  '1) 세부 내용',
  '- 셋째 단계',
  '· 넷째 단계',
  '※ 알림 글',
  '## 가. 추진 조직',
  '흐름: 방문예약(담당 교직원에게) > 예약 확인 > 신분 확인',
  '상자: 1. 출입 절차',
  '- 상자 안 글',
  '/상자',
  '쪽나눔',
  '그림: 포스터.png (폭 160)',
  '서식: 출입관리 지침 (시작: 〔별표 1]) (바꾸기: ○○학교장 = ○○고등학교장, ○○학교 = ○○고등학교)',
  '붙임: 1. 출입수칙 1부.',
  '2. 신고 절차 1부.  끝.',
  '서명: ○○고등학교장',
  '메모: 행정실 전화번호 확인',
  '그냥 글',
  '```'
].join('\n')
const spec = D.parseSpec(src)
const kinds = spec.blocks.map((b) => b.t)
ok(kinds[0] === 'title' && kinds[1] === 'subtitle', `제목 · 부제: ${kinds.slice(0, 2)}`)
const h1 = spec.blocks.find((b) => b.t === 'h1')
ok(h1.num === 1 && h1.text === '관련 근거', `# 큰 제목 — 적은 번호는 떼고 프로그램 번호: ${JSON.stringify(h1)}`)
ok(spec.blocks.filter((b) => b.t === 'para').map((b) => b.level).join() === '1,2,3,4', '가. 1) - · → 1~4단계')
ok(spec.blocks.find((b) => b.t === 'note').level === 4, '※ 는 바로 앞 단계를 따름')
ok(kinds.includes('h2'), '## 작은 제목')
const flow = spec.blocks.find((b) => b.t === 'flow')
ok(flow.steps.length === 3 && flow.steps[0].head === '방문예약' && flow.steps[0].desc === '담당 교직원에게', '흐름도 단계 · 괄호 설명')
const box = spec.blocks.find((b) => b.t === 'box')
ok(box.title === '1. 출입 절차' && box.lines.length === 1, '상자 · /상자 로 닫기')
ok(kinds.includes('pagebreak'), '쪽나눔')
const img = spec.blocks.find((b) => b.t === 'image')
ok(img.name === '포스터.png' && img.widthMm === 160, `그림 · 폭: ${JSON.stringify(img)}`)
const form = spec.blocks.find((b) => b.t === 'form')
ok(form.name === '출입관리 지침' && form.start === '〔별표 1]' && form.replace.length === 2 && form.replace[0][1] === '○○고등학교장', `서식 · 시작 · 바꾸기: ${JSON.stringify(form)}`)
const att = spec.blocks.find((b) => b.t === 'attachList')
ok(att.items.length === 2, '붙임 목록이 다음 줄 "2. …" 까지')
ok(spec.memos[0] === '행정실 전화번호 확인' && !spec.blocks.some((b) => b.text === '행정실 전화번호 확인'), '메모는 문서에 넣지 않음')
ok(kinds[kinds.length - 1] === 'plain', '알아볼 수 없는 줄도 글로 둠')
ok(spec.warnings.length === 0, `알림 없음: ${spec.warnings}`)
ok(D.parseSpec('# 가\n가. 나').warnings.some((w) => w.includes('제목')), '제목 줄이 없으면 알림')

console.log('\n2. 표 — 합치기 · 비율 · 첫열')
const t = D.parseSpec(['제목: x', '표 첫열 2:5:2', '| 구분 | 시간 | 비고 |', '|---|---|---|', '| 등교 | 07:30 | 개방 |', '| ^ | 08:30 | < |', '| 하교 | 16:30 | 개방 |'].join('\n')).blocks[1].table
ok(t.cols === 3 && t.rows.length === 4, `3열 4행: ${t.cols}x${t.rows.length}`)
ok(t.firstCol && t.ratio.join(':') === '2:5:2', '첫열 · 비율')
ok(t.rows[1][0].rs === 2 && t.rows[2][0] === null, '^ 는 위 칸과 합침')
ok(t.rows[2][1].cs === 2 && t.rows[2][2] === null, '< 는 왼쪽 칸과 합침')
const bad = D.parseSpec('제목: x\n표 1:1\n| a | b | c |\n| 1 | 2 | 3 |')
ok(bad.blocks[1].table.ratio.length === 0 && bad.warnings.some((w) => w.includes('열 수')), '비율 수가 열 수와 다르면 버리고 알림')

console.log('\n3. 열 너비')
const ws = D.columnWidths(t, 47600)
ok(ws.reduce((a, b) => a + b, 0) === 47600, `합이 표 너비: ${ws}`)
ok(ws[1] > ws[0] * 2, '비율 2:5:2 를 따름')
const auto = D.parseSpec('제목: x\n표\n| 번호 | 내용 |\n| 1 | 아주 긴 설명이 들어가는 칸입니다 아주 긴 설명 |').blocks[1].table
const aw = D.columnWidths(auto, 47600)
ok(aw[1] > aw[0] && aw[0] >= 3600, `글 길이로: ${aw}`)

console.log('\n4. 되쓰기 — 읽고 다시 써도 같은 모양')
const again = D.parseSpec(D.specToText(spec))
ok(JSON.stringify(again.blocks) === JSON.stringify(spec.blocks), '덩어리가 같음')
ok(JSON.stringify(again.memos) === JSON.stringify(spec.memos), '메모가 같음')
const tt = D.parseSpec(D.specToText({ blocks: [{ t: 'table', table: t }], memos: [], warnings: [] })).blocks[0].table
ok(JSON.stringify(tt) === JSON.stringify(t), '합친 칸 표도 되쓰기 그대로')

console.log('\n5. 그림 · 서식 이름 맞추기')
const a = D.specAssets(spec)
ok(a.images[0] === '포스터.png' && a.forms[0] === '출입관리 지침', '부른 그림 · 서식')
const list = [{ name: '2026 출입관리 지침.hwpx' }, { name: '포스터.PNG' }]
ok(D.matchAsset('포스터', list) === list[1], '확장자 · 대소문자 무시')
ok(D.matchAsset('출입관리 지침', list) === list[0], '이름 일부로')
ok(D.matchAsset('없는 파일', list) === null, '없으면 null')
ok(D.specPlain(D.parseSpec('제목: **굵게** 글')).includes('굵게 글'), '글만 뽑을 때 ** 는 뺌')

console.log(fails ? `\n✗ ${fails}개 실패` : '\n✓ 모두 통과')
process.exit(fails ? 1 : 0)
