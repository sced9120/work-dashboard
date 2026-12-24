// 물품 품의 목록 — 장바구니 글 읽기 · 단가 올림 · 합계 · 저장 전 확인 (빌드 없이). 붙여 넣은 글은 지어낸 것이다.
const { loadShared } = require('./tsload.cjs')
const p = loadShared('pumui')

let fail = 0
const ok = (c, m) => {
  console.log(`${c ? '✓' : '✗'} ${m}`)
  if (!c) fail = 1
}

const PASTE = `전체 선택
로켓배송 상품
무료배송 · 19,800원 이상 주문 가능

가나 색연필 12색
옵션: 혼합, 3개
삭제
한달구매 100+
내일(금) 도착
12,000원
25%
9,000
원

(1개당 1,500원)

2

다라 풀 테이프 & "리필"
옵션: 투명
삭제
5.0
만족했어요 300+
12,000원
17%
10,000
원

(1개당 3,334원)

coupon
상품 선택 시 할인 적용
3

마바 이름표
삭제
내일(금) 도착
4,500원
(1개당 450원)
1

사아 품절 상품
옵션: 파랑
삭제
일시품절

자차 화이트보드 지우개
옵션: 1개
삭제
2,000
원
4
총 상품 가격
25,500원
총 할인
- 5,000원
구매하기 (4)
`
const r = p.parseCart(PASTE)
ok(r.items.length === 4, `품목 4개를 읽는다 (${r.items.length})`)
ok(r.unread.length === 1 && r.unread[0] === '사아 품절 상품', '금액이 없는 품목은 못 읽었다고 알려 준다')
const [a, b, c, d] = r.items
ok(a.name === '가나 색연필 12색' && a.spec === '혼합, 3개' && a.qty === 2 && a.total === 9000, '상품명 · 옵션 · 수량 · 할인된 줄 합계')
ok(b.qty === 3 && b.total === 10000 && p.unitPrice(b) === 3334, '나누어떨어지지 않으면 단가를 올림한다')
ok(c.spec === '' && c.total === 4500 && c.qty === 1, '옵션 · 할인이 없는 품목')
ok(d.total === 2000 && d.qty === 4, '맨 끝 품목이 아래 결제 금액을 자기 값으로 읽지 않는다')
ok(p.parseCart('안녕하세요\n아무 글').items.length === 0, '장바구니가 아니면 빈 목록')
ok(p.parseCart(PASTE.replace(/\n/g, '\r\n')).items.length === 4, '윈도우 줄바꿈도 같다')

const rows = p.rowsFromCart(r.items)
ok(rows.every((x) => x.unit === '개'), "단위 기본값은 '개'")
ok(p.totalOf(rows) === 9000 + 10002 + 4500 + 2000, `합계 ${p.totalOf(rows)}`)
const off = p.roundingOf(rows)
ok(off.diff === 2 && off.rows.length === 1 && off.rows[0].name.startsWith('다라'), '장바구니와의 차이는 올림한 줄에서만')
ok(p.roundingOf(rows.map(({ cart, ...x }) => x)).diff === 0, '손으로 적은 줄은 견주지 않는다')

ok(p.checkRows([]) !== '' && p.checkRows([p.blankRow()]) !== '', '빈 표는 저장하지 않는다')
ok(p.checkRows([...rows, p.blankRow()]) === '', '빈 줄이 섞여 있어도 저장할 수 있다')
ok(/2번 줄.*품명/.test(p.checkRows([rows[0], { ...rows[1], name: ' ' }])), '품명이 빈 줄을 짚는다')
ok(/수량/.test(p.checkRows([{ ...rows[0], qty: 0 }])) && /단가/.test(p.checkRows([{ ...rows[0], price: 0 }])), '수량 · 단가가 빈 줄을 짚는다')
ok(p.toCount('1,234원') === 1234 && p.toCount('') === 0 && p.toCount('-5') === 5 && p.toCount('가') === 0, '숫자 칸 읽기')
ok(p.readRows(JSON.parse(JSON.stringify(rows))).length === 4 && p.readRows({}).length === 0 && p.readRows([null, 3]).length === 0, '저장한 표 다시 읽기 · 망가진 값')

process.exit(fail)
