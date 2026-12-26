// 긴 글에서 질문과 맞는 대목만 고르기 (지어낸 글)
const { loadShared } = require('./tsload.cjs')
const { pickPassages, askedOf } = loadShared('passages')
const { joinParts } = loadShared('bundle')
let bad = 0
const ok = (name, cond, extra = '') => {
  if (!cond) bad++
  console.log(`${cond ? '통과' : '실패'}  ${name}${cond ? '' : `  → ${extra}`}`)
}
const filler = (n) => Array.from({ length: n }, (_, i) => `${i + 1}. 부서별 협조 사항을 확인하고 해당 담당자가 정해진 순서에 따라 처리한다.`).join('\n')
const manual = `학교업무 길라잡이 머리말\n${filler(2000)}\n제5장 현장체험학습 버스 임차\n버스 임차는 세 곳 이상에서 견적을 받아야 한다. 표식버스\n${filler(2000)}\n제9장 도서 폐기\n도서 폐기는 도서관운영위원회 심의를 거친다. 표식도서\n${filler(500)}`
const ROOM = 60000

let p = pickPassages('짧은 글', '무엇', [], ROOM)
ok('짧은 글은 그대로', p.how === 'all' && p.body === '짧은 글')
ok('시험 글이 충분히 길다', manual.length > 150000 && !manual.slice(0, ROOM).includes('표식버스'), manual.length)
p = pickPassages(manual, '버스 임차 견적은 몇 곳에서 받아야 해?', [], ROOM)
ok('앞 6만 자 밖의 대목을 찾는다', p.how === 'match' && p.body.includes('표식버스'), p.how)
ok('정한 길이를 넘지 않는다', p.body.length <= ROOM + 60 && p.used <= ROOM, p.body.length)
ok('건너뛴 곳을 적고 머리말을 남긴다', /자 건너뜀/.test(p.body) && p.body.startsWith('학교업무 길라잡이 머리말'))
p = pickPassages(manual, '그럼 심의는 어디서 해?', ['도서 폐기 절차 알려줘'], ROOM)
ok('되물으면 앞 질문의 말로도 찾는다', p.body.includes('표식도서'))
p = pickPassages(manual, '이 파일 요약해 줘', [], ROOM)
ok('요약해 달라면 처음부터 끝까지 고르게', p.how === 'spread' && p.body.includes(manual.slice(-40)) && (p.body.match(/건너뜀/g) ?? []).length > 20, p.how)
p = pickPassages(manual, '도서 폐기 부분만 요약해 줘', [], ROOM)
ok('무엇을 요약할지 적으면 그 대목을', p.how === 'match' && p.body.includes('표식도서'), p.how)
p = pickPassages('가'.repeat(100000), '아무거나', [], ROOM)
ok('줄바꿈 없는 글도 견딘다', p.used > 0 && p.used <= ROOM)
p = pickPassages(manual, '버스 임차', [], 3000)
ok('자리가 작아도 맞는 대목이 들어간다', p.body.includes('표식버스') && p.body.length <= 3100, p.body.length)
const t = Date.now()
pickPassages(manual.repeat(5), '버스 임차 견적', [], ROOM)
ok('90만 자도 2초 안에', Date.now() - t < 2000, `${Date.now() - t}ms`)
const a = askedOf([{ role: 'user', content: '가' }, { role: 'assistant', content: '나' }, { role: 'user', content: '다' }])
ok('마지막 질문과 앞 질문', a.q === '다' && a.prior.join() === '가', JSON.stringify(a))
const j = joinParts([{ name: '본문.hwp', part: '본문', text: '본문' }, { name: '긴붙임.pdf', part: '첨부', text: manual }], 5000, (x, room) => pickPassages(x, '버스 임차', [], room).body)
ok('공문의 긴 첨부도 맞는 대목을', j.includes('표식버스') && j.length < 5300, j.length)
console.log(bad ? `\n${bad}개 실패` : '\n모두 통과')
process.exit(bad ? 1 : 0)
