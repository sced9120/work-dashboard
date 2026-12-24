/**
 * 물품 품의 목록 → 품목내역 엑셀 (3.9.5~).
 * 학교 회계 시스템에 올리는 양식이라 모양(제목 · 머리글 · 열 너비 · 칸 모양 · 숨은 열)을 그대로 두고 4행부터 줄만 채운다.
 * 라이브러리로 다시 쓰면 칸 모양이 달라질 수 있어, 담아 둔 빈 양식의 시트 XML 에 줄을 끼워 넣는다.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { PumuiLine } from '../../shared/pumui'
import { DEFAULT_UNIT, MAX_ROWS, toCount } from '../../shared/pumui'
import { PUMUI_BLANK_B64 } from './data/pumuiBlank'

const SHEET = 'xl/worksheets/sheet1.xml'
const CORE = 'docProps/core.xml'
const FIRST_ROW = 4

const esc = (s: string): string =>
  s
    // XML 에 쓸 수 없는 제어 문자 · 짝이 없는 대리 문자
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const one = (v: unknown, max: number): string => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const text = (ref: string, style: number, v: string): string =>
  `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
const number = (ref: string, v: number): string => `<c r="${ref}" s="9" t="n"><v>${v}</v></c>`

export function pumuiWorkbook(lines: PumuiLine[]): Uint8Array {
  const rows = lines.slice(0, MAX_ROWS).map((it, i) => {
    const r = FIRST_ROW + i
    const qty = toCount(it.qty)
    const price = toCount(it.price)
    return (
      `<row r="${r}">\n` +
      text(`A${r}`, 6, String(i + 1)) +
      text(`B${r}`, 7, one(it.name, 500)) +
      `<c r="C${r}" s="8"></c>` +
      text(`D${r}`, 7, one(it.spec, 500)) +
      number(`E${r}`, qty) +
      text(`F${r}`, 10, one(it.unit, 20) || DEFAULT_UNIT) +
      number(`G${r}`, price) +
      number(`H${r}`, qty * price) +
      number(`I${r}`, 0) +
      '</row>'
    )
  })
  const files = unzipSync(new Uint8Array(Buffer.from(PUMUI_BLANK_B64, 'base64')))
  // 바꿀 글에 $ 가 들어 있어도 그대로 들어가게 함수로 넣는다
  files[SHEET] = strToU8(
    strFromU8(files[SHEET])
      .replace('</sheetData>', () => `${rows.join('\n')}\n</sheetData>`)
      .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:I${FIRST_ROW - 1 + rows.length}"/>`)
  )
  files[CORE] = strToU8(strFromU8(files[CORE]).replace(/(<dcterms:created[^>]*>)[^<]*/, `$1${new Date().toISOString().slice(0, 19)}Z`))
  return zipSync(files)
}
