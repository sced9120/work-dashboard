// 학교 서버(캠퍼스뷰) — 연결 글자 읽기 · 서버 값 다듬기 · 오늘 할 일 · 알림 묶기 (빌드 없이)
const { loadShared } = require('./tsload.cjs')
const c = loadShared('campus')
let fail = 0
const ok = (v, m) => {
  console.log(`${v ? '✓' : '✗'} ${m}`)
  if (!v) fail = 1
}
const p = (t) => c.parseConnect(t)
ok(p(' http://192.168.0.10:8766#ABCD2345\n').server === 'http://192.168.0.10:8766', '복사한 글자 그대로')
ok(p('10.1.2.3:8766/#abcd-2345').code === 'ABCD2345' && p('10.1.2.3:8766#ABCD2345').server === 'http://10.1.2.3:8766', '주소에 http 가 없거나 번호에 띄어쓰기 · 붙임표가 있어도')
ok(p('http://학교현황판.home.arpa:8766#ABCD2345').server.startsWith('http://xn--'), '한글 서버 이름')
ok(p('ABCD2345').error && p('http://192.168.0.10#ABC').error && p('javascript:alert(1)#ABCD2345').error && p('http://a@b@c#ABCD2345').error, '알아볼 수 없는 글자는 까닭을 알린다')
ok(p('http://8.8.8.8:8766#ABCD2345').error && !p('https://8.8.8.8#ABCD2345').error, '학교 밖 숫자 주소는 https 만')

const it = (o) => ({ id: 'a', title: '제출', note: '', date: '2026-12-28', time: '', leads: ['d1'], owner: '김', own: false, receiving: true, done: false, closed: false, total: 1, doneCount: 0, ...o })
const v = c.readView({ me: 'T1', name: '이', items: [it({}), { id: 'x', title: '날짜 없음' }, null, 3], alerts: [{ key: 'k', title: 't' }, {}], people: [{ id: 'T1', name: '이' }] })
ok(v.items.length === 1 && v.alerts.length === 1 && v.people.length === 1, '모양이 맞지 않는 것은 버린다')
ok(c.readView({ items: [] }, v).people.length === 1 && c.readView(null).items.length === 0, '사람 목록이 안 오면 갖고 있던 것을 둔다')

const T = '2026-12-28'
const items = [it({ id: '1' }), it({ id: '2', date: '2026-12-27' }), it({ id: '3', date: '2026-12-27', done: true }), it({ id: '4', date: '2026-12-29' }), it({ id: '5', closed: true }), it({ id: '6', receiving: false, own: true }), it({ id: '7', done: true })]
ok(c.campusToday(items, T).map((i) => i.id).join() === '2,1,7', '오늘 할 일: 지난 것 · 오늘 것(마친 것도)')
ok(c.campusOpen(items).map((i) => i.id).join() === '1,2,4,6', '달력: 안 끝난 것과 내가 보낸 것')

const al = (k, acked) => ({ key: k, id: k, title: k, owner: '김', dateText: '12월 28일(월)', when: '오늘', over: false, acked: !!acked })
ok(c.campusNotice([al('a', 1)], new Set()) === null && c.campusNotice([al('a')], new Set(['a'])) === null, '확인했거나 이미 띄운 것은 다시 알리지 않는다')
ok(c.campusNotice(['a', 'b', 'c', 'd', 'e'].map((k) => al(k)), new Set()).body.includes('그 밖에 1건'), '여럿이면 하나로 묶는다')
const nw = (k, o) => ({ ...al(k), news: true, title: '시간표가 바뀌었습니다', note: '내일 3교시', when: '새 소식', ...o })
const nv = c.readView({ alerts: [nw('n'), nw('m', { acked: true }), al('a')] })
ok(nv.alerts[0].news && nv.alerts[0].note === '내일 3교시' && nv.alerts[2].news === false && nv.alerts[2].note === '', '새 소식은 내용과 함께 받고, 옛 서버의 알림은 소식이 아니다')
ok(c.campusNews(nv.alerts).map((a) => a.key).join() === 'n', '화면에는 확인하지 않은 소식만')
const n1 = c.campusNotice([nv.alerts[0]], new Set())
ok(n1.title === '학교 새 소식 — 시간표가 바뀌었습니다' && n1.body === '내일 3교시', '소식 하나는 내용을 그대로')
ok(c.campusNotice([nw('x'), nw('y')], new Set()).title === '학교 새 소식 2건' && c.campusNotice([nw('x'), al('a')], new Set()).title === '학교 알림 2건', '소식과 기한이 섞이면 그렇게 부른다')

