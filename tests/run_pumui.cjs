// 물품 품의 목록 → 품목내역 엑셀 (pumui:save) — 양식의 모양이 그대로인지, 값이 제자리에 들어갔는지
const path = require('path')
const fs = require('fs')
const ExcelJS = require('exceljs')
const { unzipSync, strFromU8 } = require('fflate')
const { handlers, next, USER_DATA } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)
global.fetch = async () => { fails++; console.log('  ✗ 인터넷을 부르면 안 됨'); throw new Error('no') }

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('pumui:save'); i++) await new Promise((r) => setTimeout(r, 50))
  const lines = [
    { name: '가나 색연필 <12색> & "리필" $& 묶음', spec: '혼합, 3개', qty: 2, unit: '개', price: 4500 },
    { name: '다라 테이프\u0007', spec: '', qty: 3, unit: '', price: 3334 },
    { name: '배송비', spec: '', qty: 1, unit: '건', price: 3000 }
  ]
  ok((await call('pumui:save', [])).ok === false, '빈 목록은 저장하지 않음')
  ok((await call('pumui:save', lines)).message === '취소했습니다.', '저장 창에서 취소')
  const file = path.join(USER_DATA, '품목내역.xlsx')
  next.save.push(file)
  const r = await call('pumui:save', lines)
  ok(r.ok && r.path === file && fs.existsSync(file), '저장')

  const zip = unzipSync(new Uint8Array(fs.readFileSync(file)))
  ok(Object.keys(zip).length === 11 && !!zip['xl/styles.xml'] && !!zip['xl/drawings/drawing1.xml'], '양식의 부품 11개가 그대로')
  const xml = strFromU8(zip['xl/worksheets/sheet1.xml'])
  ok(xml.includes('<dimension ref="A1:I6"/>') && (xml.match(/<row /g) || []).length === 6, '표 범위 · 줄 수')
  ok((xml.match(/<row r="4">[\s\S]*?<\/row>/)[0].match(/ s="\d+"/g) || []).join('') === ' s="6" s="7" s="8" s="7" s="9" s="10" s="9" s="9" s="9"', '칸 모양 번호가 양식과 같음')

  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(file)
  const ws = wb.getWorksheet('Sheet1')
  ok(ws.getCell('A1').value === '품목내역' && ws.getCell('A1').isMerged, '제목 줄')
  ok(['순번', '* 내용', 'S2B물품번호', '규격', '수량', '단위', '예상단가', '* 예상금액', '수수료'].every((h, i) => ws.getRow(3).getCell(i + 1).value === h), '머리글 9칸')
  const row = (n) => Array.from({ length: 9 }, (_, i) => ws.getRow(n).getCell(i + 1).value)
  ok(JSON.stringify(row(4)) === JSON.stringify(['1', lines[0].name, null, '혼합, 3개', 2, '개', 4500, 9000, 0]), '첫 줄 — 특수 문자 그대로 · 수량 · 금액은 숫자')
  ok(row(5)[1] === '다라 테이프' && row(5)[5] === '개' && row(5)[7] === 10002, '제어 문자 빼기 · 단위가 비면 개 · 금액 = 수량 × 단가')
  ok(row(6)[1] === '배송비' && row(6)[5] === '건', '직접 적은 줄')
  ok(ws.rowCount === 6, '양식의 보기 줄이 남지 않음')
  ok(ws.getColumn(2).width > 60 && ws.getCell('E4').numFmt.startsWith('#,##0'), '열 너비 · 숫자 서식')
  console.log(fails ? `실패 ${fails}` : '모두 통과')
  process.exit(fails ? 1 : 0)
})()
