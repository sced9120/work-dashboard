// AI 문서 작업실 — 빌드된 앱의 IPC 로 (studio:add · draft · build · save · visual). AI 는 가로채 가짜로 답하고, 한글은 켜지 않는다.
process.env.ORBIT_NO_HANCOM = '1'
const path = require('path')
const fs = require('fs')
const zlib = require('zlib')
const AdmZip = require(path.join(__dirname, '../node_modules/adm-zip'))
const { handlers, next, USER_DATA, calls } = global.__it

let fails = 0
const ok = (c, m) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fails++ }
const call = (ch, ...args) => handlers.get(ch)({}, ...args)

/** 가로 3 · 세로 2 짜리 PNG */
function png(w, h) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const log = []
const SPEC1 = ['제목: 가나다 출입관리 계획', '부제: ○○고등학교', '# 목적', '가. 기존 줄', '1) 담당 연락처1, 교무실 055-123-4567', '# 근거', '가. 지침 제3조'].join('\n')
const SPEC2 = ['# 추진 내용', '표 첫열', '| 구분 | 내용 |', '|---|---|', '| 등교 | 개방 |', '| ^ | 지정문 |', '흐름: 예약 > 확인 > 출입', '그림: 포스터', '서명: ○○고등학교장'].join('\n')
function reply(body) {
  if (body.includes('차례를 세워')) return '제목: 가나다 출입관리 계획\n# 목적 — 왜\n# 근거 — 지침\n# 추진 내용 — 표\n# 역할 — 분담\n붙임 계획: 없음'
  if (body.includes('이번에 쓸 부분')) return body.includes('# 목적\\n# 근거\\n# 추진 내용') ? '```\n' + SPEC1 + '\n```' : SPEC2
  if (body.includes('하나하나 맞춰')) return '## 검사\n- 근거에 없는 날짜 하나\n## 물을 것\n- 행정실 번호\n## 고칠 줄\n원래: 가. 기존 줄\n고침: 가. 고친 줄\n원래: 없는 줄\n고침: x'
  return '알 수 없음'
}
global.fetch = async (url, opts = {}) => {
  const body = opts.body ? String(opts.body) : ''
  log.push({ url: String(url), body })
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply(body) } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