const d = { title: '가', note: '', date: T, time: '', leads: ['d0'], people: ['T1'] }
ok(!c.draftError(d) && c.draftError({ ...d, leads: ['m60'] }) && c.draftError({ ...d, people: [] }) && c.draftError({ ...d, title: ' ' }), '보내기 전에 빠진 것을 알린다')
const col = c.readCollections({ collections: [{ id: 'c', title: '안전', courses: [{ id: 'x', name: '가' }], myFiles: [{ fileId: 'f', path: '김_T1/가.pdf', courses: [{ id: 'x', name: '가' }] }] }] })
ok(col[0].files[0].id === 'f' && col[0].files[0].name === '가.pdf' && col[0].files[0].courses[0] === '가', '낸 이수증')

// 수업 교체 (캠퍼스뷰 1.2.12~)
const bd = (o) => ({ id: 1, status: 'asked', statusLabel: '수락 기다림', ownerName: '김', reason: '출장', items: [{ id: 'i', text: '1-1 3교시', parties: [{ id: 'T1', name: '이', answer: 'maybe' }] }], canCancel: true, waitingMe: [], ...o })
const sw = c.readSwaps({ canRequest: true, settings: { approval: 'agreed' }, today: T, mine: [bd({ id: 2, status: 'draft', direct: true }), bd({ id: 3, status: 'draft' }), bd()], inbox: [bd({ id: 4, waitingMe: ['i'] }), bd({ id: 5 })], secret: 1 })
ok(sw.draft.id === 3 && sw.sent.map((b) => b.id).join() === '1' && sw.inbox.map((b) => b.id).join() === '4' && !sw.approval, '교체: 담는 중 · 보낸 것 · 내가 답할 것을 나누고, 담당의 바로 반영 묶음은 빼 둔다')
ok(sw.sent[0].items[0].parties[0].answer === '' && !c.readSwaps(null).canRequest, '교체: 모르는 답은 아직 답하지 않은 것')
const pk = c.readPicks({ swaps: [{ teacher: 'T2', teacherName: '박', subject: '영어', date: '2026-12-28', period: 2, dateText: '12월 28일(월)' }, { teacher: 'T3', teacherName: '최', date: '모름', period: 2 }], covers: [{ key: 'T4', name: '정', sameSubject: true, lessons: 3, covered: 1 }, { name: '열쇠 없음' }] })
ok(pk.map((x) => x.teacher).join() === 'T2,T4' && pk[1].note === '같은 교과 · 그날 3시간 · 이번 학기 보강 1번', '교체: 맞바꿀 수업과 보강할 분')
const ls = { date: T, period: 3, cls: '1-1' }
ok(JSON.stringify(c.swapItem('T1', ls, pk[0])) === JSON.stringify({ type: 'swap', date: T, period: 3, cls: '1-1', teacher: 'T1', date2: T, period2: 2, teacher2: 'T2' }) && c.swapItem('T1', ls, pk[1]).cover === 'T4', '교체: 서버에 담을 모양')
const dd = (date, off, lessons) => ({ date, off, lessons })
const days = c.swapDays({ dates: [dd('2026-12-25', false, [{ p: 0, cls: '1-1', subject: '수학', group: '' }]), dd(T, false, [{ p: 0, cls: '1-1', subject: '수학', group: '' }, { p: 1, cls: '2-1·2', subject: '미적분', group: 'A' }]), dd('2026-12-29', true, [{ p: 0, cls: '1-1', subject: '수학', group: '' }]), dd('2026-12-30', false, [])] }, T)
ok(days.length === 1 && days[0].lessons.map((l) => l.cls).join('|') === '1-1|' && days[0].lessons[0].period === 1, '교체: 지난 날 · 수업 없는 날은 빼고, 블록 수업은 고를 수 없다')

process.exit(fail)
