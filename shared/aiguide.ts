/**
 * AI 설정 첫 안내 창의 글 (3.9.16~). 화면은 src/components/AiIntro.tsx.
 * 서비스마다 오르빗 기능 가운데 되는 것 · 안 되는 것, 구독 로그인과 API 키의 차이. 구독 안내 창(SubGuide)의 되는 일 · 안 되는 일과 맞춘다.
 */

export type Mark = 'yes' | 'part' | 'no'

export interface AiCell {
  mark: Mark
  /** 짧은 덧붙임 */
  note?: string
}

export interface AiRow {
  feature: string
  /** 어느 화면인지 */
  where?: string
  gemini: AiCell
  openai: AiCell
  claude: AiCell
  api: AiCell
}

export const AI_COLUMNS = [
  { key: 'gemini', label: 'Gemini 구독' },
  { key: 'openai', label: 'ChatGPT 구독' },
  { key: 'claude', label: 'Claude 구독' },
  { key: 'api', label: 'API 키' }
] as const

const Y: AiCell = { mark: 'yes' }
const sub3 = (c: AiCell): Pick<AiRow, 'gemini' | 'openai' | 'claude'> => ({ gemini: c, openai: c, claude: c })

export const AI_ROWS: AiRow[] = [
  { feature: '글로 묻는 일', where: '업무 도우미 · 공문 정리 · 학교 문서 · 세특 초안 · 발표자료', ...sub3(Y), api: Y },
  { feature: '인터넷 검색', where: '업무 도우미', ...sub3(Y), api: { mark: 'yes', note: '회사에 따라 검색 요금이 따로' } },
  {
    feature: '사진 · 스캔 PDF 읽기',
    where: '문서 스캔 · 폴더째 정리 · 세특 가져오기 · 도우미에 사진 올리기',
    gemini: { mark: 'yes', note: 'PDF 그대로' },
    openai: { mark: 'yes', note: 'PDF 는 쪽 그림으로 · 한 번에 20장' },
    claude: { mark: 'yes', note: 'PDF 는 쪽 그림으로 · 한 번에 20장' },
    api: Y
  },
  { feature: 'HEIC 사진(아이폰)', ...sub3({ mark: 'no', note: 'JPG 로 바꿔 올리기' }), api: { mark: 'part', note: 'Gemini 키만' } },
  { feature: '여러 건 함께 읽기', where: '폴더째 정리 · 긴 스캔', ...sub3({ mark: 'part', note: '한 번에 하나씩, 더 느림' }), api: { mark: 'yes', note: '여럿 함께' } },
  { feature: '자동 모델 고르기', ...sub3({ mark: 'no' }), api: Y },
  { feature: 'K-EXAONE', ...sub3({ mark: 'no' }), api: { mark: 'yes', note: 'EXAONE 키' } },
  {
    feature: '이 PC 에 남는 사본',
    gemini: { mark: 'part', note: '남음 · 오르빗에서 비우기' },
    openai: { mark: 'yes', note: '남기지 않음' },
    claude: { mark: 'yes', note: '남기지 않음' },
    api: { mark: 'yes', note: '남기지 않음' }
  }
]

export const MARK_TEXT: Record<Mark, string> = { yes: '○', part: '△', no: '✕' }
export const MARK_LABEL: Record<Mark, string> = { yes: '됨', part: '일부', no: '안 됨' }

/** 구독 로그인과 API 키의 차이 — [무엇을 보나, 구독 로그인, API 키] */
export const AI_DIFF: [string, string, string][] = [
  ['준비', '회사의 공식 프로그램(Codex · Claude Code · Antigravity)을 설치하고 로그인', '회사 누리집에서 키를 받아 붙여 넣기'],
  ['비용', '내고 있는 구독료 안에서 씀. 더 내지 않음', '쓴 만큼 요금. 결제 한도를 정해 둘 수 있음'],
  ['한도', '구독의 사용 한도(몇 시간 · 일주일)를 그대로 따름', '결제 한도 안에서'],
  ['속도', '키보다 느리고, 한 번에 하나씩 읽음', '빠르고, 여러 건을 함께 읽음'],
  ['계정', 'Gemini 구독은 개인 구글 계정만(학교 계정은 안 됨)', '학교 · 교육청 지침을 먼저 확인'],
  ['사본', 'Gemini 프로그램은 보낸 사진 · PDF 사본을 이 PC 에 남김. 오르빗에서 비울 수 있음', '이 PC 에 남지 않음']
]

export const AI_BOTH_NOTE = '둘 다 있으면 문서 스캔 · 폴더째 정리는 API 키를 먼저 씁니다. 글로 묻는 일은 모델 고르개에서 고른 대로 갑니다.'
