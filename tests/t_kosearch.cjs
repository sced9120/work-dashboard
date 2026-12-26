// 업무 도우미의 자료 찾기 — 말끝 · 띄어쓰기가 달라도, 되물어도 맞는 자료를 찾는지 (지어낸 자료)
const { loadShared } = require('./tsload.cjs')
const { pickSources, queryTerms } = loadShared('kosearch')
let bad = 0
const ok = (name, cond, extra = '') => {
  if (!cond) bad++
  console.log(`${cond ? '통과' : '실패'}  ${name}${cond ? '' : `  → ${extra}`}`)
}
const D = [
  ['과학탐구대회 참가 신청 안내.hwpx', '과학탐구대회 참가 신청 안내\n1. 목적: 탐구 능력 신장\n2. 신청 기한: 4월 10일\n3. 장소: 과학관\n4. 참가비: 팀당 2만 원\n5. 팀 구성: 2명 이내'],
  ['2026 정서 행동 특성 검사 시행 계획.pdf', '정서 행동 특성 검사 시행 계획\n대상: 1학년\n검사 기간: 4월 1일 ~ 4월 30일\n결과 제출: 5월 8일까지'],
  ['학교 도서관 도서 구입 계획.hwp', '도서 구입 계획\n예산: 300만 원\n도서 선정 위원회를 거쳐 구입한다. 구입 절차: 신청 → 심의 → 구입'],
  ['학부모 상담 주간 운영 안내.hwp', '학부모 상담 주간 운영\n기간: 9월 14일 ~ 9월 18일\n신청서 제출: 9월 4일까지'],
  ['정보 보안 자체 점검 제출 요청.hwp', '정보 보안 자체 점검\n제출 기한: 매월 말일\n점검 항목 12개\n제출처: 정보부'],
  ['현장체험학습 안전 계획.hwp', '현장체험학습 안전 계획\n인원: 180명\n버스 5대\n장소: 수목원\n비용: 1인 3만 원'],
  ['교직원 연수 운영 안내.hwp', '교직원 연수\n일시: 5월 20일\n장소: 시청각실\n대상: 전 교직원'],
  ['급식 만족도 조사 결과.hwp', '급식 만족도 조사 결과\n응답 412명\n제출 기한: 6월 30일']
].map(([name, body]) => ({ name, body }))
const nm = (r) => r.picks.map((i) => D[i].name.slice(0, 12))
const top = (q, prior = []) => pickSources(D, q, prior)

for (const [q, want] of [
  ['정서행동특성검사 언제까지야?', 1],
  ['도서를 구입하려는데 절차가 어떻게 돼?', 2],
  ['학부모상담은 언제 해?', 3],
  ['보안점검을 언제 내지?', 4],
  ['과학탐구대회 신청 기한 알려줘', 0]
]) {
  const r = top(q)
  ok(`말끝 · 띄어쓰기: ${q}`, r.picks[0] === want, nm(r))
}
const P = ['과학탐구대회 참가 신청에 대해 알려줘']
for (const q of ['그거 기한은?', '장소는?', '참가비는 얼마야?', '몇 명까지 돼?', '더 자세히 설명해줘', '그럼 표로 정리해줘']) {
  const r = top(q, P)
  ok(`되묻기: ${q}`, r.picks.includes(0) && r.carried > 0, nm(r))
}
let r = top('더 자세히', [...P, '기한은?', '장소는?'])
ok('되묻기가 이어져도 처음 물은 자료를 찾는다', r.picks[0] === 0, nm(r))
r = top('그거 언제까지야?', [...P, '학부모 상담 주간은 언제야?'])
ok('바로 앞에 물은 자료를 잇는다', r.picks[0] === 3, nm(r))
r = top('현장체험학습 버스는 모두 몇 대를 빌리기로 했는지 알려줘', P)
ok('새 이야기에는 앞 자료를 싣지 않는다', r.picks[0] === 5 && r.carried === 0 && !r.picks.includes(0), nm(r))
r = top('급식 만족도 조사 결과는?', P)
ok('짧은 새 질문은 새 자료가 맨 앞', r.picks[0] === 7, nm(r))
ok('맞는 것이 없으면 비운다', top('안녕').picks.length === 0, nm(top('안녕')))
ok('여섯 건까지만', pickSources(Array.from({ length: 30 }, (_, i) => ({ name: `연수 ${i}`, body: '연수' })), '연수 언제', ['연수 기한']).picks.length <= 6)
ok('말끝을 뗀다', queryTerms('도서를 구입하려는데').map((t) => t.stem).join() === '도서,구입', JSON.stringify(queryTerms('도서를 구입하려는데')))
const big = Array.from({ length: 1500 }, (_, i) => ({ name: `문서 ${i}`, body: '학교 운영 계획 안내 제출 '.repeat(400) }))
const t0 = Date.now()
pickSources(big, '정서행동특성검사 제출은 언제까지 하나요', P)
ok('공문 1,500건도 3초 안에', Date.now() - t0 < 3000, `${Date.now() - t0}ms`)
console.log(`  (1,500건 ${Date.now() - t0}ms)`)
process.exit(bad ? 1 : 0)