;(async () => {
  require(path.join(__dirname, '../out/main/index.js'))
  for (let i = 0; i < 100 && !handlers.has('studio:draft'); i++) await new Promise((r) => setTimeout(r, 50))
  ok(['studio:list', 'studio:add', 'studio:remove', 'studio:draft', 'studio:build', 'studio:visual', 'studio:save', 'studio:cancel'].every((h) => handlers.has(h)), 'studio:* 처리기가 있음')
  const s = await call('local:load')
  await call('local:save', { ...s, provider: 'exaone', exaone_key: 'TEST-EXAONE', gemini_key: '', openai_key: '', claude_key: '' })

  console.log('1. 자료 넣기')
  const dir = fs.mkdtempSync(path.join(USER_DATA, 'src-'))
  const txt = path.join(dir, '지침.txt')
  fs.writeFileSync(txt, '외부인 출입 지침\n담당자 휴대전화 010-1234-5678 로 연락\n교무실 055-123-4567\n제3조 출입증 패용', 'utf8')
  const pic = path.join(dir, '포스터.png')
  fs.writeFileSync(pic, png(3, 2))
  const empty = path.join(dir, '빈.txt')
  fs.writeFileSync(empty, '', 'utf8')
  next.open.push([txt, pic, empty])
  const add = await call('studio:add', false)
  ok(add.added.length === 2 && add.added[0].kind === 'text' && add.added[1].kind === 'image', `자료 · 그림 넣음: ${add.added.map((a) => a.kind)}`)
  ok(add.errors.length === 1 && add.errors[0].includes('빈.txt'), `글이 없는 파일은 알림: ${add.errors}`)
  next.open.push([txt])
  const badForm = await call('studio:add', true)
  ok(badForm.added.length === 0 && badForm.errors[0].includes('한글 파일'), '서식은 한글 파일만')
  ok((await call('studio:list')).length === 2, '목록 2개')

  console.log('\n2. 설계도 짜기')
  calls.sent.length = 0
  const r = await call('studio:draft', { req: { ask: '가나다 출입관리 계획', sendImages: false, scanImages: [] }, model: { provider: 'exaone', model: 'k-exaone_v2.5' } })
  ok(r.ok, `성공: ${r.error || ''}`)
  ok(log.length === 4, `차례 1 · 쓰기 2 · 검사 1 = 4번 물음: ${log.length}`)
  const sentAll = log.map((l) => l.body).join('\n')
  ok(!sentAll.includes('010-1234-5678'), '휴대전화는 가려서 보냄')
  ok(sentAll.includes('연락처1') && sentAll.includes('055-123-4567'), '가명으로 바꾸고, 기관 전화는 그대로')
  ok(r.spec.includes('010-1234-5678') && !r.spec.includes('연락처1'), '돌아온 설계도에서 가명을 되돌림')
  ok(r.spec.includes('가. 고친 줄') && !r.spec.includes('가. 기존 줄'), '검사의 고칠 줄을 적용')
  ok(r.notes.some((n) => n.includes('찾지 못해')), '못 찾은 고칠 줄은 알림')
  ok(r.spec.startsWith('제목: 가나다 출입관리 계획') && r.spec.includes('# 추진 내용') && !r.spec.includes('```'), '나눠 쓴 것을 이어 붙이고 ``` 는 뺌')
  ok(r.findings.includes('날짜') && r.questions.includes('행정실'), '검사 · 물을 것')
  ok(calls.sent.some((c) => c.ch === 'studio:progress'), '진행 소식을 화면에 보냄')
  const empt = await call('studio:draft', { req: { ask: '  ', sendImages: false, scanImages: [] } })
  ok(!empt.ok && empt.error.includes('적어'), '요청이 비면 오류')

  console.log('\n3. 한글로 짜기 (한글 없이)')
  const b = await call('studio:build', r.spec)
  ok(b.ok && b.formats.join() === 'hwpx' && !b.pdf, `hwpx 만, 미리보기 없음: ${b.formats}`)
  ok(b.notes.some((n) => n.includes('한글')), `한글이 없다는 알림: ${b.notes}`)
  ok(!(await call('studio:save', 'hwp')).ok, 'hwp 저장은 안 됨(한글이 있어야)')
  const out = path.join(USER_DATA, 'studio.hwpx')
  next.save.push(out)
  const sv = await call('studio:save', 'hwpx')
  ok(sv.ok && sv.path === out && fs.existsSync(out), `저장함: ${sv.message}`)
  const zip = new AdmZip(out)
  const names = zip.getEntries().map((e) => e.entryName)
  ok(names[0] === 'mimetype' && zip.readAsText('mimetype') === 'application/hwp+zip', '첫 항목 mimetype')
  ok(names.some((n) => /^BinData\/image1\.png$/.test(n)), `그림이 들어감: ${names.filter((n) => n.startsWith('BinData'))}`)
  const sec = zip.readAsText('Contents/section0.xml')
  ok(sec.includes('가나다 출입관리 계획') && sec.includes('010-1234-5678') && sec.includes('고친 줄'), '본문 글')
  ok((sec.match(/<hp:tbl[\s>]/g) || []).length >= 4, '제목 상자 · 번호 제목 · 표 · 흐름도가 표로')
  ok(/rowSpan="2"/.test(sec), '^ 로 합친 칸(rowSpan 2)')
  ok(zip.readAsText('Contents/content.hpf').includes('BinData/image1.png'), '목록(content.hpf)에 그림')
  ok(/<hp:pageNum /.test(sec), '쪽 번호')

  const withForm = await call('studio:build', r.spec + '\n쪽나눔\n서식: 없는 서식')
  ok(withForm.ok && withForm.notes.some((n) => n.includes('없는 서식')), '없는 서식은 알림')
  const emptyB = await call('studio:build', '  ')
  ok(!emptyB.ok, '빈 설계도는 오류')

  console.log('\n4. 눈으로 보기')
  const v = await call('studio:visual', { spec: r.spec, pages: [{ mime: 'image/jpeg', data: 'AA==' }], model: { provider: 'exaone', model: 'k-exaone_v2.5' } })
  ok(!v.ok && v.error.includes('그림'), 'K-EXAONE 은 그림을 못 읽는다고 알림')

  console.log('\n5. 빼기')
  await call('studio:remove', add.added[1].id)
  ok((await call('studio:list')).length === 1, '그림을 뺌')

  console.log(fails ? `\n✗ ${fails}개 실패` : '\n✓ 모두 통과')
  process.exit(fails ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
