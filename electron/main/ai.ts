import { isCustom } from '../../shared/docforms'
import type { DocForm } from '../../shared/docforms'
import type {
  AiFeature,
  AliasPair,
  AnalyzeResult,
  ChatTurn,
  DocDraftResult,
  DocKind,
  FormSketch,
  LocalSettings,
  ModelChoice,
  Provider,
  TaskDraft,
  Template
} from '../../shared/types'
import { findIdNumbers, findNameCandidates, forceMask, maskText, scrubPersonal } from './anonymize'
import { VEIL_NOTE, chatVeil, openVeil, scout, type Veil } from './veil'
import type { WorkStep } from '../../shared/steps'
import { actionGuide, docGuide } from '../../shared/agent'
import { flowGuide } from '../../shared/flowspec'
import type { ComposeResult, ComposeReview, DocItem } from '../../shared/hwpform'
import { checkAgainstForm, findingLine, findingsText, parseInspection, type FormPara } from '../../shared/hwpfit'
import { parseComposed } from '../../shared/hwpform'
import { frameOutline, readFrame } from './hwpgen'
import type { Deck } from '../../shared/slides'
import { normalizeDeck } from '../../shared/slides'
import { httpFetch } from './http'
import { AUTO_MODELS, DEFAULT_MODELS, isAutoModel } from '../../shared/types'
import { OPENAI_FALLBACK, GPT_CHEAP, autoLabel, decideGemini, decideOpenaiLocal, parseRoute, routeFromParsed, routerInput, routerPrompt, scoreTurns } from '../../shared/autoroute'
import type { Effort, OpenaiRoute, ScoreMeta, ThinkingLevel } from '../../shared/autoroute'
import { geminiModeOf, isModernGemini } from '../../shared/gemini'
import { claudeTakesTemperature } from '../../shared/claude'
import { WEB_ON, addQuery, addSource, applyCites, newWebCollect, pointToIndex, takeGrounding, webOff } from '../../shared/websearch'
import type { WebCollect, WebInfo } from '../../shared/websearch'
import { EXAONE_NO_LIST, VERTEX_NO_LIST, listRequestFor, parseModelList } from '../../shared/modelList'
import { geminiCredential, geminiFetch, geminiMissingText, vertexErrorText } from './vertex'
import { runSub } from './subscription'
import type { SubTurn } from './subscription'
import { SUB_FILE_TYPES, SUB_INFO, defaultModelOf, fitChoice, isSubProvider, savedChoice, subOn, subPdfAsImages, subTakesFiles } from '../../shared/subscription'
import { SETEUK_CHAT_KNOWLEDGE, wantsSeteukKnowledge } from '../../shared/seteukKnowledge'
import { readSse } from './sse'
import type { ChatSendTurn, ChatStreamReply, ChatStreamRequest } from '../../shared/chat'
import { askedOf, pickPassages } from '../../shared/passages'
import { CHAT_IMAGE_TYPES, CHAT_MAX_BINARY, CHAT_MAX_FILE, CHAT_MAX_TEXT } from '../../shared/chat'
import fs from 'node:fs'
import { formatGianmun, gianmunPrompt, type GianmunRef } from '../../shared/gianmun'
import { DRAFT, GUIDE, draftFromAi, whenOf } from '../../shared/gongmun'
import { renderSteps } from '../../shared/work'

/** 한 번에 모델에 보내는 글자 수. 긴 매뉴얼은 여러 번 나눠 보낸다. */
const CHUNK_SIZE = 28000
const MAX_CHUNKS = 8

/** 나눠 보낼 토막들. 한도를 넘은 뒤쪽은 빠지므로, 부르는 쪽이 담긴 길이를 재어 알린다 */
function chunk(text: string): string[] {
  if (text.length <= CHUNK_SIZE) return [text]
  const out: string[] = []
  let pos = 0
  while (pos < text.length && out.length < MAX_CHUNKS) {
    let end = Math.min(pos + CHUNK_SIZE, text.length)
    if (end < text.length) {
      // 되도록 문단 경계에서 자른다.
      const br = text.lastIndexOf('\n', end)
      if (br > pos + CHUNK_SIZE * 0.6) end = br
    }
    out.push(text.slice(pos, end))
    pos = end
  }
  return out
}

/** 지시문에 실어 보내는 업무분장의 최대 길이 */
const ROSTER_BUDGET = 4000

/**
 * 공문 한 건을 업무 한 건으로 정리하라는 지시문.
 *
 * 공문은 보통 본문 하나에 붙임 몇 개로 이루어지고, 그 전체가 하나의 일이다.
 * 예전에는 길라잡이와 같은 지시문을 써서 붙임마다 업무를 하나씩 뽑았고,
 * 공문 한 건에서 수십 건이 쏟아져 로드맵이 어지러워졌다.
 *
 * 도교육청 공문은 학교와 교육지원청에 한꺼번에 내려오는 일이 흔하다.
 * 그러면 한 공문 안에 제출처도 기한도 다른 두 벌의 지시가 들어 있고,
 * 붙임도 학교용과 지원청용이 섞인다. 우리 학교가 할 일만 남기지 않으면
 * 남의 기관 일과 참고 자료까지 업무가 되어 버린다.
 */
function noticePrompt(
  jobTitle: string,
  schoolName: string,
  filename: string,
  body: string,
  part: string
): string {
  const who = schoolName ? `'${schoolName}'` : '우리 학교'

  return `당신은 대한민국 학교 행정 업무를 잘 아는 실무자입니다.
이 문서는 ${who} 의 '${jobTitle}' 담당자에게 온 공문 한 건입니다.

**공문 한 건은 업무 한 건입니다. 업무를 하나만 적으세요.**
공문 안에 붙임이나 세부 항목이 여러 개 있어도 나누지 마세요.
그것들은 따로 떨어진 일이 아니라 이 한 업무를 하는 차례이므로 "단계" 에 넣습니다.

문서가 이렇게 나뉘어 올 수 있습니다.

    === 본문: … ===
    === 첨부: … ===
    === 프로그램이 못 읽은 붙임 (이름만 압니다) ===

모두 **한 공문**입니다. 제목과 기한은 **본문**에서 찾고, 첨부는 그 업무를 하는 데
필요한 서식·명단·안내이므로 "단계" 와 "포인트" 를 채우는 데 쓰세요.

**"못 읽은 붙임"** 은 글을 열지 못해 이름만 아는 것입니다. 그래도 우리가 채워 낼
서식일 때가 많으므로 **단계의 "서식" 에 그 이름을 그대로 적으세요.** 다만 그 안에 무엇이
들었는지는 모르니 **내용을 지어내지 마세요.** ("「…」 서식을 채워 …에 제출한다" 까지만)

**${who} 가 할 일만 적으세요.** 이 공문은 여러 기관에 함께 보낸 것일 수 있습니다.
- 제출처·제출방법·기한이 표로 나뉘어 있으면 **학교 줄만** 보세요.
  교육지원청·교육청 줄의 기한을 우리 기한으로 적지 마세요.
- 붙임 이름에 (지원청)·(지역청)·(교육청) 이 붙은 것은 **우리가 낼 서식이 아닙니다.**
  (학교)·(학교 제출용) 이 붙은 붙임이 우리가 채울 서식입니다.
- 담당자 연락처 표나 (참고) 자료는 업무가 아닙니다. 필요하면 "포인트" 에 한 줄로만 적으세요.
- 그래서 이 업무의 알맹이는 보통 **"어느 서식을, 어디에, 언제까지, 어떻게 내는가"** 입니다.

칸마다 이렇게 적습니다:
- 제목 — 공문의 제목을 그대로 씁니다. 제목이 없으면 무슨 일인지 한 줄로 적습니다.
- 마감 — **학교의** 제출 기한입니다. "날짜" 와 그 날짜가 적힌 문서의 문장("근거")을 함께 적습니다.
- 본문 — ${who} 가 무엇을 해야 하는지를 원문의 말로 적습니다. 과하게 요약하지 마세요.
- 단계 — 담당자가 그대로 따라 할 수 있게 할 일을 차례대로 3~8개로 나눕니다.
  "할일" 은 한 줄(40자 안팎)로, 번호 없이 적습니다. **어디에, 어떻게** 내는지가 들어가야 합니다.
  "서식" 에는 그 단계에서 쓰는 붙임 이름을 문서에 적힌 그대로 적습니다. 없으면 빈 문자열입니다.
  제목을 말만 바꿔 두 번 적는 것은 단계가 아닙니다.
- 붙임 — 문서에 적힌 붙임 이름을 그대로 모두 적습니다.
- 포인트 — 기한, 제출처, 제출 방법, 놓치면 안 되는 것을 짧게 적습니다.
${DATE_RULE}

규칙:
- 반드시 아래 JSON 형식만 출력합니다. 설명 문장이나 코드블록 표시를 붙이지 마세요.
- 문서에 없는 내용을 지어내지 마세요. 근거가 없으면 빈 문자열로 둡니다.

JSON 형식:
${TASK_JSON}

파일명: ${filename}${part}

문서 내용:
${body}`
}

/** 날짜는 프로그램이 문서와 다시 맞춰 본다(shared/gongmun.ts draftFromAi) — 근거 문장이 있어야 화면에 보여 줄 수 있다 */
const DATE_RULE = `
날짜 규칙:
- 날짜는 YYYY-MM-DD 로 적습니다. 기간이면 끝나는 날을 적습니다.
- **문서에 적힌 날짜만** 적으세요. 문서에 없으면 빈 문자열로 둡니다. 짐작하거나 거꾸로 셈해서 채우지 마세요.
- "근거" 에는 그 날짜가 적힌 문장을 문서에서 **글자 그대로** 옮깁니다. 날짜가 없으면 빈 문자열입니다.
- 연도가 안 적혀 있으면 문서의 시행일과 학년도(3월~이듬해 2월)를 보고 정합니다.`

const TASK_JSON = `{"task":{"제목":"","마감":{"날짜":"","근거":""},"본문":"","단계":[{"할일":"","날짜":"","근거":"","서식":""}],"붙임":[""],"포인트":""}}`

/**
 * 우리 학교가 쓴 기안문 · 계획서를 업무 한 건으로 (3.9.7~).
 * 받은 공문과 달리 '무엇을 내라' 가 아니라 '무엇을 언제 하겠다' 가 적혀 있다 — 추진 일정이 곧 단계다.
 */
function planPrompt(jobTitle: string, schoolName: string, filename: string, body: string, part: string): string {
  const who = schoolName ? `'${schoolName}'` : '우리 학교'
  return `당신은 대한민국 학교 행정 업무를 잘 아는 실무자입니다.
이 문서는 ${who} 의 '${jobTitle}' 담당자가 직접 쓴 기안문이나 계획서입니다. 받은 공문이 아닙니다.
이 계획을 실제로 해 나갈 수 있게 **업무 하나**와 그 단계로 정리해 주세요. 업무를 여러 개로 나누지 마세요.

문서가 "=== 본문: … ===", "=== 첨부: … ===" 로 나뉘어 있으면 모두 한 문서입니다. 계획의 알맹이는 첨부에 있을 때가 많습니다.
"못 읽은 붙임" 은 이름만 아는 것이니 내용을 지어내지 마세요.

칸마다 이렇게 적습니다:
- 제목 — 기안문이나 계획서의 제목을 그대로 씁니다.
- 마감 — 이 일을 끝내야 하는 날이 문서에 적혀 있으면(결과 보고 · 정산 · 제출 기한 등) "날짜" 와 그 문장("근거")을 적습니다. 없으면 둘 다 빈 문자열입니다.
- 본문 — 목적 · 대상 · 장소 · 예산처럼 일을 하며 다시 볼 내용을 원문의 말로 적습니다.
- 단계 — **추진 일정 · 세부 계획에 적힌 일**을 차례대로 적습니다. 준비(안내 · 신청 · 품의) → 진행 → 정산 · 결과 보고.
  "할일" 은 한 줄(40자 안팎)로 번호 없이, "서식" 에는 그 단계에서 쓰는 붙임 이름을 적습니다.
  문서에 없는 단계를 지어 넣지 마세요.
- 붙임 — 문서에 적힌 붙임 이름을 그대로 모두 적습니다.
- 포인트 — 예산 과목 · 인원 · 안전처럼 놓치면 안 되는 것을 짧게 적습니다.
${DATE_RULE}

규칙:
- 반드시 아래 JSON 형식만 출력합니다. 설명 문장이나 코드블록 표시를 붙이지 마세요.
- 문서에 없는 내용을 지어내지 마세요. 근거가 없으면 빈 문자열로 둡니다.

JSON 형식:
${TASK_JSON}

파일명: ${filename}${part}

문서 내용:
${body}`
}

/**
 * 길라잡이·매뉴얼에서 업무를 모두 뽑으라는 지시문.
 *
 * 길라잡이에는 부서 전체의 일이 실려 있어, 그대로 다 등록하면
 * 내가 맡지도 않은 일까지 로드맵에 쌓인다. 그래서 업무분장을 함께 보내
 * 내 일인지 아닌지를 함께 매기게 하고, 화면에서 그것만 골라 두게 한다.
 */
function guidePrompt(
  jobTitle: string,
  roster: string,
  filename: string,
  body: string,
  part: string
): string {
  const mineRule = roster.trim()
    ? `
아래가 이 담당자의 업무분장입니다. 뽑아낸 업무마다 이 분장에 드는지 가려 주세요.

- "내업무" — 분장에 그대로 적혀 있거나, 이름만 다를 뿐 같은 일이면 true
- 다른 부서나 다른 담당자가 맡는 일이면 false 로 하고,
  "담당" 에 문서가 적어 둔 부서나 담당을 적습니다
- 헷갈리면 true 로 두세요. 마지막에 고르는 것은 사람이 합니다.

--- 업무분장 ---
${roster.trim().slice(0, ROSTER_BUDGET)}
--- 업무분장 끝 ---
`
    : `
업무분장을 적어 두지 않았으므로 "내업무" 는 모두 true, "담당" 은 빈 문자열로 두세요.
`

  return `당신은 대한민국 학교 행정 업무를 잘 아는 실무자입니다.
이 문서는 '${jobTitle}' 담당자의 업무 길라잡이(매뉴얼)입니다.
문서에 나오는 개별 업무를 빠짐없이 모두 뽑아 주세요.
시기는 문서 내용을 근거로 "3월 1주", "학기 초", "수시" 같은 형태로 적습니다.
${mineRule}
규칙:
- 반드시 아래 JSON 형식만 출력합니다. 설명 문장이나 코드블록 표시를 붙이지 마세요.
- 문서에 없는 내용을 지어내지 마세요. 근거가 없으면 빈 문자열로 둡니다.
- "본문"에는 원문 내용을 최대한 살려 적습니다. 과하게 요약하지 마세요.
- 업무가 하나도 없으면 tasks를 빈 배열로 둡니다.

JSON 형식:
{"tasks":[{"제목":"","시기_표시":"","시기_원본":"","본문":"","절차":"","포인트":"","담당":"","내업무":true}]}

파일명: ${filename}${part}

문서 내용:
${body}`
}

function buildPrompt(
  jobTitle: string,
  schoolName: string,
  roster: string,
  filename: string,
  body: string,
  kind: DocKind,
  part: string
): string {
  if (kind === GUIDE) return guidePrompt(jobTitle, roster, filename, body, part)
  return kind === DRAFT ? planPrompt(jobTitle, schoolName, filename, body, part) : noticePrompt(jobTitle, schoolName, filename, body, part)
}

interface RawTask {
  제목?: unknown
  시기_표시?: unknown
  시기_원본?: unknown
  본문?: unknown
  절차?: unknown
  포인트?: unknown
  담당?: unknown
  내업무?: unknown
}

function str(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (v === null || v === undefined) return ''
  return String(v)
}

function ymdToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 모델이 true 를 "true"·"예" 처럼 글자로 보내오기도 한다. */
function bool(v: unknown, dflt: boolean): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase()
    if (['true', 'yes', 'y', '예', '맞음', '내업무'].includes(t)) return true
    if (['false', 'no', 'n', '아니오', '아니요', '아님'].includes(t)) return false
  }
  return dflt
}

/** whole 은 AI 에 보낸 문서 전체 — 답에 적힌 날짜를 여기서 찾아 맞춰 본다 */
function parseTasks(raw: string, filename: string, kind: DocKind, whole: string): TaskDraft[] {
  const cleaned = raw
    .replace(/^\s*```(?:json)?/i, '')
    .replace(/```\s*$/, '')
    .trim()

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    // 앞뒤에 말을 붙여 보낸 경우 중괄호 범위만 잘라 다시 시도한다.
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start < 0 || end <= start) throw new Error('AI 응답을 해석하지 못했습니다.')
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  }

  // 길라잡이는 여럿({"tasks":[…]}), 공문은 하나({"task":{…}}) 로 받는다.
  const box = parsed as { tasks?: unknown; task?: unknown }
  const list = Array.isArray(box.tasks)
    ? box.tasks
    : box.task && typeof box.task === 'object'
      ? [box.task]
      : null
  if (!list) throw new Error('AI 응답에 업무 목록이 없습니다.')

  // 공문 한 건은 업무 한 건이므로, 제목을 못 뽑았다고 버리면 그 공문이 통째로 빠진다.
  // 그럴 때는 파일 이름을 제목으로 쓴다.
  const fallback = kind !== GUIDE ? filename.replace(/\.[^.]+$/, '') : '(제목 없음)'

  return list
    .map((item): TaskDraft => {
      const t = item as RawTask
      // 분장을 안 적었으면 모델이 "내업무" 를 빼고 보낼 수 있다. 그때는 내 일로 본다.
      const mine = bool(t.내업무, true)
      const one = kind === GUIDE ? null : draftFromAi(item as Record<string, unknown>, str(t.절차), whole, ymdToday())
      const flow = one?.steps ? renderSteps(one.steps) : str(t.절차)
      return {
        title: str(t.제목) || fallback,
        // 공문은 시기도 문서에서 확인된 날짜로만 적는다
        task_date_display: one ? whenOf(one.due, one.steps) : str(t.시기_표시) || '수시',
        task_date_raw: one ? (one.due_source ?? '') : str(t.시기_원본),
        ...(one ? { ...one, kind } : {}),
        workflow: flow,
        draft_full: str(t.본문),
        key_points: str(t.포인트),
        filename,
        owner: str(t.담당),
        mine,
        // 내 분장 밖의 일은 꺼 둔 채로 보여 준다. 켜는 것은 사람이 한다.
        selected: mine
      }
    })
    .filter((t) => t.title !== '(제목 없음)' || t.draft_full.length > 0)
}

/**
 * 공문 하나에서 나온 조각들을 업무 한 건으로 합친다.
 *
 * 긴 공문은 여러 번 나눠 보내므로 조각마다 업무가 하나씩 돌아온다.
 * 공문 한 건은 업무 한 건이므로 뒤 조각의 내용을 앞 업무에 이어 붙인다.
 */
function mergeToOne(drafts: TaskDraft[]): TaskDraft[] {
  if (drafts.length <= 1) return drafts

  const join = (a: string, b: string): string => [a, b].filter(Boolean).join('\n\n')
  const out = { ...drafts[0] }
  for (const d of drafts.slice(1)) {
    out.draft_full = join(out.draft_full, d.draft_full)
    out.workflow = join(out.workflow, d.workflow)
    out.key_points = join(out.key_points, d.key_points)
    if (!out.task_date_raw) out.task_date_raw = d.task_date_raw
    if (out.steps) out.steps = [...out.steps, ...(d.steps ?? []).filter((s) => !out.steps!.some((x) => x.title === s.title))]
    if (out.attachments) out.attachments = [...new Set([...out.attachments, ...(d.attachments ?? [])])]
    if (!out.due && d.due) Object.assign(out, { due: d.due, due_source: d.due_source, due_check: d.due_check })
    // 앞 조각에서 기한을 못 찾았으면 뒤 조각이 찾은 것을 쓴다.
    if (out.task_date_display === '수시' && d.task_date_display !== '수시') {
      out.task_date_display = d.task_date_display
    }
  }
  return [out]
}

/**
 * 한 번에 받을 답의 최대 토큰 수. Claude 는 이 값을 반드시 요구한다.
 * 회의록처럼 긴 글을 양식 칸에 옮겨 담으면 4096 으로는 답이 잘린다.
 */
const MAX_OUTPUT_TOKENS = 8192

/**
 * JSON 모드일 때 시스템 지시에 "json" 이라는 낱말이 반드시 들어가게 만든다.
 * OpenAI 는 response_format=json_object 를 쓰면서 메시지 어디에도 'json' 이
 * 없으면 400 으로 거절한다. (Gemini·Claude 는 이 제약이 없지만 지시가 있어도 무해하다.)
 */
function jsonSystem(system: string): string {
  const rule = '반드시 유효한 JSON(json) 객체 하나만 출력하세요. 설명이나 코드블록 표시를 붙이지 마세요.'
  return system ? `${system}\n\n${rule}` : rule
}

/**
 * temperature 파라미터를 거부하는 모델들. 세 부류:
 * 1) 정적 판단: o1·o3·o4 계열, gpt-5.x 등 추론 모델은 애초에 안 받는다.
 * 2) 동적 학습: 그 밖의 모델에서 400 이 나면 이 세트에 넣고 이후 요청부터 뺀다.
 * 프로세스 안에서만 기억한다(간단하고, 잘못 학습돼도 재시작이면 초기화된다).
 */
const openaiNoTemperature = new Set<string>()
/** reasoning_effort 를 거절한 모델들 (자동 모델이 붙이는 값 — 400 이 나면 빼고 다시 보내고, 이후 요청부터 뺀다) */
const openaiNoEffort = new Set<string>()
/** thinkingConfig(thinkingLevel) 를 거절한 Gemini 모델들 — 같은 방식 */
const geminiNoThinking = new Set<string>()
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions'
/** 인터넷 검색은 이 주소에서만 된다 */
const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses'

/**
 * OpenAI 요청 한 번. 모르던 거절(400)은 그 항목(temperature · reasoning_effort)만 빼고 한 번씩 다시 보낸다.
 * 다른 까닭의 400 은 안내 글로 던진다. 성공하지 않은 다른 응답은 그대로 돌려준다(부른 쪽이 오류 안내를 만든다).
 */
async function openaiPost(
  model: string,
  headers: Record<string, string>,
  mk: (o: { temp: boolean; effort: boolean }) => string,
  first: { temp: boolean; effort: boolean },
  signal?: AbortSignal,
  url = OPENAI_CHAT_URL
): Promise<Response> {
  let temp = first.temp
  let effort = first.effort && !openaiNoEffort.has(model)
  for (;;) {
    const res = await httpFetch(url, { method: 'POST', headers, body: mk({ temp, effort }), ...(signal ? { signal } : {}) })
    if (res.ok || res.status !== 400 || (!temp && !effort)) return res
    const txt = await res.text().catch(() => '')
    if (effort && /reasoning/i.test(txt)) {
      openaiNoEffort.add(model)
      effort = false
      continue
    }
    if (temp && /temperature/i.test(txt) && /unsupported|does not support|not.*supported/i.test(txt)) {
      openaiNoTemperature.add(model)
      temp = false
      continue
    }
    // 재시도 없음. 아래 공통 처리로 넘긴다.
    throw new Error(await describeHttpError(new Response(txt, { status: res.status }), 'OpenAI'))
  }
}

function openaiSupportsTemperature(model: string): boolean {
  if (openaiNoTemperature.has(model)) return false
  const m = model.toLowerCase()
  // o1/o3/o4 는 이름이 `o1`, `o1-mini`, `o3-mini`, `o4-mini` 처럼 온다.
  if (/^o[1-9](-|$)/.test(m)) return false
  // gpt-5.x / gpt-5-* / gpt-5.6-luna · gpt-6-luna 처럼 gpt-5 이후 계열 (gpt-4·gpt-3.5 는 제외)
  if (/^gpt-([5-9]|\d{2,})(\.|-|$)/.test(m)) return false
  return true
}

async function openaiChat(
  key: string,
  model: string,
  system: string,
  turns: ChatTurn[],
  json: boolean,
  /** 자동 모델의 라우터 호출만 쓴다 */
  opts?: { effort?: Effort; maxTokens?: number; signal?: AbortSignal }
): Promise<string> {
  const messages: { role: string; content: string }[] = []
  const sys = json ? jsonSystem(system) : system
  if (sys) messages.push({ role: 'system', content: sys })
  for (const t of turns) messages.push({ role: t.role, content: t.content })

  const body = (o: { temp: boolean; effort: boolean }): string =>
    JSON.stringify({
      model,
      messages,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
      ...(o.temp ? { temperature: 0.2 } : {}),
      ...(o.effort && opts?.effort ? { reasoning_effort: opts.effort } : {}),
      ...(opts?.maxTokens ? { max_completion_tokens: opts.maxTokens } : {})
    })

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`
  }

  // temperature 를 못 받는 걸 미처 몰랐던 모델은 한 번만 재시도한다.
  const res = await openaiPost(model, headers, body, { temp: openaiSupportsTemperature(model), effort: !!opts?.effort }, opts?.signal)

  if (!res.ok) throw new Error(await describeHttpError(res, 'OpenAI'))
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  const text = data.choices?.[0]?.message?.content
  if (!text) throw new Error('OpenAI가 빈 응답을 보냈습니다.')
  return text
}

/* ---------- LG AI연구원 K-EXAONE (OpenAI 와 같은 모양, docs.exaone.ai) ----------
 * 글만 읽는다. 늘 먼저 생각(reasoning_content)한 뒤 답(content)을 낸다 — 생각은 버리고 답만 쓴다.
 * reasoning_effort 기본은 max(느림) — 학교 문서 · 대화에는 high 로 충분하다.
 * 1초에 한 번 · 1분에 60번까지(429) — 검사관처럼 잇달아 부르면 잠깐 쉬었다 한 번 더.
 */
const EXAONE_URL = 'https://api.exaone.ai/v1/chat/completions'
const EXAONE_MAX_TOKENS = 32768

async function exaoneFetch(key: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal }
  let res = await httpFetch(EXAONE_URL, init)
  for (let k = 0; k < 2 && res.status === 429; k++) {
    const wait = Number(res.headers.get('retry-after-ms')) || (Number(res.headers.get('retry-after')) || 1) * 1000
    await new Promise((r) => setTimeout(r, Math.min(Math.max(wait, 800), 5000)))
    res = await httpFetch(EXAONE_URL, init)
  }
  return res
}

/** 세특처럼 답이 짧은 일은 생각을 덜 시켜 빨리 받는다(3.7.6~). 값을 못 알아들으면(400) 예전처럼 high 로 한 번 더 */
async function exaoneChat(
  key: string,
  model: string,
  system: string,
  turns: ChatTurn[],
  json: boolean,
  opts?: { signal?: AbortSignal; effort?: string; maxTokens?: number }
): Promise<string> {
  const messages: { role: string; content: string }[] = []
  const sys = json ? jsonSystem(system) : system
  if (sys) messages.push({ role: 'system', content: sys })
  for (const t of turns) messages.push({ role: t.role, content: t.content })
  const body = (effort: string): Record<string, unknown> => ({ model, messages, stream: false, max_tokens: opts?.maxTokens ?? EXAONE_MAX_TOKENS, reasoning_effort: effort })
  const first = opts?.effort ?? 'high'
  let res = await exaoneFetch(key, body(first), opts?.signal)
  if (res.status === 400 && first !== 'high') res = await exaoneFetch(key, body('high'), opts?.signal)
  if (!res.ok) throw new Error(await describeHttpError(res, 'K-EXAONE'))
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  const text = (data.choices?.[0]?.message?.content ?? '').trim()
  if (!text) throw new Error('K-EXAONE 이 빈 응답을 보냈습니다.')
  return text
}

async function streamExaone(key: string, model: string, system: string, turns: RichTurn[], temperature: number | null, onText: OnText, signal: AbortSignal): Promise<string> {
  const messages: { role: string; content: string }[] = []
  if (system) messages.push({ role: 'system', content: system })
  for (const t of turns) {
    // 사진 · 스캔 PDF 는 읽지 못해 보내지 않고, 그렇다고만 알린다
    const note = t.files.length ? `\n\n(올린 사진 · 스캔 PDF ${t.files.length}개는 K-EXAONE 이 읽지 못해 보내지 않았습니다. 필요하면 Gemini · OpenAI · Claude 로 바꿔 물어 달라고 안내하세요.)` : ''
    messages.push({ role: t.role, content: `${t.text}${note}` || '(빈 글)' })
  }
  const res = await exaoneFetch(
    key,
    { model, messages, stream: true, max_tokens: EXAONE_MAX_TOKENS, reasoning_effort: 'high', ...(temperature !== null ? { temperature } : {}) },
    signal
  )
  if (!res.ok) throw new Error(await describeHttpError(res, 'K-EXAONE'))
  let text = ''
  let finish = ''
  await readSse(res, (data) => {
    if (data === '[DONE]') return
    let d: { choices?: { delta?: { content?: string }; finish_reason?: string | null }[]; error?: { message?: string } }
    try {
      d = JSON.parse(data)
    } catch {
      return
    }
    if (d.error) throw new Error(`K-EXAONE 오류: ${d.error.message ?? ''}`)
    const c = d.choices?.[0]
    if (c?.delta?.content) {
      // 답 앞에 줄바꿈이 붙어 올 수 있다
      text = (text + c.delta.content).replace(/^\s+/, '')
      if (text) onText(text)
    }
    if (c?.finish_reason) finish = c.finish_reason
  })
  return finish
}

async function geminiChat(
  settings: LocalSettings,
  model: string,
  system: string,
  turns: ChatTurn[],
  json: boolean,
  /** 세특처럼 글만 다듬는 일은 생각을 줄여 빨리 받는다(3.7.6~). 모델이 거절하면(400) 빼고 다시 */
  opts?: { thinkingLevel?: string; signal?: AbortSignal }
): Promise<string> {
  // 연결 방식(API 키 · Vertex 서비스 계정 · Express)에 맞는 주소 · 머리글은 geminiFetch 가 정한다
  const body = (withThinking: boolean): string =>
    JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      // Gemini 는 도우미 차례를 'model' 로 부른다(Vertex 는 role 이 꼭 있어야 한다).
      contents: turns.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: t.content }]
      })),
      generationConfig: {
        ...(json ? { responseMimeType: 'application/json' } : {}),
        // Gemini 3.6 Flash 이후 · 3.5 Flash-Lite 는 temperature 를 받지 않는다(Google 이 밝힌 바뀐 점)
        ...(isModernGemini(model) ? {} : { temperature: 0.2 }),
        ...(withThinking && opts?.thinkingLevel ? { thinkingConfig: { thinkingLevel: opts.thinkingLevel } } : {})
      }
    })
  let think = !!opts?.thinkingLevel && !geminiNoThinking.has(model)
  let res: Response
  for (;;) {
    res = await geminiFetch(settings, model, 'generateContent', body(think), opts?.signal)
    if (res.ok || res.status !== 400 || !think) break
    const txt = await res.text().catch(() => '')
    if (/thinking/i.test(txt)) {
      geminiNoThinking.add(model)
      think = false
      continue
    }
    throw new Error(await describeHttpError(new Response(txt, { status: res.status }), 'Gemini', geminiModeOf(settings)))
  }

  if (!res.ok) throw new Error(await describeHttpError(res, 'Gemini', geminiModeOf(settings)))
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
  if (!text) throw new Error('Gemini가 빈 응답을 보냈습니다.')
  return text
}

async function claudeChat(
  key: string,
  model: string,
  system: string,
  turns: ChatTurn[],
  json: boolean,
  signal?: AbortSignal
): Promise<string> {
  const sys = json ? jsonSystem(system) : system
  const res = await httpFetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    ...(signal ? { signal } : {}),
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      ...(sys ? { system: sys } : {}),
      messages: turns.map((t) => ({ role: t.role, content: t.content })),
      ...(claudeTakesTemperature(model) ? { temperature: 0.2 } : {})
    })
  })

  if (!res.ok) throw new Error(await describeHttpError(res, 'Claude'))
  const data = (await res.json()) as { content?: { type: string; text?: string }[] }
  const text = (data.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('')
  if (!text) throw new Error('Claude가 빈 응답을 보냈습니다.')
  return text
}

async function describeHttpError(res: Response, who: string, mode: 'key' | 'vertex' | 'express' = 'key'): Promise<string> {
  let full = ''
  try {
    full = await res.text()
  } catch {
    /* 본문을 못 읽어도 상태 코드만으로 안내한다. */
  }
  const detail = full.slice(0, 300)
  // Vertex · Express 는 따로 풀어 쓴다(역할 · API 사용 설정 · 위치 · 할당량)
  const vx = who === 'Gemini' ? vertexErrorText(mode, res.status, full) : null
  if (vx) return vx

  switch (res.status) {
    case 401:
    case 403:
      return `${who} API 키가 올바르지 않거나 권한이 없습니다. 설정에서 키를 다시 확인해 주세요.`
    case 404:
      return `${who}에 해당 모델이 없습니다. 설정에서 다른 모델을 골라 주세요. (${detail})`
    case 429:
      return `${who} 사용량 한도에 걸렸습니다. 잠시 뒤 다시 시도하거나 결제 설정을 확인해 주세요.`
    default:
      return `${who} 오류 (${res.status}) ${detail}`
  }
}

/** 서비스별 기본 모델 — 구독을 켠 서비스는 구독용 */
const defaultModelFor = (settings: LocalSettings, p: Provider): string => defaultModelOf(settings, p)

/**
 * 기능별로 어떤 (서비스·모델) 을 쓸지 최종 결정한다.
 * 우선순위: 함수 호출 시 넘긴 override → 기능별 저장값 → 서비스 기본값.
 * override 에 provider 만 있고 model 이 비면 그 서비스의 기본 모델을 쓴다.
 */
function resolveChoice(
  settings: LocalSettings,
  feature: AiFeature,
  override?: ModelChoice | null,
  /** 업무 도우미만 true — 자동 모델 이름을 그대로 둔다(그 밖에는 실제 모델로 바꿔 HTTP 에 닿지 않게) */
  keepAuto = false
): ModelChoice {
  const pick = (): ModelChoice => {
    if (override?.model) return fitChoice(settings, override)
    if (override?.provider) return { provider: override.provider, model: defaultModelFor(settings, override.provider) }
    const saved = override ? null : savedChoice(settings, feature)
    if (saved) return saved
    return { provider: settings.provider, model: defaultModelFor(settings, settings.provider) }
  }
  const fin = (c: ModelChoice): ModelChoice => (!keepAuto && isAutoModel(c.model) ? { provider: c.provider, model: concreteDefault(settings, c.provider) } : c)
  const choice = pick()
  // 고른 서비스의 키가 없고 다른 서비스 키만 있으면 그쪽 기본 모델로 (화면의 모델 고르개도 키 있는 서비스만 보여 준다)
  if (keyFor(settings, choice.provider)) return fin(choice)
  const other = (['gemini', 'openai', 'claude', 'exaone'] as Provider[]).find((p) => keyFor(settings, p))
  return fin(other ? { provider: other, model: defaultModelFor(settings, other) } : choice)
}

/** 자동 모델 이름 대신 쓸 실제 모델 — 설정의 기본 모델(그것도 자동이면 서비스별 기본) */
function concreteDefault(settings: LocalSettings, p: Provider): string {
  const d = defaultModelFor(settings, p)
  if (d && !isAutoModel(d)) return d
  return DEFAULT_MODELS[p]
}

/** 구독 로그인(공식 프로그램)으로 쓰는 서비스는 키 대신 이 값이 '키' 자리를 채운다 */
const SUB_KEY = 'cli'

/** 구독 로그인에서 프로그램에 넘길 모델 — 기본은 프로그램이 알아서(구독마다 쓸 수 있는 모델이 달라서) */
function subModel(settings: LocalSettings, model: string): string {
  return settings.sub_use_model ? model : ''
}

function keyFor(settings: LocalSettings, p: Provider): string {
  if (subOn(settings, p)) return SUB_KEY
  if (p === 'openai') return settings.openai_key
  if (p === 'claude') return settings.claude_key
  if (p === 'exaone') return settings.exaone_key ?? ''
  // 연결 방식에 따라 API 키 · 'vertex' · Express 키 (화면 쪽 geminiReady 와 같은 뜻)
  return geminiCredential(settings)
}

const PROVIDER_LABEL: Record<Provider, string> = {
  openai: 'OpenAI',
  claude: 'Claude',
  gemini: 'Gemini',
  exaone: 'K-EXAONE'
}

/**
 * 고른 서비스로 여러 차례의 대화를 보낸다. 단발 요청은 turns 를 한 개만 넣으면 된다.
 * feature 는 기본 모델 결정에, override 는 그 화면에서 사용자가 고른 값에 쓴다.
 */
async function chatModel(
  settings: LocalSettings,
  feature: AiFeature,
  override: ModelChoice | undefined | null,
  system: string,
  turns: ChatTurn[],
  json: boolean,
  /** 멈추기 — 받는 중인 요청을 바로 끊는다 (K-EXAONE · OpenAI · Claude) */
  signal?: AbortSignal
): Promise<string> {
  const choice = resolveChoice(settings, feature, override)
  const key = keyFor(settings, choice.provider)
  if (!key) throw new Error(choice.provider === 'gemini' ? geminiMissingText(settings) : `${PROVIDER_LABEL[choice.provider]} API 키가 설정되지 않았습니다.`)
  if (key === SUB_KEY && isSubProvider(choice.provider)) {
    const r = await runSub({ provider: choice.provider, model: subModel(settings, choice.model), system, turns: turns.map((t) => ({ role: t.role, text: t.content })), json, ...(signal ? { signal } : {}) })
    return r.text
  }
  if (choice.provider === 'openai') return openaiChat(key, choice.model, system, turns, json, signal ? { signal } : undefined)
  if (choice.provider === 'claude') return claudeChat(key, choice.model, system, turns, json, signal)
  if (choice.provider === 'exaone') return exaoneChat(key, choice.model, system, turns, json, { signal, ...(feature === 'seteuk' ? { effort: 'medium', maxTokens: 12000 } : {}) })
  return geminiChat(settings, choice.model, system, turns, json, { signal, ...(feature === 'seteuk' ? { thinkingLevel: 'low' } : {}) })
}

async function callModel(
  settings: LocalSettings,
  feature: AiFeature,
  override: ModelChoice | undefined | null,
  prompt: string,
  json = true
): Promise<string> {
  return chatModel(settings, feature, override, '', [{ role: 'user', content: prompt }], json)
}

/** 메신저 정리(shared/messenger.ts)가 쓰는 한 번 묻기 — 가린 글만 넣어 부른다 */
export async function askJson(settings: LocalSettings, override: ModelChoice | undefined | null, prompt: string): Promise<string> {
  return callModel(settings, 'analyze', override, prompt, true)
}

/** 세특이 지금 쓰게 될 서비스 — 동시에 몇 명씩 받을지 정할 때 쓴다 (3.7.11~) */
export function seteukProvider(settings: LocalSettings, override: ModelChoice | undefined | null): Provider {
  return resolveChoice(settings, 'seteuk', override).provider
}

/** 세특 작성실(shared/seteuk.ts)이 쓰는 한 번 묻기 — 규칙은 system, 이름을 가린 관찰 기록만 user 로 넣어 부른다 */
export async function askSeteuk(settings: LocalSettings, override: ModelChoice | undefined | null, system: string, user: string, json = false, signal?: AbortSignal): Promise<string> {
  return chatModel(settings, 'seteuk', override, system, [{ role: 'user', content: user }], json, signal)
}

/** 시간표 AI 읽기(shared/ttai.ts)가 쓰는 한 번 묻기 — 글자를 가린 표만 보낸다 */
export async function askForTimetable(settings: LocalSettings, prompt: string, json: boolean): Promise<string> {
  return callModel(settings, 'analyze', null, prompt, json)
}

export async function analyzeDocument(
  settings: LocalSettings,
  jobTitle: string,
  filename: string,
  text: string,
  kind: DocKind,
  schoolName: string,
  roster: string,
  onProgress?: (msg: string) => void,
  override?: ModelChoice,
  /** 이름 · 연락처를 가명으로 바꿔 보낸다 (화면에서 끌 수 있다) */
  hide = true
): Promise<AnalyzeResult> {
  const veil = hide ? openVeil() : null
  if (veil) {
    onProgress?.(`${filename} 이름 · 연락처를 가리는 중`)
    await scout(veil, [text, roster])
  }
  const cover = (t: string): string => (veil ? veil.mask(t) : t)
  const sentName = cover(filename)
  const sentRoster = cover(roster)
  const whole = cover(text)
  if (veil?.leaks.size) return { ok: false, drafts: [], error: veil.leakText() }
  const back = (list: TaskDraft[]): TaskDraft[] => (veil ? veil.unmaskDeep(list) : list)
  const parts = chunk(whole)
  const read = parts.reduce((n, p) => n + p.length, 0)
  const cut = read < whole.length ? { cut: { read, total: whole.length } } : {}
  const drafts: TaskDraft[] = []

  try {
    for (let i = 0; i < parts.length; i++) {
      const label = parts.length > 1 ? ` (${i + 1}/${parts.length}번째 부분)` : ''
      onProgress?.(`${filename}${label} 분석 중`)
      const raw = await callModel(
        settings,
        'analyze',
        override,
        `${buildPrompt(jobTitle, schoolName, sentRoster, sentName, parts[i], kind, label)}${veil?.pairs().length ? `\n\n(${VEIL_NOTE})` : ''}`
      )
      drafts.push(...back(parseTasks(raw, filename, kind, whole)))
    }
  } catch (e) {
    return {
      ok: false,
      drafts: kind === GUIDE ? drafts : mergeToOne(drafts),
      error: e instanceof Error ? e.message : String(e)
    }
  }

  // 공문은 몇 조각으로 나눠 보냈든 업무 한 건으로 돌려준다.
  if (kind !== GUIDE) return { ok: true, drafts: mergeToOne(drafts), ...cut }

  // 같은 업무가 여러 조각에서 중복으로 나오는 경우를 정리한다.
  const seen = new Set<string>()
  const unique = drafts.filter((d) => {
    const key = `${d.title}|${d.task_date_display}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return { ok: true, drafts: unique, ...cut }
}

/** 검색 결과 요약에 넘길 근거 한 건 */
export interface SourceItem {
  label: string
  text: string
  /**
   * 이 자료에 내줄 글자 수. 없으면 기본값을 쓴다.
   *
   * 담당자가 방금 올린 파일은 지금 이야기의 알맹이이므로, 보관해 둔 공문보다
   * 넉넉히 실어야 한다.
   */
  room?: number
  /** 개인정보가 없는 자료(급식 · 시간표). 이름 · 연락처를 가리지 않고 그대로 싣는다 */
  open?: boolean
  /** 누구나 보는 교육청 도움자료. 이름을 찾는 데 쓰지 않는다 — 여기서 잘못 짚은 말이 우리 학교 자료까지 가리게 된다 (3.9.15~) */
  guide?: boolean
}

/**
 * 보관 자료를 AI 에 싣기 전에 — 정한 길이로 자른다 (3.9.11~).
 * 잘랐으면 AI 가 뒤가 더 있는 줄 알게 끝에 적는다.
 */
function cutSource(s: SourceItem, room: number, ask?: { q: string; prior: string[] }): string {
  // 질문이 있으면 앞에서 자르지 않고 맞는 대목을 (3.9.12~). 가린 뒤 길이가 조금 달라도 괜찮다
  const cut = ask ? pickPassages(s.text, ask.q, ask.prior, room).body : s.text.slice(0, room)
  const more = s.text.length > room ? (ask ? '\n(… 길어서 질문과 맞는 대목만 실었습니다)' : '\n(… 길어서 여기까지만 실었습니다)') : ''
  return cut + more
}

/** veil 이 있으면 되돌릴 수 있는 가명으로, 없으면(가리기를 끈 대화) 예전처럼 ○○○ 로 덮는다 */
function sourceBody(s: SourceItem, room: number, veil: Veil | null, ask?: { q: string; prior: string[] }): { label: string; body: string; hid: number } {
  const cut = cutSource(s, room, ask)
  if (veil) return { label: veil.mask(s.label), body: veil.mask(cut), hid: 0 }
  if (s.open) return { label: s.label, body: cut, hid: 0 }
  const r = scrubPersonal(cut)
  return { label: scrubPersonal(s.label).text, body: r.text, hid: r.hits.reduce((n, h) => n + h.n, 0) }
}

/** 근거로 넘기는 글의 총량 상한. 넘으면 앞쪽부터 잘라 담는다. */
const ANSWER_BUDGET = 24000

/**
 * 검색으로 찾은 문서·업무를 근거로, 질문에 대한 요약 답변을 만든다.
 * 근거에 없는 내용을 지어내지 않도록 못을 박고, 출처 번호를 달게 한다.
 */
export async function answerFromSources(
  settings: LocalSettings,
  jobTitle: string,
  query: string,
  sources: SourceItem[],
  override?: ModelChoice
): Promise<{ ok: boolean; answer: string; error?: string }> {
  if (!sources.length) {
    return { ok: false, answer: '', error: '요약할 근거 문서가 없습니다.' }
  }

  const veil = openVeil()
  const asking = { q: query, prior: [] }
  await scout(veil, [query, ...sources.slice(0, 12).map((s) => cutSource(s, 6000, asking))])
  const asked = veil.mask(query)
  let used = 0
  const blocks: string[] = []
  for (let i = 0; i < sources.length; i++) {
    if (used >= ANSWER_BUDGET) break
    const room = ANSWER_BUDGET - used
    const { label, body } = sourceBody(sources[i], Math.min(room, 6000), veil, asking)
    blocks.push(`[${i + 1}] ${label}\n${body}`)
    used += body.length
  }

  const prompt = `당신은 대한민국 학교 행정 업무를 잘 아는 '${jobTitle}' 담당자입니다.
아래는 이 담당자가 보관해 둔 공문과 업무 기록 중 "${asked}" 로 검색해 나온 것들입니다.
"도움자료:" 로 시작하는 것은 교육청 학교업무 도움자료 폴더의 파일 목록입니다(파일 이름만 있고 내용은 없습니다).

이 자료만 근거로 삼아, 담당자가 한눈에 파악할 수 있게 정리해 주세요.

작성 규칙:
- 자료에 없는 내용은 절대 지어내지 마세요. 모르면 "자료에서 확인되지 않습니다" 라고 적으세요.
- 도움자료는 어떤 파일(업무흐름도·계획 예시·서식)이 있는지만 알려 주고, 파일 내용을 짐작해 쓰지 마세요.
- 시간 순서가 드러나면 오래된 것부터 차례로 정리하세요.
- 문장 끝에 근거 번호를 [1] [3] 처럼 답니다.
- 아래 형식을 지키되, 해당 내용이 없는 항목은 통째로 생략하세요.

## 한 줄 요약
(2~3문장)

## 경과
- (날짜나 순서가 드러나게, 항목마다 한 줄)

## 담당자가 할 일
- (자료에서 확인되는 처리 절차나 제출물만)

## 주의할 점
- (기한, 놓치기 쉬운 조건 등)

${VEIL_NOTE}

검색어: ${asked}

--- 자료 ---
${blocks.join('\n\n')}`
  if (veil.leaks.size) return { ok: false, answer: '', error: veil.leakText() }

  try {
    const raw = await callModel(settings, 'summary', override, prompt, false)
    return { ok: true, answer: veil.unmask(raw.trim()) }
  } catch (e) {
    return { ok: false, answer: '', error: e instanceof Error ? e.message : String(e) }
  }
}

/* ---------- 학교 문서 만들기 ---------- */

/** 본보기로 보내는 예시 한 건의 길이 상한 */
const TEMPLATE_BUDGET = 6000
/** 예시를 다 합쳐 이 길이를 넘기지 않는다. 넘기면 요청이 비싸고 느려진다. */
const EXAMPLE_TOTAL = 18000

function valueBlock(form: DocForm, values: Record<string, string>): string {
  return form.fields
    .map((f) => [f.label, (values[f.key] ?? '').trim()] as const)
    .filter(([, v]) => v)
    .map(([k, v]) => `[${k}]\n${v}`)
    .join('\n\n')
}

/**
 * 문서를 만들라는 지시문을 짠다.
 *
 * 예시가 없으면 서식에 적어 둔 뼈대(outline)와 문체 안내(guide)대로 쓴다.
 *
 * 예시가 있으면 **뼈대와 문체 안내를 아예 보내지 않는다.** 둘 다 보내면
 * 서로 부딪쳐, 실제로 쓰던 예시를 두고도 미리 넣어 둔 뼈대대로 써 버린다.
 * 학교마다 서식이 다르므로, 담당자가 쓰던 문서가 있으면 그것이 언제나 옳다.
 */
function docDraftPrompt(
  schoolName: string,
  jobTitle: string,
  form: DocForm,
  values: Record<string, string>,
  examples: Template[],
  schoolInfo = ''
): string {
  let budget = EXAMPLE_TOTAL
  const shown: string[] = []
  for (const [i, t] of examples.entries()) {
    if (budget <= 0) break
    const body = t.content.slice(0, Math.min(TEMPLATE_BUDGET, budget))
    budget -= body.length
    shown.push(`--- 예시 ${i + 1}: ${t.name} ---\n${body}`)
  }

  const outline = form.outline.map((s, i) => `${i + 1}. ${s}`).join('\n')

  const shape = shown.length
    ? `아래에 이 학교에서 실제로 쓰던 **${form.name}** 예시가 있습니다.
**이 예시가 곧 서식입니다. 새로 짜지 말고 예시를 옮겨 적으세요.**

- 예시의 제목, 항목 이름과 차례, 번호 매김, 들여쓰기, 말하는 사람 표시, 말투를 **글자 그대로** 따르세요.
- 예시에 이미 문장이 채워져 있는 곳(인사말, 절차 설명, 주의 사항, 성원 보고, 맺음말)은 **그대로 옮겨 적으세요.** 빈칸으로 바꾸지 마세요.
- **[입력 내용] 에 해당하는 자리만 이번 것으로 갈아 끼우세요.** 차수, 날짜, 대상, 사안 내용처럼 회마다 달라지는 곳입니다.
- 예시에 없는 항목을 새로 만들지 말고, 예시에 있는 항목을 빼지도 마세요.
- 예시가 여러 건이면 가장 온전한 것 하나를 골라 그것만 따르세요.`
    : `**${form.name}** 을 쓰세요. 다음 차례를 뼈대로 삼습니다.
${outline}

${form.guide}

넣을 자료가 없는 항목도 **제목은 남기고** 빈칸으로 두세요. 담당자가 채울 수 있어야 합니다.`

  const blankRule = shown.length
    ? '- 예시에도 없고 [입력 내용] 에도 없는 것만 (   ) 로 비워 두세요. 예시에 문장이 있는 자리는 절대 비우지 마세요.'
    : '- 비어 있는 부분은 (   ) 또는 ○○○ 처럼 담당자가 채울 빈칸으로 남기세요. 추측해서 메우지 마세요.'

  return `당신은 대한민국 학교에서 행정 문서를 오래 다뤄 온 교사입니다.
${schoolName ? `학교명은 '${schoolName}' 입니다.` : ''}${jobTitle ? `
지금 이 문서를 쓰는 사람이 맡은 업무는 '${jobTitle}' 입니다.` : ''}${schoolInfo ? `
${schoolInfo}` : ''}

${shape}

반드시 지킬 것:
- 아래 [입력 내용] 에 있는 사실만 쓰세요. 없는 사실·진술·날짜·숫자를 지어내지 마세요.
${blankRule}
- 사람 이름이 '학생A', '위원B', '사람1', '연락처1' 처럼 가명으로 적혀 있으면 글자 그대로 쓰세요. 실제 이름을 만들어 넣지 마세요.
- 한글(HWP)에 그대로 붙여 넣어 쓸 수 있게, 설명이나 머리말 없이 **문서 본문만** 출력하세요.
- 마크다운 표시(**, ##, \`\`\`)를 쓰지 마세요. 학교 문서에서 쓰는 번호와 기호로만 단을 나누세요.

${shown.length ? `${shown.join('\n\n')}\n` : ''}
--- 입력 내용 ---
${valueBlock(form, values) || '(적어 넣은 것이 없습니다. 빈 서식으로 만드세요.)'}`
}

/**
 * 학교 문서 초안을 만든다.
 * 보내기 전에 실명을 가명으로 바꾸고, 받은 뒤 다시 실명으로 되돌린다.
 * 낱말 속에 남은 실명(이름으로 잘못 잡힌 '하므로' 가 '공부하므로' 속에 있는 것 따위)은
 * 멈추지 않고 forceMask 로 마저 가린 뒤 보낸다(3.8.6~). 억지로 가린 말은 forced 로 알린다.
 */
export async function generateDocDraft(
  settings: LocalSettings,
  schoolName: string,
  jobTitle: string,
  form: DocForm,
  values: Record<string, string>,
  examples: Template[],
  aliases: AliasPair[],
  override?: ModelChoice,
  /** 나이스에서 받은 학교 주소 · 대표 전화 · 누리집 */
  schoolInfo = '',
  /** 지금 하는 일을 화면에 알린다 (과정 줄) */
  onStep?: (s: WorkStep) => void
): Promise<DocDraftResult> {
  const step = onStep ?? ((): void => undefined)
  step({ id: 'mask', label: '보낼 글에서 실명을 가명으로 바꾸는 중', state: 'run' })
  // 화면에서 정한 가명(학생A …)은 그대로 쓰고, 번호 · 주소 · 화면이 못 찾은 이름은 공통 가명처리가 더 찾는다
  const veil = openVeil({ base: aliases })
  // 선생님이 직접 만든 서식은 이름 · 지침에도 사람 이름이 있을 수 있다. 앱에 든 서식은 그대로 둔다
  const own = isCustom(form)
  await scout(veil, [...Object.values(values), ...(own ? [form.name, form.guide, ...form.outline, ...form.fields.map((f) => f.label)] : []), ...examples.map((t) => t.content)])
  const shownForm: DocForm = own
    ? { ...form, name: veil.mask(form.name), guide: veil.mask(form.guide), outline: form.outline.map((o) => veil.mask(o)), fields: form.fields.map((f) => ({ ...f, label: veil.mask(f.label) })) }
    : form
  const maskedValues: Record<string, string> = {}
  for (const [k, v] of Object.entries(values)) maskedValues[k] = veil.mask(v)

  // 예시는 형식을 보여 주려는 것이지만, 실명이 남아 있을 수 있어 함께 가린다.
  const maskedExamples: Template[] = examples.map((t) => ({
    ...t,
    name: veil.mask(t.name),
    content: veil.mask(t.content)
  }))

  // 마지막 방어선: 지시문을 다 짠 뒤에도 실명이 남아 있으면 낱말 속이라도 마저 가린다 (멈추지 않는다)
  const prompt = docDraftPrompt(schoolName, jobTitle, shownForm, maskedValues, maskedExamples, schoolInfo)
  const forcedList = [...veil.forced]
  if (veil.leaks.size) return { ok: false, text: '', sentToAi: '', error: veil.leakText() }
  step({
    id: 'mask',
    label: '보낼 글에서 실명을 가명으로 바꿈',
    state: forcedList.length ? 'warn' : 'done',
    detail: forcedList.length ? `낱말 속에 든 ${forcedList.map((n) => `'${n}'`).join(', ')} 도 이름으로 보고 가렸습니다` : veil.summary() || '가릴 이름 없음'
  })

  try {
    step({ id: 'write', label: 'AI 가 문서를 쓰는 중', state: 'run' })
    const raw = await callModel(settings, 'scenario', override, prompt, false)
    step({ id: 'write', label: 'AI 가 문서를 씀', state: 'done' })
    step({ id: 'restore', label: '가명을 실명으로 되돌림', state: 'done' })
    return { ok: true, text: veil.unmask(raw.trim()), sentToAi: prompt, ...(forcedList.length ? { forced: forcedList } : {}) }
  } catch (e) {
    return {
      ok: false,
      text: '',
      sentToAi: prompt,
      error: e instanceof Error ? e.message : String(e)
    }
  }
}

/**
 * 받은 공문 본문으로 기안문 초안을 만든다.
 * 공문 속 이름 · 연락처 · 이메일은 가명으로 바꿔 보내고, 받은 기안문에서 원래 값으로 되돌린다.
 */
export async function draftGianmun(
  settings: LocalSettings,
  model: ModelChoice | undefined | null,
  content: string,
  kind: string,
  ref: Partial<GianmunRef>,
  extra = '',
  /** 앞서 쓴 기안문 — 이어서 쓸 때 (계획 → 결과 보고 …) */
  prev = ''
): Promise<{ ok: boolean; text: string; sentToAi: string; error?: string }> {
  const veil = openVeil()
  await scout(veil, [extra, prev, content].map((t) => String(t ?? '')))
  const add = veil.mask(String(extra ?? ''))
  const before = veil.mask(String(prev ?? ''))
  const body = veil.mask(String(content ?? ''))
  const shownRef = Object.fromEntries(Object.entries(ref).map(([k, v]) => [k, typeof v === 'string' ? veil.mask(v) : v])) as Partial<GianmunRef>
  const made = gianmunPrompt(kind, shownRef, body, add, before)
  const system = veil.pairs().length ? `${made.system}\n\n${VEIL_NOTE}` : made.system
  const user = made.user
  if (veil.leaks.size) return { ok: false, text: '', sentToAi: '', error: veil.leakText() }
  const sent = `${system}

${user}`
  try {
    const raw = await chatModel(settings, 'scenario', model, system, [{ role: 'user', content: user }], false)
    const text = formatGianmun(veil.unmask(raw))
    if (!text) return { ok: false, text: '', sentToAi: sent, error: 'AI 가 빈 답을 돌려 주었습니다. 다시 만들어 보세요.' }
    return { ok: true, text, sentToAi: sent }
  } catch (e) {
    return { ok: false, text: '', sentToAi: sent, error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * 예시 문서 하나를 읽고 "이 문서는 어떤 항목으로 이루어져 있는지" 를 뽑아낸다.
 *
 * 학교 업무는 부서마다 달라서 서식을 미리 다 넣어 둘 수 없다. 쓰는 사람이
 * 자기 문서를 하나 붙여넣으면 그것을 뜯어 자기만의 서식을 만들어 주는 것이다.
 */
export async function extractDocForm(
  settings: LocalSettings,
  docName: string,
  sample: string,
  override?: ModelChoice
): Promise<FormSketch> {
  const veil = openVeil()
  await scout(veil, [sample.slice(0, 12000)])
  const shown = { name: veil.mask(docName), sample: veil.mask(sample.slice(0, 12000)) }
  if (veil.leaks.size) return { ok: false, outline: [], fields: [], guide: '', error: veil.leakText() }
  const prompt = `당신은 대한민국 학교의 행정 문서를 잘 아는 교사입니다.
아래는 어느 학교에서 실제로 쓰는 '${shown.name || '문서'}' 입니다.
이 문서를 앞으로도 같은 얼개로 만들 수 있도록, 문서를 뜯어 **서식**으로 정리하세요.

- "항목" 은 이 문서에 실제로 있는 큰 단락의 이름입니다. 문서에 있는 차례 그대로, 있는 것만 적으세요.
- "칸" 은 다음에 이 문서를 만들 때 담당자에게 **물어봐야 할 것** 입니다.
  문서마다 달라지는 내용(일시, 대상, 금액, 경위 같은 것)을 칸으로 만드세요.
  틀에 박혀 늘 같은 문장(인사말, 근거 조항 안내)은 칸으로 만들지 마세요.
- "여러줄" 은 그 칸에 긴 글을 적어야 하면 true, 한 줄이면 false 입니다.
- "필수" 는 그것이 없으면 문서를 쓸 수 없는 칸에만 true 로 하세요. 한두 개면 충분합니다.
- "문체" 는 이 문서를 쓸 때 지켜야 할 말투와 주의사항을 두세 줄로 적으세요.
- 칸은 4개에서 8개 사이로 하세요. 사람 이름이나 사건 내용은 옮겨 적지 마세요.

JSON 형식:
{"항목":["",""],"칸":[{"이름":"","여러줄":false,"필수":false}],"문체":""}

--- 문서 ---
${shown.sample}`

  try {
    const raw = await callModel(settings, 'analyze', override, prompt, true)
    const cleaned = raw
      .replace(/^\s*```(?:json)?/i, '')
      .replace(/```\s*$/, '')
      .trim()
    const parsed = veil.unmaskDeep(JSON.parse(cleaned)) as {
      항목?: unknown
      칸?: unknown
      문체?: unknown
    }

    const outline = Array.isArray(parsed.항목)
      ? parsed.항목.map((v) => str(v)).filter(Boolean)
      : []
    const fields = Array.isArray(parsed.칸)
      ? parsed.칸
          .map((v) => {
            const f = v as { 이름?: unknown; 여러줄?: unknown; 필수?: unknown }
            const label = str(f.이름)
            return {
              key: label,
              label,
              ...(f.여러줄 ? { lines: 110 } : {}),
              ...(f.필수 ? { required: true } : {})
            }
          })
          .filter((f) => f.label)
      : []

    if (!outline.length && !fields.length) {
      return { ok: false, outline: [], fields: [], guide: '', error: '서식을 알아보지 못했습니다.' }
    }
    return { ok: true, outline, fields, guide: str(parsed.문체) }
  } catch (e) {
    return {
      ok: false,
      outline: [],
      fields: [],
      guide: '',
      error: e instanceof Error ? e.message : String(e)
    }
  }
}

/* ---------- 학교 한글 양식 채우기 ---------- */

function parseJson(raw: string): unknown {
  const cleaned = raw
    .replace(/^\s*```(?:json)?/i, '')
    .replace(/```\s*$/, '')
    .trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    // 앞뒤에 말을 붙여 보낸 경우 가장 바깥 { } 만 떼어 본다
    const a = cleaned.indexOf('{')
    const b = cleaned.lastIndexOf('}')
    if (a >= 0 && b > a) return JSON.parse(cleaned.slice(a, b + 1))
    throw new Error('AI 답을 읽지 못했습니다. 답이 너무 길어 잘렸을 수 있습니다. 넣을 내용을 줄여 다시 해 보세요.')
  }
}

/**
 * 학교 양식을 "틀"로 삼아 새 문서의 글을 쓰게 한다.
 *
 * AI 에게는 파일이 아니라 양식의 모습(문단·표·글상자 목록)만 보낸다. AI 는 양식의 구성을 따라
 * 새 문서를 처음부터 끝까지 쓰고, 줄마다 본뜰 양식 문단의 번호를 붙인다([P3], [T0], [B1]).
 * 글꼴·문단 모양은 이 PC 에서 그 번호의 양식 문단을 복제해 입힌다(hwpgen.ts).
 * 양식의 칸을 하나하나 채우는 것이 아니라서, 모르는 자리를 "(   )" 로 비워 둘 일이 없다.
 *
 * 쓴 다음에는 검사관을 한 번 더 부른다(shared/hwpfit.ts). 프로그램이 양식과 기계적으로 맞춰 본 결과
 * (빠진 문장·항목 줄, 번호 건너뜀, 지어 붙인 문단, 제목, 받는 사람 빈칸)와 함께 양식·새 문서를 주면
 * 검사관이 고친 문서와 담당자에게 물을 것을 돌려준다. 고친 뒤에도 남은 문제는 화면에 알린다.
 *
 * 개인정보: 넣을 내용은 화면에서 정한 가명으로 바꿔 보내고, 받은 뒤 되돌린다.
 * 양식에 지난번 학생 이름이 남아 있을 수 있어 양식 쪽은 ○○○ 로 싹 가려 보낸다.
 */
export async function composeFromForm(
  settings: LocalSettings,
  args: {
    formName: string
    data: Uint8Array
    content: string
    aliases: AliasPair[]
    schoolName: string
    /** 문서 만들기에서 고른 문서 종류의 이름과 쓰는 법(말투·꼭 넣을 것) */
    guide?: string
    /** 나이스에서 받은 학교 주소 · 대표 전화 · 누리집 */
    schoolInfo?: string
    override?: ModelChoice
    /** 지금 하는 일을 화면에 알린다 (과정 줄) */
    onStep?: (s: WorkStep) => void
  }
): Promise<ComposeResult> {
  const { content, aliases, schoolName, override } = args
  const step = args.onStep ?? ((): void => undefined)
  const fail = (error: string, sentToAi = ''): ComposeResult => ({ ok: false, items: [], note: '', sentToAi, error })
  step({ id: 'mask', label: '양식 · 넣을 내용에서 실명을 가리는 중', state: 'run' })
  const layout = readFrame(args.data)
  if (!layout.ok) return fail(layout.error || '양식을 읽지 못했습니다.')

  // 양식에 남은 이름·학번은 칸 하나만 봐서는 알아보기 어렵다("3616" 이나 "홍길동" 이 칸에 홀로 든 경우).
  // 표는 이웃 칸을 "라벨: 글" 로 이어 붙여 양식 전체에서 먼저 찾고, 찾은 것은 어디에 있든 ○○○ 으로 지운다.
  const pairs = layout.tables.flatMap((t) =>
    t.rows.flatMap((r) => [...r, ...r.slice(1).map((c, k) => `${r[k].replace(/\s+/g, ' ')}: ${c}`)])
  )
  const whole = [...layout.blocks.map((b) => b.text), ...pairs, ...layout.boxes.map((b) => b.text)].join('\n')
  // 넣을 내용은 되돌릴 수 있는 가명으로. 양식에 본디 적힌 '학생1' 같은 말과는 겹치지 않게 한다
  const veil = openVeil({ base: aliases })
  veil.reserve(whole)
  await scout(veil, [content, args.guide ?? ''])
  const masked = veil.mask(content)
  const guide = veil.mask((args.guide ?? '').trim())
  const known = new Set(veil.pairs().map((a) => a.real))
  // 명단의 이름은 지난해 양식의 칸에 홀로 있어도 안다. 이번 글에 나오지 않는 사람이니 되돌리지 않고 지운다
  const old = veil.leftIn(whole).filter((n) => !known.has(n)).map((n) => ({ real: n, alias: '○○○' }))
  const strict = (t: string): string => veil.apply(old.length ? forceMask(t, old).text : t)
  const found = [...findNameCandidates(whole), ...findIdNumbers(whole)].filter((n) => !known.has(n))
  const leftover = found.map((n) => ({ real: n, alias: '○○○' }))
  const hide = (t: string): string => scrubPersonal(maskText(strict(t), leftover)).text
  const formName = hide(args.formName)
  const outline = frameOutline(args.data, hide)
  if (veil.leaks.size) return fail(veil.leakText())

  const draftPrompt = `당신은 대한민국 학교에서 행정 문서를 오래 다뤄 온 교사입니다.${schoolName ? `
학교명은 '${schoolName}' 입니다.` : ''}${args.schoolInfo ? `
${args.schoolInfo}` : ''}

[양식]은 학교에서 실제로 쓰는 한글 문서 '${formName}' 입니다. 담당자는 이 양식을 해마다 고쳐 쓰듯이,
**양식의 문장과 구성은 그대로 두고 이번 일에 맞춰야 할 곳만 바꾼** 새 문서를 원합니다.
[넣을 내용]으로 새 문서를 처음부터 끝까지 써 주세요. 글꼴·문단 모양은 프로그램이 양식대로 입힙니다.
${guide ? `
[문서 종류]는 담당자가 고른 문서와 그 문서를 쓰는 법입니다. 구성은 양식을 따르고, 말투와 빠뜨리면 안 되는 것만 참고하세요.
` : ''}
양식 읽는 법
- [P3] 으로 시작하는 줄은 양식의 문단입니다. 괄호 안(가운데 · 16pt · 굵게)은 그 문단의 모양 설명일 뿐이니 **새 문서에 옮겨 쓰지 마세요.**
- [T0] 은 표입니다. 아래의 | 칸 | 칸 | 줄이 표의 행이고, 합쳐진 칸은 한 칸입니다. <br> 은 칸 안의 줄바꿈입니다.
- [B0] 은 글상자입니다. 칸 안의 [T5] 는 그 자리에 든 또 다른 표입니다.

쓰는 법
- 한 줄에 한 문단씩 쓰고, 줄 맨 앞에 그 문단이 본뜰 양식 번호를 붙이세요. 예) [P3] ○ 일시: 2026. 10. 7.(수) 16:30
- **양식의 문단을 위에서부터 차례로 하나씩 옮겨 쓰세요.** 문단을 빼거나 순서를 바꾸지 마세요. 빈 줄은 쓰지 마세요.
- 같은 모양이 여러 번 필요한 것(안건 목록, 참석자, 학생별 장)만 같은 번호를 여러 번 써서 늘리거나 줄이세요.
- 표는 [T0] 한 줄을 쓴 다음 행마다 | 칸 | 칸 | 으로 쓰세요. 행마다 칸 수는 양식의 그 행과 같게 합니다.
  "일시", "성명" 같은 항목 이름 칸은 그대로 두고 내용 칸만 새로 씁니다. 행이 더 필요하면 같은 모양으로 더 쓰세요.
  칸 안의 [T5] 줄은 지우지 말고 그대로 두세요.
- 글상자는 [B0] 으로 시작해 씁니다.

바꾸지 말 것
- 제목, 인사말, 안내·요청 문장("이에 … 참석하여 주십시오" 같은 것), 법령·규정 안내, 학교장 이름 줄은 **글자 하나 바꾸지 말고** 양식 그대로 쓰세요.
  [넣을 내용]이 제목을 바꾸라고 하지 않았으면 제목에 회차·날짜를 붙이지 마세요.
- 번호 매긴 항목 줄(1. 2. 3. 가. 나.)과 "이름:" 항목 줄(일 시:, 장 소:)은 하나도 빼지 마세요.
- 시나리오 · 회의록의 말하는 사람 표시(■ 위원장 :, ■ 인성부장 :, ◎위원 : 같은 것)는 양식 그대로 두세요. '담당자' 처럼 다른 말로 바꾸거나 한 사람으로 합치지 마세요.
- 문장의 틀은 양식을 따르세요. 예) 양식이 『조항 + 조항 내용』 이면 새 문서도 『조항 + 조항 내용』, 양식이 "제2부제5조" 처럼 붙여 썼으면 붙여 씁니다.
- 받는 사람이 손으로 채우는 자리(괄호 빈칸 "(      )", "년 월 일", "(인)", 밑줄 빈 줄, 회신란)는 양식 그대로 비워 두세요.
  "성명:", "학번:" 처럼 항목 이름 뒤가 빈 자리는 [넣을 내용]으로 채웁니다.

바꿀 것
- 날짜·대상·사안·조항처럼 이번 일에 맞춰야 할 곳만 [넣을 내용]으로 바꾸세요.
- 양식에 적힌 지난 일의 이름·사안은 새 문서에 남기지 마세요. ○○○ 로 가려진 것은 지난 문서의 이름입니다.
- 장소·시각·참석대상처럼 늘 같을 수 있는 값이 [넣을 내용]에 없으면 양식의 값을 그대로 두고, 맨 끝 메모에 "양식 값을 그대로 둔 것: 장소, 시각" 처럼 알리세요.

지어내지 말 것
- 양식에 없던 문단·문장(사유 설명, 규정 풀이, 처분 기준, 덧붙이는 당부)을 새로 만들지 마세요.
- [넣을 내용]과 양식 어디에도 없는 사실·날짜·숫자·규정 내용을 지어내지 마세요.
  새로 "(   )", "○○○", "추후 안내" 같은 빈자리를 만들지 마세요. 표의 내용 칸이면 비워 두세요.
- '학생A', '사람1', '연락처1' 처럼 가명으로 적힌 것은 글자 그대로 쓰세요. 실제 이름을 만들어 넣지 마세요.
- 양식에 같은 구성이 여러 번 되풀이되어 있으면(학생별로 여러 장 등) [넣을 내용]에 필요한 만큼만 쓰세요.

문서 말고 다른 말은 쓰지 마세요. 꼭 알려야 할 것이 있으면 맨 끝에 "메모:" 로 시작하는 한 줄로만 쓰세요.

${guide ? `--- 문서 종류 ---
${guide.slice(0, 2000)}

` : ''}--- 양식 ---
${outline}

--- 넣을 내용 ---
${masked.slice(0, 20000)}`

  const prompt = draftPrompt
  /** 낱말 속에 남아 억지로 가린 말 — 멈추지 않고 가려 보낸다(3.8.6~) */
  const forced = veil.forced
  const forcedNote = (): string => [...forced].map((n) => `'${n}'`).join(', ')
  step({
    id: 'mask',
    label: '양식 · 넣을 내용에서 실명을 가림',
    state: forced.size ? 'warn' : 'done',
    detail: forced.size ? `낱말 속에 든 ${forcedNote()} 도 이름으로 보고 가렸습니다` : veil.summary() || '가릴 이름 없음'
  })

  // 프로그램이 하는 대조는 가린 글끼리 한다 — 검사관에게 그대로 보낼 수 있게
  const formParas: FormPara[] = layout.blocks.map((b) => ({ id: b.id, text: hide(b.text), kind: b.kind }))

  try {
    step({ id: 'write', label: 'AI 가 양식대로 새 문서를 쓰는 중', state: 'run' })
    const raw = await callModel(settings, 'scenario', override, prompt, false)
    const parsed = parseComposed(raw)
    if (!parsed.items.some((it) => /^[PTB]\d+$/.test(it.sample))) {
      step({ id: 'write', label: 'AI 가 양식에 맞춘 글을 보내지 않음', state: 'warn' })
      return fail('AI 가 양식에 맞춘 글을 보내지 않았습니다. 다시 해 보거나 넣을 내용을 더 자세히 적어 주세요.', prompt)
    }
    step({ id: 'write', label: 'AI 가 양식대로 새 문서를 씀', state: 'done', detail: `문단 ${parsed.items.length}개` })

    // 검사관: 양식과 새 문서를 맞춰 보고 고친 문서를 다시 쓴다. 답하지 못하면 쓴 그대로 둔다.
    const first = checkAgainstForm(formParas, parsed.items)
    let final = parsed
    let review: ComposeReview = { fixed: [], ask: [], remain: [] }
    let sent = prompt
    const docText = strict(raw)
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .filter((l) => !/^\s*메모\s*[:：]/.test(l))
      .join('\n')
      .trim()
    const inspectDraft = `당신은 학교 문서를 결재 전에 검토하는 검사관입니다. 담당자가 실제로 쓰는 [양식]과,
다른 교사가 그 양식으로 새로 쓴 [새 문서]를 한 문단씩 맞춰 보고 고쳐 주세요.
담당자는 양식의 문장과 구성은 그대로 두고 이번 일에 맞춰야 할 곳만 바꾼 문서를 원합니다.

볼 것
1. 양식의 제목·인사말·안내·요청 문장·규정 안내가 빠지거나 바뀌었는가 → 양식 그대로 되살린다.
   ([넣을 내용]이 바꾸라고 한 것은 바꾼 그대로 둔다)
2. 양식의 번호 매긴 항목 줄, "이름:" 항목 줄이 빠졌거나 번호가 건너뛰는가 → 그 줄을 되살린다.
   [넣을 내용]에 값이 없으면 양식의 값을 그대로 두고 '물을 것'에 적는다.
3. 양식에 없던 문단·문장(사유 설명, 규정 풀이, 처분 기준, 당부)을 지어 넣었는가 → 뺀다.
4. [넣을 내용]과 양식 어디에도 없는 사실·날짜·숫자·규정 내용이 있는가 → 빼고 '물을 것'에 적는다.
5. 문장 틀(괄호 안에 쓰는 방식, 붙여 쓰기·띄어쓰기, 날짜 쓰는 꼴)이 양식과 다른가 → 양식처럼 고친다.
6. 받는 사람이 손으로 쓰는 빈칸(괄호 빈칸, 년 월 일, 인, 밑줄 줄)을 채웠는가 → 양식처럼 비운다.
7-1. 말하는 사람 표시(■ 위원장 :, ■ 인성부장 :)가 양식과 달라졌는가 → 양식의 표시로 되돌린다. 문단 앞에 "(가운데 · 24pt · 굵게)" 같은 모양 설명이 붙었으면 뺀다.
7. [넣을 내용]의 사실이 빠졌는가 → 양식의 알맞은 자리에 넣는다. 자리가 없으면 넣지 말고 '검사'에 적는다.
[프로그램 대조]는 프로그램이 기계적으로 찾은 것입니다. 참고하되, 맞는지는 당신이 판단하세요.

답 모양 — 아래 세 머리 줄을 그대로 쓰고, 다른 말은 쓰지 마세요.
## 검사
- [P4] 무엇이 문제였고 어떻게 고쳤는지 한 줄씩 (고칠 것이 없으면 "- 없음")
## 물을 것
- 담당자에게 물을 것 | 지금 문서에 둔 값 (없으면 "- 없음")
## 고친 문서
(고친 문서 전체. [새 문서]와 같은 쓰는 법: 한 줄에 한 문단, 줄 맨 앞에 [P3] 같은 양식 번호, 표는 [T0] 다음 | 칸 | 줄.
 '학생A' 같은 가명은 그대로. 고칠 것이 없으면 "그대로" 한 단어만)

--- 양식 ---
${outline}

--- 넣을 내용 ---
${masked.slice(0, 12000)}

--- 새 문서 ---
${docText.slice(0, 20000)}

--- 프로그램 대조 ---
${findingsText(first)}`
    const inspect = inspectDraft
    sent = `${prompt}\n\n===== 검사관에게 보낸 글 =====\n\n${inspect}`
    step({ id: 'inspect', label: '검사관이 양식과 한 문단씩 맞춰 보는 중', state: 'run' })
    try {
      const answer = parseInspection(await callModel(settings, 'scenario', override, inspect, false))
      const fixedDoc = answer.doc ? parseComposed(answer.doc) : null
      if (fixedDoc && fixedDoc.items.some((it) => /^[PTB]\d+$/.test(it.sample))) {
        final = { items: fixedDoc.items, note: [parsed.note, fixedDoc.note].filter(Boolean).join(' ') }
      }
      review = { fixed: answer.fixed, ask: answer.ask, remain: [] }
      step({ id: 'inspect', label: '검사관이 양식과 맞춰 봄', state: 'done', detail: answer.fixed.length ? `고친 곳 ${answer.fixed.length}` : '고칠 것 없음' })
    } catch (e) {
      review = { fixed: [], ask: [], remain: [], skipped: `검사관이 답하지 못해 쓴 그대로 보여 줍니다 (${e instanceof Error ? e.message : String(e)})` }
      step({ id: 'inspect', label: '검사관이 답하지 못해 쓴 그대로 둠', state: 'warn' })
    }
    step({ id: 'restore', label: '가명을 실명으로 되돌리고 양식과 다시 대조하는 중', state: 'run' })
    review.remain = checkAgainstForm(formParas, final.items).map(findingLine)

    // 가린 채로 돌려받은 양식 글(전화번호 등이 가려진 안내 문구)은 원래 글로 되돌린다.
    // 지난 학생 이름이 든 글은 되돌리지 않는다 — 옛 이름이 새 문서에 다시 들어가면 안 된다.
    const original = new Map<string, string>()
    const remember = (t: string): void => {
      const h = hide(t)
      if (h !== t && !found.some((n) => t.includes(n))) original.set(h.replace(/\s+/g, ' ').trim(), t)
    }
    layout.blocks.forEach((b) => remember(b.text))
    layout.boxes.forEach((b) => b.text.split('\n').forEach(remember))
    layout.tables.forEach((t) => t.rows.forEach((r) => r.forEach(remember)))
    const back = (t: string): string => original.get(t.replace(/\s+/g, ' ').trim()) ?? veil.unmask(t)
    const items: DocItem[] = final.items.map((it) =>
      it.kind === 'p' ? { ...it, text: back(it.text) } : { ...it, rows: it.rows.map((r) => r.map(back)) }
    )
    const un = (s: string): string => veil.unmask(s)
    review = {
      ...review,
      fixed: review.fixed.map(un),
      ask: review.ask.map((a) => ({ q: un(a.q), hint: un(a.hint) })),
      remain: review.remain.map(un)
    }
    step({ id: 'restore', label: '가명을 실명으로 되돌리고 양식과 다시 대조함', state: 'done', detail: review.remain.length ? `양식과 다른 곳 ${review.remain.length}` : '' })
    const forcedList = [...forced]
    return { ok: true, items, note: veil.unmask(final.note), sentToAi: sent, review, ...(forcedList.length ? { forced: forcedList } : {}) }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), prompt)
  }
}

/* ---------- 발표자료 ---------- */

export interface SlideDraftInput {
  topic: string
  audience: string
  count: number
  minutes: number
  material: string
  notes: boolean
}

/**
 * 발표자료의 내용(슬라이드마다 제목·글·발표 메모)을 짠다. 모양은 프로그램이 입힌다.
 * 주제 · 대상 · 자료의 이름 · 연락처는 가명으로 바꿔 보내고, 받은 슬라이드의 칸마다 되돌린다. 화면에서 끌 수 있다(hide).
 */
export async function draftSlides(
  settings: LocalSettings,
  input: SlideDraftInput,
  schoolName: string,
  override?: ModelChoice,
  hide = true
): Promise<{ ok: boolean; deck?: Deck; error?: string; hidden?: string }> {
  const veil = hide ? openVeil() : null
  const cut = input.material.trim().slice(0, 24000)
  if (veil) await scout(veil, [input.topic, input.audience, cut])
  const cover = (t: string): string => (veil ? veil.mask(t) : t)
  const shown = { topic: cover(input.topic), audience: cover(input.audience), material: cover(cut) }
  if (veil?.leaks.size) return { ok: false, error: veil.leakText() }
  const count = Math.min(30, Math.max(3, Math.round(input.count) || 8))
  const prompt = `당신은 대한민국 학교에서 연수·설명회 발표자료를 잘 만드는 교사입니다.${schoolName ? `
학교명은 '${schoolName}' 입니다.` : ''}

다음 주제로 발표 슬라이드 ${count}장 안팎의 내용을 짜 주세요.
- 주제: ${shown.topic}
- 듣는 사람: ${shown.audience || '교사'}${input.minutes ? `
- 발표 시간: 약 ${input.minutes}분` : ''}

슬라이드 모양은 다음 가운데서 고르세요.
- "표지": 첫 장. 제목과 부제(날짜·부서 등)
- "구역": 큰 단락이 바뀔 때 쓰는 간지. 제목과 짧은 부제
- "목록": 제목과 글머리표 3~6줄. 한 줄은 40자 안쪽의 짧은 문장
- "카드": 단계·영역처럼 나란히 놓을 2~4가지. 카드마다 짧은 제목과 한두 문장
- "표": 일정·비교처럼 칸이 있는 내용. 첫 줄은 머리 칸, 4열·7행 이내
- "마무리": 마지막 장. "감사합니다" 또는 질의응답 안내와 문의처

반드시 지킬 것:
- [자료]에 있는 사실만 쓰세요. 자료에 없는 날짜·숫자·법 조항·통계를 지어내지 마세요. 자료가 부족하면 일반적인 안내 수준으로만 쓰세요.
- 한 장에 글을 많이 넣지 마세요. 넘치면 두 장으로 나누세요.
- 학교 문서 말투로, 명사형 종결("~함", "~하기")이나 짧은 문장을 쓰세요.${input.notes ? `
- "메모"에는 발표자가 그 장을 넘기며 읽을 말을 2~4문장의 존댓말로 쓰세요.` : `
- "메모"는 비워 두세요.`}
- '사람1', '연락처1', '○○○' 처럼 가려진 것은 글자 그대로 쓰세요.

JSON 형식:
{"제목":"발표 제목","슬라이드":[
 {"모양":"표지","제목":"","부제":"","메모":""},
 {"모양":"목록","제목":"","내용":["",""],"메모":""},
 {"모양":"카드","제목":"","카드":[{"제목":"","내용":""}],"메모":""},
 {"모양":"표","제목":"","표":[["머리1","머리2"],["",""]],"메모":""},
 {"모양":"마무리","제목":"감사합니다","부제":"","메모":""}
]}

--- 자료 ---
${shown.material || '(따로 준 자료가 없습니다. 주제에 맞는 일반적인 구성으로 짜 주세요.)'}`

  try {
    const raw = await callModel(settings, 'scenario', override, prompt, true)
    const deck = normalizeDeck(veil ? veil.unmaskDeep(parseJson(raw)) : parseJson(raw), input.topic)
    if (!deck.slides.length) return { ok: false, error: '슬라이드를 만들지 못했습니다. 다시 해 보세요.' }
    return { ok: true, deck, ...(veil?.summary() ? { hidden: veil.summary() } : {}) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/* ---------- 업무 도우미 · 일반 대화 (받는 대로 보여 준다) ---------- */

/** 업무 도우미가 함께 실어 보내는 근거 글의 총량 상한 */
const CHAT_BUDGET = 28000
/** 기억하는 최근 마디 수. 너무 길면 느리고 비싸다. */
const CHAT_HISTORY = 16
/** 한 번 답을 기다리는 최대 시간 */
export const CHAT_TIMEOUT = 10 * 60 * 1000

/** 파일 그대로 보내는 사진 · PDF */
export interface BinPart {
  mime: string
  data: string
  /** 이번 질문이 아니라 앞 마디에서 올린 것 */
  old?: boolean
}

export interface RichTurn {
  role: 'user' | 'assistant'
  text: string
  files: BinPart[]
}

const BIN_MIME = new Set(['application/pdf', ...Object.values(CHAT_IMAGE_TYPES)])

/** 대화가 길어 AI 에 보내지 않는 앞 마디 수 */
export const droppedTurns = (history: ChatSendTurn[]): number => {
  const all = (Array.isArray(history) ? history : []).filter((t) => t && (t.role === 'user' || t.role === 'assistant'))
  let from = Math.max(0, all.length - CHAT_HISTORY)
  while (from && from < all.length && all[from].role !== 'user') from++
  return from
}

/**
 * 화면이 보낸 대화를 모델에 보낼 모양으로. 올린 파일은 그 마디에 함께 싣는다 — 다음 질문에서도 AI 가 파일을 볼 수 있게.
 * 글로 뽑은 파일은 글로, 사진 · 스캔 PDF 는 이 PC 의 파일을 다시 읽어 그대로. 파일 그대로 보내는 것은 최근 것부터 한도까지.
 * 구독 로그인(viaSub)이면 사진 · PDF 의 원래 이름은 적지 않고(학생 이름이 있을 수 있다), 구독으로 보낼 수 있는 형식만 싣는다.
 */
export function richTurns(history: ChatSendTurn[], provider: Provider, query = '', onLong?: (name: string, how: 'match' | 'spread', used: number, total: number) => void, viaSub = false): RichTurn[] {
  const all = (Array.isArray(history) ? history : []).filter((t) => t && (t.role === 'user' || t.role === 'assistant'))
  const list = all.slice(-CHAT_HISTORY)
  const asked = askedOf(all, query)
  // 이번 질문에 새로 올린 것 — 앞 마디에서 이어 싣는 것과 가른다
  const fresh = new Set(list[list.length - 1]?.attachments ?? [])
  // Claude · Gemini 는 첫 마디가 반드시 user 여야 한다. 잘려서 assistant 로 시작하면 앞을 버린다.
  while (list.length && list[0].role !== 'user') list.shift()
  // 오래된 마디는 잘라도, 그때 올린 파일(양식 · 자료)은 잊지 않게 남는 첫 질문에 함께 싣는다
  const kept = new Set(list)
  const carried = all
    .filter((t) => !kept.has(t))
    .flatMap((t) => (Array.isArray(t.attachments) ? t.attachments : []))
    .filter((a, i, arr) => arr.findIndex((b) => b.name === a.name) === i)
  if (carried.length && list.length) {
    const names = new Set((list[0].attachments ?? []).map((a) => a.name))
    list[0] = { ...list[0], attachments: [...carried.filter((a) => !names.has(a.name)), ...(list[0].attachments ?? [])] }
  }
  let room = CHAT_MAX_BINARY
  const out: RichTurn[] = []
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i]
    const notes: string[] = []
    const files: BinPart[] = []
    for (const a of Array.isArray(t.attachments) ? t.attachments : []) {
      if (a.kind === 'text') {
        // 긴 파일은 이번 질문과 맞는 대목만 — 질문이 바뀌면 대목도 바뀐다 (3.9.12~)
        const p = pickPassages(String(a.text ?? ''), asked.q, asked.prior, CHAT_MAX_TEXT)
        if (p.how !== 'all') onLong?.(a.name, p.how, p.used, p.total)
        notes.push(
          `[올린 파일: ${a.name}${p.how === 'all' ? '' : ` — 전체 ${p.total.toLocaleString()}자 가운데 ${p.how === 'match' ? '이번 질문과 맞는 대목' : '처음부터 끝까지 고르게 뽑은 대목'} ${p.used.toLocaleString()}자만 실음. 실린 곳에 답이 없으면 "없다"고 단정하지 말고, 실리지 않은 곳에 있을 수 있다고 밝힌 뒤 찾을 낱말을 물으세요`}]\n${p.body}`
        )
        continue
      }
      const mime = String(a.mime ?? '')
      const p = String(a.path ?? '')
      const named = viaSub ? '' : `: ${a.name}`
      let size = 0
      try {
        size = p && fs.statSync(p).isFile() ? fs.statSync(p).size : 0
      } catch {
        size = 0
      }
      if (!BIN_MIME.has(mime) || !size) {
        notes.push(`[올린 파일${named} — 이 PC 에서 파일을 찾을 수 없어 빼고 보냅니다]`)
      } else if (viaSub && !SUB_FILE_TYPES[mime]) {
        notes.push('[올린 사진 — 구독 로그인으로는 이 형식의 사진을 보내지 못해 빼고 보냅니다. 볼 수 없다고 먼저 알리고, JPG · PNG 로 바꿔 올려 달라고 하세요]')
      } else if (/heic|heif/.test(mime) && provider !== 'gemini') {
        notes.push(`[올린 사진: ${a.name} — 이 AI 는 HEIC 사진을 읽지 못해 빼고 보냅니다. JPG · PNG 로 바꿔 올려 주세요]`)
      } else if (size > CHAT_MAX_FILE || size > room) {
        notes.push(`[올린 파일${named} — 한 번에 보내는 크기 한도를 넘어 이번에는 빼고 보냅니다]`)
      } else {
        room -= size
        files.push({ mime, data: fs.readFileSync(p).toString('base64'), ...(fresh.has(a) ? {} : { old: true }) })
        notes.push(`[올린 ${mime === 'application/pdf' ? 'PDF' : '사진'}${named} — ${viaSub && !subTakesFiles(provider) ? '구독 로그인으로는 보내지 못함' : '파일을 함께 보냅니다'}]`)
      }
    }
    const content = String(t.content ?? '')
    const text = [...notes, content].filter((x) => x.trim()).join('\n\n')
    if (!text.trim() && !files.length) continue
    out.unshift({ role: t.role, text, files })
  }
  // 같은 쪽 마디가 잇달아 오면 하나로 (Claude 는 번갈아 와야 한다)
  const merged: RichTurn[] = []
  for (const t of out) {
    const last = merged[merged.length - 1]
    if (last && last.role === t.role) {
      last.text = [last.text, t.text].filter(Boolean).join('\n\n')
      last.files.push(...t.files)
    } else merged.push({ ...t, files: [...t.files] })
  }
  while (merged.length && merged[0].role !== 'user') merged.shift()
  return merged
}

/** 엑셀 · 표로 달라고 할 때 — 답의 Markdown 표를 화면의 [엑셀로 저장] 이 그대로 .xlsx 로 만든다 */
const XLSX_RULE =
  '엑셀 · 표로 달라고 하면 Markdown 표(첫 줄 머리글, 둘째 줄 |---|)로 답하세요. 답 아래 [엑셀로 저장] 단추가 그 표를 엑셀 파일로 만들어 주므로 "엑셀 파일은 만들 수 없다" 고 하지 마세요. 표가 여럿이면 표마다 바로 위에 ### 제목을 달면 시트 이름이 됩니다. 칸 안에서는 줄을 바꾸지 말고 " / " 로 나눕니다.'

/** 한글 · 문서로 달라고 할 때 — 답 아래 [한글로 저장] 이 그 답을 .hwpx 로 만든다 */
const HWP_RULE =
  '한글 · 문서(보고서 · 공문 · 안내문)로 달라고 하면 # 제목, ## 소제목, 목록, 표를 갖춘 깔끔한 Markdown 으로 답하세요. 답 아래 [한글로 저장] 단추가 그 답을 한글 파일로 만들어 주므로 "한글 파일은 만들 수 없다" 고 하지 말고, 답 끝에 한 번만 그 단추를 알려 주세요. 불필요한 이모지는 쓰지 않습니다.'

/** 업무 도우미 지침 — 근거를 예산 안에서 담고, 실제로 담긴 것만 출처로 남긴다 */
export function workSystem(jobTitle: string, mine: string, sources: SourceItem[], today: string, forms: string[], veil: Veil | null = null, ask?: { q: string; prior: string[] }): { system: string; used: string[]; hid: number } {
  let used = 0
  let hid = 0
  const blocks: string[] = []
  const usedLabels: string[] = []
  for (let i = 0; i < sources.length; i++) {
    if (used >= CHAT_BUDGET) break
    const room = Math.min(CHAT_BUDGET - used, sources[i].room ?? 5000)
    const r = sourceBody(sources[i], room, veil, ask)
    const body = r.body
    hid += r.hid
    blocks.push(`[${usedLabels.length + 1}] ${r.label}\n${body}`)
    usedLabels.push(sources[i].label)
    used += body.length
  }

  const refs = blocks.length
    ? `--- 참고 자료 ---\n${blocks.join('\n\n')}`
    : '(이번 질문과 맞아떨어지는 보관 자료를 찾지 못했습니다. 일반적인 안내로 돕되, 보관 자료에는 없다는 점을 밝히세요.)'

  const system = `당신은 대한민국 학교의 '${jobTitle}' 업무를 돕는 성실한 도우미입니다.${mine ? `
담당자가 맡은 일로 고른 것: ${mine.slice(0, 600)}` : ''}
아래 [참고 자료]는 이 담당자가 프로그램에 보관해 둔 공문·업무·일지 중 지금 질문과 관련 있어 보이는 것들입니다.
"도움자료:" 로 시작하는 것은 교육청이 업무마다 엮어 둔 학교업무 도움자료 폴더의 파일 목록입니다.
"나이스" 로 시작하는 것은 나이스(교육정보 개방 포털)에서 받은 이 학교의 급식 · 학사일정이고, "내 시간표" · "우리 반 시간표" 는
담당자가 불러온 학교 시간표에서 뽑은 것입니다. 급식 · 일정 · 수업 시간을 물으면 이것을 그대로 근거로 답하세요.
「업무 단계 · 마감」 은 담당자가 업무마다 적어 둔 할 일(단계)과 그 날짜입니다. 기한 · 할 일을 물으면 이것을 근거로 가까운 날부터 답하세요.
"지난번에는 …" 으로 적힌 날짜는 작년 · 전임자의 날짜라 이번 기한으로 말하지 마세요. 업무번호는 프로그램이 쓰는 번호이니 답에는 적지 마세요.
공문은 본문과 첨부를 "=== 본문: … ===", "=== 첨부: … ===" 로 나눠 함께 싣습니다. 제출 서식 · 일정 · 대상 · 금액은 첨부에 있을 때가 많으니 첨부까지 읽고, 첨부에서 찾은 내용은 어느 첨부인지 이름을 밝히세요.
담당자가 대화에 올린 파일은 그 마디 안에 [올린 파일: 이름] 으로 들어 있고, 사진 · 스캔 PDF 는 파일 그대로 함께 보냅니다.

답변 규칙:
- 참고 자료에 근거가 있으면 그 내용을 우선으로 삼고, 문장 끝에 [1] [2] 처럼 근거 번호를 답니다.
- 참고 자료에 없는 내용이면 일반적인 학교 행정 상식으로 도울 수 있습니다. 단, 그때는 "보관된 자료에는 없고 일반적인 안내입니다"라고 밝히세요.
- 확실하지 않으면 모른다고 말하고, 어디를 확인하면 되는지 알려 주세요.
- 학생 실명·주민번호·연락처 같은 개인정보를 새로 지어내지 마세요.
${veil ? `- ${VEIL_NOTE}` : '- 참고 자료의 ○○○ 는 프로그램이 이름·연락처를 가린 것입니다. 이름이나 전화번호를 물으면 가려져 있으니 답 아래 [원본 보기] 에서 확인하라고 안내하세요.'}
- 도움자료는 파일 이름만 있고 내용은 모릅니다. 파일 내용을 지어내지 말고, 쓸 만한 파일(업무흐름도·계획 예시·서식 등)의 이름을 짚어
  "자료 폴더를 열어 보세요" 라고 안내하세요. 폴더 주소는 답 아래에 버튼으로 따로 나오므로 적지 않아도 됩니다.
- ${XLSX_RULE}
- ${HWP_RULE}
- 한국어로, 담당자가 바로 활용할 수 있도록 간결하고 실무적으로 답하세요.

${actionGuide(today)}

${docGuide(forms)}

${flowGuide()}

${refs}`
  return { system, used: usedLabels, hid }
}

/** 일반 대화 지침 — 보관 자료는 싣지 않고, 선생님이 준 지침을 앞에 둔다 */
export function freeSystem(instruction: string, today: string, hidden = false): string {
  const rule = instruction.trim()
  return [
    `당신은 대한민국 학교 선생님을 돕는 AI 입니다. 오늘은 ${today} 입니다.`,
    rule ? `--- 선생님이 정한 지침 (이 대화 내내 따릅니다. 아래 기본 규칙과 부딪히면 이 지침을 따릅니다) ---\n${rule}\n--- 지침 끝 ---` : '',
    [
      '기본 규칙:',
      '- 한국어로 답합니다.',
      '- 선생님이 올린 파일은 그 마디 안에 [올린 파일: 이름] 으로 들어 있고, 사진 · 스캔 PDF 는 파일 그대로 함께 보냅니다. 그 내용을 근거로 삼고, 파일에 없는 내용을 지어내지 않습니다.',
      '- 학생 실명 · 연락처 같은 개인정보를 새로 지어내지 않습니다.',
      ...(hidden ? [`- ${VEIL_NOTE}`] : []),
      '- 그림 · 사진을 만들어 달라는 부탁에는 그림은 만들 수 없다고 말하고, 글로 도울 방법을 제안합니다.',
      '- 흐름도(워크플로우)를 그려 달라고 하면, 글로 차례를 정리해 주고 그림은 위의 [업무 도우미] 로 바꿔 부탁하면 그려진다고 알려 줍니다.',
      '- 표 · 목록이 읽기 좋으면 Markdown 으로 씁니다.',
      `- ${XLSX_RULE}`,
      `- ${HWP_RULE}`
    ].join('\n')
  ]
    .filter(Boolean)
    .join('\n\n')
}

export interface StreamResult {
  text: string
  finish: string
  stopped: boolean
  /** 인터넷에서 찾았으면 */
  web?: WebInfo
}

/** 검색을 켜고 보내는 한 번 */
interface WebRun {
  got: WebCollect
  /** 찾기 시작함(false) · 찾음(true) */
  onSearch: (done?: boolean) => void
}

/** 검색을 붙여 보냈더니 서비스가 거절함 (못 쓰는 모델 · 무료 키 · 관리자가 끔) */
class WebRefused extends Error {}
const WEB_REFUSED_WHY = '이 모델이나 키로는 인터넷 검색을 쓸 수 없습니다. Gemini 무료 키는 검색이 되지 않습니다'
/** 거절당한 서비스 · 모델은 잠시 검색을 붙이지 않는다 (질문마다 두 번씩 보내지 않게) */
const WEB_OFF_MS = 10 * 60 * 1000
const webOffUntil = new Map<string, number>()
/** 답 하나에 찾는 횟수 상한 */
const WEB_MAX = 5

type OnText = (full: string) => void

/** 자동 모델이 정한 요청별 값 — 자동이 아니면 비어 있다 */
export interface StreamExtras {
  /** OpenAI reasoning_effort */
  effort?: Effort
  /** Gemini generationConfig.thinkingConfig.thinkingLevel */
  thinkingLevel?: ThinkingLevel
}

async function streamOpenai(key: string, model: string, system: string, turns: RichTurn[], temperature: number | null, onText: OnText, signal: AbortSignal, extras?: StreamExtras): Promise<string> {
  const messages: unknown[] = []
  if (system) messages.push({ role: 'system', content: system })
  for (const t of turns) {
    if (t.role === 'user' && t.files.length) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: t.text || '(파일을 보냅니다)' },
          ...t.files.map((f) =>
            f.mime.startsWith('image/')
              ? { type: 'image_url', image_url: { url: `data:${f.mime};base64,${f.data}` } }
              : // 파일 이름에 학생 이름이 들어 있을 수 있어 보내지 않는다
                { type: 'file', file: { filename: 'document.pdf', file_data: `data:${f.mime};base64,${f.data}` } }
          )
        ]
      })
    } else messages.push({ role: t.role, content: t.text })
  }
  const body = (o: { temp: boolean; effort: boolean }): string =>
    JSON.stringify({ model, messages, stream: true, ...(o.temp ? { temperature } : {}), ...(o.effort && extras?.effort ? { reasoning_effort: extras.effort } : {}) })
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
  const res = await openaiPost(model, headers, body, { temp: temperature !== null && openaiSupportsTemperature(model), effort: !!extras?.effort }, signal)
  if (!res.ok) throw new Error(await describeHttpError(res, 'OpenAI'))
  let text = ''
  let finish = ''
  await readSse(res, (data) => {
    if (data === '[DONE]') return
    let d: { choices?: { delta?: { content?: string }; finish_reason?: string | null }[]; error?: { message?: string } }
    try {
      d = JSON.parse(data)
    } catch {
      return
    }
    if (d.error) throw new Error(`OpenAI 오류: ${d.error.message ?? ''}`)
    const c = d.choices?.[0]
    if (c?.delta?.content) {
      text += c.delta.content
      onText(text)
    }
    if (c?.finish_reason) finish = c.finish_reason
  })
  return finish
}

async function streamGemini(settings: LocalSettings, model: string, system: string, turns: RichTurn[], temperature: number | null, onText: OnText, signal: AbortSignal, extras?: StreamExtras, web?: WebRun): Promise<string> {
  const mode = geminiModeOf(settings)
  const body = (withThinking: boolean): string =>
    JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: turns.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        // 그림 · PDF 를 먼저, 글을 뒤에 (Google 이 권하는 차례)
        parts: [...t.files.map((f) => ({ inlineData: { mimeType: f.mime, data: f.data } })), ...(t.text ? [{ text: t.text }] : [])]
      })),
      ...(web ? { tools: [mode === 'key' ? { google_search: {} } : { googleSearch: {} }] } : {}),
      generationConfig: {
        // Gemini 3.6 Flash 이후 · 3.5 Flash-Lite 는 temperature 를 받지 않는다
        ...(temperature !== null && !isModernGemini(model) ? { temperature } : {}),
        // 자동 모델이 정한 생각 정도 (생각 요약 includeThoughts 는 켜지 않는다)
        ...(withThinking && extras?.thinkingLevel ? { thinkingConfig: { thinkingLevel: extras.thinkingLevel } } : {})
      }
    })
  let think = !!extras?.thinkingLevel && !geminiNoThinking.has(model)
  let res: Response
  for (;;) {
    res = await geminiFetch(settings, model, 'streamGenerateContent', body(think), signal, !web)
    if (res.ok || res.status !== 400 || !think) break
    const txt = await res.text().catch(() => '')
    // 생각 정도를 못 받는 모델이면 빼고 다시, 이후 요청에도 안 보낸다
    if (/thinking/i.test(txt)) {
      geminiNoThinking.add(model)
      think = false
      continue
    }
    if (web) throw new WebRefused(txt.slice(0, 200))
    throw new Error(await describeHttpError(new Response(txt, { status: res.status }), 'Gemini', mode))
  }
  // 무료 키는 검색이 안 되어 429 · 403 이 온다 — 검색 없이 다시
  if (!res.ok && web) throw new WebRefused(String(res.status))
  if (!res.ok) throw new Error(await describeHttpError(res, 'Gemini', mode))
  let text = ''
  let finish = ''
  let blocked = ''
  await readSse(res, (data) => {
    let d: {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string; groundingMetadata?: unknown }[]
      promptFeedback?: { blockReason?: string }
      error?: { message?: string }
    }
    try {
      d = JSON.parse(data)
    } catch {
      return
    }
    if (d.error) throw new Error(`Gemini 오류: ${d.error.message ?? ''}`)
    const c = d.candidates?.[0]
    let grew = false
    for (const p of c?.content?.parts ?? []) {
      if (!p.thought && p.text) {
        text += p.text
        grew = true
      }
    }
    if (grew) onText(text)
    if (web && c?.groundingMetadata) {
      takeGrounding(web.got, c.groundingMetadata, text)
      web.onSearch()
    }
    if (c?.finishReason) finish = c.finishReason
    if (d.promptFeedback?.blockReason) blocked = d.promptFeedback.blockReason
  })
  if (blocked) throw new Error(`Gemini 가 이 요청에 답하기를 거절했습니다 (${blocked}).`)
  return finish
}

/** 인터넷 검색을 켠 OpenAI — Responses API. 대화는 OpenAI 서버에 남기지 않는다(store: false) */
async function streamOpenaiWeb(key: string, model: string, system: string, turns: RichTurn[], temperature: number | null, onText: OnText, signal: AbortSignal, web: WebRun, extras?: StreamExtras): Promise<string> {
  const input = turns.map((t) =>
    t.role === 'user' && t.files.length
      ? {
          role: 'user',
          content: [
            { type: 'input_text', text: t.text || '(파일을 보냅니다)' },
            ...t.files.map((f) =>
              f.mime.startsWith('image/')
                ? { type: 'input_image', image_url: `data:${f.mime};base64,${f.data}` }
                : { type: 'input_file', filename: 'document.pdf', file_data: `data:${f.mime};base64,${f.data}` }
            )
          ]
        }
      : { role: t.role, content: t.text }
  )
  const body = (o: { temp: boolean; effort: boolean }): string =>
    JSON.stringify({
      model,
      ...(system ? { instructions: system } : {}),
      input,
      stream: true,
      store: false,
      tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }],
      max_tool_calls: WEB_MAX * 2,
      ...(o.temp ? { temperature } : {}),
      ...(o.effort && extras?.effort ? { reasoning: { effort: extras.effort } } : {})
    })
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
  let res: Response
  try {
    res = await openaiPost(model, headers, body, { temp: temperature !== null && openaiSupportsTemperature(model), effort: !!extras?.effort }, signal, OPENAI_RESPONSES_URL)
  } catch (e) {
    if (signal.aborted) throw e
    throw new WebRefused(e instanceof Error ? e.message : String(e))
  }
  if (!res.ok) throw new WebRefused(String(res.status))
  let text = ''
  let finish = ''
  /** 지금 받는 글 조각이 전체 글에서 시작하는 자리 — 출처 자리는 조각 안에서 센다 */
  let part = ''
  let base = 0
  await readSse(res, (data) => {
    let d: {
      type?: string
      delta?: string
      message?: string
      item_id?: string
      content_index?: number
      annotation?: { type?: string; url?: string; title?: string; end_index?: number }
      item?: { type?: string; action?: { type?: string; query?: string; queries?: string[] } }
      response?: { error?: { message?: string } | null; incomplete_details?: { reason?: string } | null }
    }
    try {
      d = JSON.parse(data)
    } catch {
      return
    }
    if (d.type === 'error') throw new Error(`OpenAI 오류: ${d.message ?? ''}`)
    if (d.type === 'response.failed') throw new Error(`OpenAI 오류: ${d.response?.error?.message ?? ''}`)
    if ((d.type === 'response.output_text.delta' || d.type === 'response.refusal.delta') && d.delta) {
      const id = `${d.item_id ?? ''}/${d.content_index ?? 0}`
      if (id !== part) {
        if (text.trim()) text = `${text.trimEnd()}\n\n`
        part = id
        base = text.length
      }
      text += d.delta
      onText(text)
    } else if (d.type === 'response.output_text.annotation.added' && d.annotation?.type === 'url_citation') {
      const ref = addSource(web.got, d.annotation.url, d.annotation.title)
      if (ref >= 0) web.got.marks.push({ at: base + pointToIndex(text.slice(base), Number(d.annotation.end_index) || 0), refs: [ref] })
    } else if (d.type === 'response.web_search_call.in_progress' || d.type === 'response.web_search_call.searching') web.onSearch(false)
    else if (d.type === 'response.output_item.done' && d.item?.type === 'web_search_call') {
      for (const q of d.item.action?.queries ?? [d.item.action?.query]) addQuery(web.got, q)
      web.onSearch()
    } else if (d.type === 'response.completed') finish = 'stop'
    else if (d.type === 'response.incomplete') finish = d.response?.incomplete_details?.reason === 'max_output_tokens' ? 'length' : 'incomplete'
  })
  if (!finish) throw new Error('OpenAI 와의 연결이 답 도중에 끊겼습니다. 다시 해 보세요.')
  return finish
}

/** Claude 답의 한 덩어리 — 검색이 길어 잠시 멈추면(pause_turn) 받은 그대로 돌려보내 이어 받는다 */
type ClaudeBlock = Record<string, unknown> & { type?: string; text?: string; citations?: unknown[]; name?: string; input?: unknown }

async function streamClaude(key: string, model: string, system: string, turns: RichTurn[], temperature: number | null, onText: OnText, signal: AbortSignal, web?: WebRun): Promise<string> {
  const messages: unknown[] = turns.map((t) => ({
    role: t.role,
    content: t.files.length
      ? [
          ...t.files.map((f) =>
            f.mime === 'application/pdf'
              ? { type: 'document', source: { type: 'base64', media_type: f.mime, data: f.data } }
              : { type: 'image', source: { type: 'base64', media_type: f.mime, data: f.data } }
          ),
          { type: 'text', text: t.text || '(파일을 보냅니다)' }
        ]
      : t.text
  }))
  let text = ''
  let finish = ''
  let searched = false
  for (let round = 0; ; round++) {
    const res = await httpFetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        // 검색하면 생각과 찾은 말도 이 안에서 쓴다
        max_tokens: web ? 16000 : MAX_OUTPUT_TOKENS,
        stream: true,
        ...(system ? { system } : {}),
        ...(temperature !== null && claudeTakesTemperature(model) ? { temperature } : {}),
        ...(web ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: WEB_MAX, user_location: { type: 'approximate', timezone: 'Asia/Seoul' } }] } : {}),
        messages
      })
    })
    if (!res.ok && web && !round) throw new WebRefused(String(res.status))
    if (!res.ok) throw new Error(await describeHttpError(res, 'Claude'))
    finish = ''
    const blocks: ClaudeBlock[] = []
    const json = new Map<number, string>()
    await readSse(res, (data) => {
      let d: {
        type?: string
        index?: number
        content_block?: ClaudeBlock
        delta?: { type?: string; text?: string; stop_reason?: string; partial_json?: string; thinking?: string; signature?: string; citation?: { url?: string; title?: string } }
        error?: { message?: string }
      }
      try {
        d = JSON.parse(data)
      } catch {
        return
      }
      if (d.type === 'error') throw new Error(`Claude 오류: ${d.error?.message ?? ''}`)
      const i = d.index ?? 0
      const b = blocks[i]
      if (d.type === 'content_block_start' && d.content_block) {
        blocks[i] = { ...d.content_block }
        if (d.content_block.type === 'server_tool_use') web?.onSearch(false)
        if (d.content_block.type === 'web_search_tool_result') {
          searched = true
          web?.onSearch()
        }
      } else if (d.type === 'content_block_delta' && d.delta) {
        const x = d.delta
        if (x.type === 'text_delta' && x.text) {
          // 찾기 전에 한 말과 찾은 뒤의 답이 한 줄로 붙지 않게
          if (searched && text.trim()) text = `${text.trimEnd()}\n\n`
          searched = false
          text += x.text
          if (b) b.text = `${b.text ?? ''}${x.text}`
          onText(text)
        } else if (x.type === 'citations_delta' && b) {
          b.citations = [...(b.citations ?? []), x.citation]
        } else if (x.type === 'input_json_delta') json.set(i, `${json.get(i) ?? ''}${x.partial_json ?? ''}`)
        else if (x.type === 'thinking_delta' && b) b.thinking = `${b.thinking ?? ''}${x.thinking ?? ''}`
        else if (x.type === 'signature_delta' && b) b.signature = `${b.signature ?? ''}${x.signature ?? ''}`
      } else if (d.type === 'content_block_stop' && b) {
        if (json.get(i)) {
          try {
            b.input = JSON.parse(json.get(i)!)
          } catch {
            // 끊긴 입력 — 그대로 둔다
          }
        }
        if (web && b.type === 'server_tool_use' && b.name === 'web_search') {
          addQuery(web.got, (b.input as { query?: string } | undefined)?.query)
          web.onSearch(false)
        }
        if (web && b.type === 'text' && b.citations?.length) {
          const refs = (b.citations as { url?: string; title?: string }[]).map((c) => addSource(web.got, c?.url, c?.title)).filter((n) => n >= 0)
          if (refs.length) web.got.marks.push({ at: text.length, refs: [...new Set(refs)] })
        }
      }
      if (d.type === 'message_delta' && d.delta?.stop_reason) finish = d.delta.stop_reason
    })
    if (finish !== 'pause_turn' || round >= 3) return finish
    messages.push({ role: 'assistant', content: blocks.filter(Boolean) })
  }
}

/**
 * 고른 서비스로 대화를 보내고 받는 대로 넘긴다. 멈추기(signal)로 끊으면 받은 데까지 돌려준다.
 * temperature 가 null 이면 보내지 않는다(서비스 기본값).
 */
export async function streamChat(
  settings: LocalSettings,
  feature: AiFeature,
  override: ModelChoice | undefined | null,
  system: string,
  turns: RichTurn[],
  temperature: number | null,
  onText: OnText,
  signal: AbortSignal,
  extras?: StreamExtras,
  /** 인터넷 검색 — 켜면 AI 가 필요할 때 찾는다. 못 쓰는 모델 · 키면 검색 없이 답한다 */
  opts?: { web?: boolean; onStep?: (s: WorkStep) => void }
): Promise<StreamResult> {
  const choice = resolveChoice(settings, feature, override)
  const key = keyFor(settings, choice.provider)
  if (!key) throw new Error(choice.provider === 'gemini' ? geminiMissingText(settings) : `${PROVIDER_LABEL[choice.provider]} API 키가 설정되지 않았습니다.`)
  let last = ''
  const seen: OnText = (full) => {
    last = full
    onText(full)
  }
  const step = opts?.onStep ?? ((): void => undefined)
  const viaSub = key === SUB_KEY && isSubProvider(choice.provider)
  const offKey = `${choice.provider}|${choice.model}|${key.slice(-6)}`
  // 검색을 쓸 수 있는 길인가 — 까닭이 있으면 AI 와 화면에 함께 알린다
  let whyOff = ''
  if (!opts?.web) whyOff = '선생님이 입력 칸 아래 [인터넷 검색] 을 꺼 두었습니다. 켜면 찾아볼 수 있습니다'
  else if (choice.provider === 'exaone') whyOff = 'K-EXAONE 은 인터넷 검색을 하지 못합니다. 다른 AI 를 고르면 됩니다'
  else if ((webOffUntil.get(offKey) ?? 0) > Date.now()) whyOff = WEB_REFUSED_WHY
  if (opts?.web && whyOff) step({ id: 'web', label: '인터넷 검색 없이 답함', state: 'warn', detail: whyOff })
  const got = newWebCollect()
  const web: WebRun | undefined = whyOff
    ? undefined
    : {
        got,
        onSearch: (done = true) => step({ id: 'web', label: done ? '인터넷에서 찾아봄' : '인터넷에서 찾는 중', state: done ? 'done' : 'run', detail: got.queries.slice(-3).join(' · ').slice(0, 120) })
      }
  const sysFor = (w: boolean): string => {
    // 지침을 비워 두고 부르는 쪽(opts 없음)은 그대로 둔다
    if (!opts) return system
    return `${system}\n\n${w ? WEB_ON : webOff(whyOff || WEB_REFUSED_WHY)}`
  }
  /** 모은 출처를 답에 단다 — 멈춘 답에도 */
  const wrap = (text: string): { text: string; web?: WebInfo } => {
    if (!got.queries.length && !got.sources.length) return { text }
    const r = applyCites(text, got)
    return { text: r.text, web: r.web }
  }
  try {
    if (key === SUB_KEY && isSubProvider(choice.provider)) {
      const reads = subTakesFiles(choice.provider)
      const sub: SubTurn[] = turns.map((t) => ({
        role: t.role,
        text: t.text,
        ...(t.files.length ? (reads ? { files: t.files.map((f) => ({ mime: f.mime, data: Buffer.from(f.data, 'base64'), ...(f.old ? { old: true } : {}) })) } : { dropped: t.files.length }) : {})
      }))
      if (reads && turns.some((t) => t.files.length)) {
        const cli = SUB_INFO[choice.provider].cli
        step(
          choice.provider === 'gemini'
            ? { id: 'subfiles', label: '사진 · PDF 는 이번 답에만 쓰는 임시 복사본으로 Antigravity 에 보냄', state: 'done', detail: '임시 복사본은 답을 받으면 지움 · Antigravity 프로그램은 자기 기록(.gemini 폴더)에 사본을 남김' }
            : { id: 'subfiles', label: `사진 · PDF 는 그림으로 바꿔 ${cli} 에 보냄`, state: 'done', detail: `PDF 는 쪽마다 그림 한 장 · 한 번에 그림 20장까지 · ${cli} 는 기록을 남기지 않게 부름` }
        )
      }
      const r = await runSub({ provider: choice.provider, model: subModel(settings, choice.model), system: sysFor(!!web), turns: sub, json: false, signal, onText: seen, ...(web ? { web: (q: string, done: boolean) => (addQuery(got, q), web.onSearch(done)) } : {}) })
      if (r.unread) step({ id: 'unread', label: '올린 파일을 다 열어 보지 않고 답함', state: 'warn', detail: r.unread })
      return { ...wrap(r.text), finish: r.stopped ? 'stopped' : 'stop', stopped: r.stopped }
    }
    const run = (w?: WebRun): Promise<string> => {
      const sys = sysFor(!!w)
      if (choice.provider === 'openai') return w ? streamOpenaiWeb(key, choice.model, sys, turns, temperature, seen, signal, w, extras) : streamOpenai(key, choice.model, sys, turns, temperature, seen, signal, extras)
      if (choice.provider === 'gemini') return streamGemini(settings, choice.model, sys, turns, temperature, seen, signal, extras, w)
      if (choice.provider === 'claude') return streamClaude(key, choice.model, sys, turns, temperature, seen, signal, w)
      return streamExaone(key, choice.model, sys, turns, temperature, seen, signal)
    }
    let finish: string
    try {
      finish = await run(web)
    } catch (e) {
      // 검색을 붙여서 거절당했으면 검색 없이 한 번 더. 그래도 안 되면 그 오류를 알린다(키 · 한도 문제)
      if (!(e instanceof WebRefused) || signal.aborted) throw e
      finish = await run()
      webOffUntil.set(offKey, Date.now() + WEB_OFF_MS)
      step({ id: 'web', label: '인터넷 검색 없이 답함', state: 'warn', detail: WEB_REFUSED_WHY })
    }
    return { ...wrap(last), finish, stopped: false }
  } catch (e) {
    if (signal.aborted) return { ...wrap(last), finish: 'stopped', stopped: true }
    throw e
  }
}

/** 라우터(싼 모델) 한 번 부르는 데 기다리는 시간 — 넘으면 기본값으로 */
const ROUTER_TIMEOUT = 6000

/** GPT 자동 — 애매한 질문만 gpt-6-luna 에게 한 번 물어 모델 · 강도를 정한다. 실패 · 시간 초과 · 이상한 답이면 null */
async function askRouter(key: string, text: string, prevAssistant: string, meta: ScoreMeta, signal: AbortSignal): Promise<OpenaiRoute | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ROUTER_TIMEOUT)
  const onAbort = (): void => ctrl.abort()
  signal.addEventListener('abort', onAbort)
  try {
    const raw = await openaiChat(key, GPT_CHEAP, routerPrompt(), [{ role: 'user', content: routerInput(text, prevAssistant, meta) }], true, { effort: 'low', signal: ctrl.signal })
    const parsed = parseRoute(raw)
    return parsed ? routeFromParsed(parsed) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', onAbort)
  }
}

/** 자동 모델 → 이번 질문에 쓸 실제 모델 · 요청별 값 · 화면에 보일 안내. Gemini 는 규칙만(AI 를 따로 부르지 않는다) */
async function autoRoute(
  key: string,
  provider: 'openai' | 'gemini',
  history: ChatSendTurn[],
  signal: AbortSignal
): Promise<{ model: string; extras: StreamExtras; label: string }> {
  const list = (Array.isArray(history) ? history : []).filter((t) => t && (t.role === 'user' || t.role === 'assistant'))
  const lastUser = [...list].reverse().find((t) => t.role === 'user')
  const atts = Array.isArray(lastUser?.attachments) ? lastUser!.attachments! : []
  const meta: ScoreMeta = { images: atts.filter((a) => a.kind === 'image').length, docs: atts.filter((a) => a.kind !== 'image').length }
  const sc = scoreTurns(list.map((t) => ({ role: t.role, content: String(t.content ?? '') })), meta)
  if (provider === 'gemini') {
    const g = decideGemini(sc.score)
    return { model: g.model, extras: { thinkingLevel: g.thinkingLevel }, label: g.label }
  }
  const r = decideOpenaiLocal(sc.text, sc.score, { ...meta, reasons: sc.reasons }) ?? (await askRouter(key, sc.text, sc.prevAssistant, meta, signal)) ?? OPENAI_FALLBACK
  return { model: r.model, extras: { effort: r.effort }, label: autoLabel(r.model, r.why) }
}

/** 업무 도우미 · 일반 대화 한 번 — 받는 대로 onText 로, 다 받으면 답을 */
export async function chatStream(
  settings: LocalSettings,
  req: ChatStreamRequest,
  extra: { sources: SourceItem[]; today: string; forms: string[]; mine: string; memory?: string },
  onText: OnText,
  signal: AbortSignal,
  /** 지금 하는 일을 화면에 알린다 (과정 줄 — 3.8.6~) */
  onStep?: (s: WorkStep) => void
): Promise<ChatStreamReply> {
  const step = onStep ?? ((): void => undefined)
  let choice = resolveChoice(settings, 'chat', req.model ?? null, true)
  // 올린 파일 — 글로 뽑은 것은 글로, 사진 · 스캔 PDF 는 이 PC 에서 다시 읽어 함께 싣는다
  const lastTurn = [...(Array.isArray(req.history) ? req.history : [])].reverse().find((t) => t && t.role === 'user')
  const atts = Array.isArray(lastTurn?.attachments) ? lastTurn!.attachments! : []
  if (atts.length) step({ id: 'files', label: `올린 파일 ${atts.length}개를 싣는 중`, state: 'run' })
  const longs = new Map<string, string>()
  const bySub = subOn(settings, choice.provider)
  const rawTurns = richTurns(req.history, choice.provider, req.query, (name, how, used, total) => longs.set(name, `${name}: ${total.toLocaleString()}자 중 ${used.toLocaleString()}자(${how === 'match' ? '질문과 맞는 대목' : '고르게 뽑음'})`), bySub)
  const dropped = droppedTurns(req.history)
  if (dropped) step({ id: 'history', label: `대화가 길어 앞의 ${dropped}마디는 빼고 보냄`, state: 'warn', detail: '올린 파일은 그대로 실음' })
  if (atts.length) {
    const bin = atts.filter((a) => a.kind !== 'text').length
    step({ id: 'files', label: `올린 파일 ${atts.length}개를 실음`, state: 'done', detail: [atts.length - bin ? `글 ${atts.length - bin}개` : '', bin ? (bySub && !subTakesFiles(choice.provider) ? `사진 · PDF ${bin}개는 구독 로그인으로 보내지 못해 뺌` : bySub && subPdfAsImages(choice.provider) ? `사진 · PDF ${bin}개는 그림으로(PDF 는 쪽마다)` : `사진 · PDF ${bin}개는 파일 그대로`) : ''].filter(Boolean).join(' · ') })
  }
  if (longs.size) step({ id: 'long', label: '긴 파일은 필요한 대목만 골라 실음', state: 'warn', detail: [...longs.values()].join(' · ') })
  if (!rawTurns.length || rawTurns[rawTurns.length - 1].role !== 'user') return { ok: false, answer: '', sources: [], error: '보낼 질문이 없습니다.' }
  // 이름 · 연락처를 가명으로 (3.9.15~) — 질문 · 이력 · 올린 글 · 기억 · 지침 · 자료까지 한 가명표로. 사진 · PDF 는 가릴 수 없다
  const free = req.mode === 'free'
  const asking = askedOf(req.history, req.query)
  const veil = req.hide === false ? null : chatVeil(String(req.chatId ?? ''))
  const cover = (t: string): string => (veil ? veil.mask(t) : t)
  const memory = String(extra.memory ?? '').trim()
  const instruction = String(req.instruction ?? '')
  let partial = false
  if (veil) {
    step({ id: 'mask', label: '이름 · 연락처를 가명으로 바꾸는 중', state: 'run' })
    // 출결 비고처럼 학교 자료에도 사람 이름이 적힌다 — 모두 본다 (공개 자료는 뒤로)
    const found = free ? [] : extra.sources.filter((s) => !s.guide).sort((a, b) => Number(!!a.open) - Number(!!b.open)).map((s) => cutSource(s, s.room ?? 5000, asking))
    partial = (await scout(veil, [...[...rawTurns].reverse().map((t) => t.text), instruction, memory, ...found], signal)).partial
  }
  const turns = rawTurns.map((t) => ({ ...t, text: cover(t.text) }))
  const shownHistory = veil && isAutoModel(choice.model) ? req.history.map((t) => ({ ...t, content: veil.mask(String(t?.content ?? '')) })) : req.history
  const stuck = (): ChatStreamReply | null => {
    if (!veil?.leaks.size) return null
    step({ id: 'mask', label: '가리지 못한 이름이 있어 보내지 않음', state: 'warn' })
    return { ok: false, answer: '', sources: [], error: veil.leakText() }
  }
  // 모델을 고르는 물음도 밖으로 나간다 — 그 전에 한 번 확인한다
  const early = stuck()
  if (early) return early
  // 자동 모델(GPT 자동 · Gemini 자동)이면 이번 질문에 쓸 실제 모델을 먼저 정한다
  let routed: { model: string; label: string } | undefined
  let extras: StreamExtras | undefined
  if (isAutoModel(choice.model)) {
    const key = keyFor(settings, choice.provider)
    if (key && key !== SUB_KEY && (choice.provider === 'openai' || choice.provider === 'gemini') && choice.model === AUTO_MODELS[choice.provider]) {
      step({ id: 'route', label: '질문에 알맞은 모델을 고르는 중', state: 'run' })
      try {
        const r = await autoRoute(key, choice.provider, shownHistory, signal)
        choice = { provider: choice.provider, model: r.model }
        extras = r.extras
        routed = { model: r.model, label: r.label }
        step({ id: 'route', label: '질문에 알맞은 모델을 고름', state: 'done', detail: r.label })
      } catch {
        choice = { provider: choice.provider, model: concreteDefault(settings, choice.provider) }
        step({ id: 'route', label: '모델을 고르지 못해 기본 모델로', state: 'warn', detail: choice.model })
      }
    } else choice = { provider: choice.provider, model: concreteDefault(settings, choice.provider) }
  }
  const work = free ? null : workSystem(String(req.jobTitle ?? ''), extra.mine, extra.sources, extra.today, extra.forms.map(cover), veil, asking)
  const sentInstruction = cover(instruction)
  const sentMemory = cover(memory)
  if (memory) step({ id: 'memory', label: '기억해 둔 것을 함께 보냄', state: 'done', detail: `${memory.split('\n').filter((l) => l.trim()).length}줄` })
  const NO_MEMORY = '\n\n(당신은 다음 대화까지 스스로 기억할 수 없습니다. 앞으로도 기억해 달라고 하면 기억했다고 하지 말고, 왼쪽 목록 아래 [늘 기억할 것] 에 적어 두면 모든 대화에서 알고 있게 된다고 알려 주세요.)'
  const base = `${free ? freeSystem(sentInstruction, extra.today, !!veil) : work!.system}${memory ? `\n\n--- 선생님이 늘 기억해 달라고 적어 둔 것 (선생님에 관한 사실과 선호. 이번 질문이나 이 대화의 지침과 부딪히면 그쪽을 따릅니다) ---\n${sentMemory}` : ''}${NO_MEMORY}${dropped ? `\n\n(대화가 길어 앞의 ${dropped}마디는 빠져 있습니다. 앞에서 한 말을 물으면 지어내지 말고, 그 부분이 보이지 않으니 다시 적어 달라고 하세요.)` : ''}`
  // 학생부 이야기일 때만 2026 기재 지식을 붙인다 (다른 질문에는 토큰을 쓰지 않는다)
  const lastAsk = [...(Array.isArray(req.history) ? req.history : [])].reverse().find((t) => t && t.role === 'user')
  const system = wantsSeteukKnowledge(String(lastAsk?.content ?? '')) ? `${base}

${SETEUK_CHAT_KNOWLEDGE}` : base
  if (veil) {
    const late = stuck()
    if (late) return late
    step({ id: 'mask', label: veil.summary() ? '이름 · 연락처를 가명으로 바꿔 보냄' : '가릴 이름 · 연락처 없음', state: partial ? 'warn' : 'done', detail: [veil.summary(), partial ? '글이 길어 뒷부분은 명단 · 규칙으로만 찾음' : ''].filter(Boolean).join(' · ') })
  } else step({ id: 'mask', label: '가리기를 꺼 두어 이름 · 연락처를 그대로 보냄', state: 'warn', detail: req.web === true ? '인터넷 검색은 함께 끔' : '' })
  // 가리지 않은 글이 검색어로 나가지 않게, 가리기를 끄면 검색도 하지 않는다
  const useWeb = req.web === true && !!veil
  try {
    // 구독 로그인은 모델을 공식 프로그램이 고르므로(기본), 쓰지도 않는 모델 이름을 적어 오해하게 하지 않는다
    const viaSub = keyFor(settings, choice.provider) === SUB_KEY
    const who = viaSub ? `${PROVIDER_LABEL[choice.provider]} 구독 로그인${settings.sub_use_model ? ` ${choice.model}` : ''}` : `${PROVIDER_LABEL[choice.provider]} ${choice.model}`.trim()
    step({ id: 'wait', label: `AI(${who}) 에게 보내고 답을 기다리는 중`, state: 'run', detail: work?.used.length ? `근거 ${work.used.length}건을 함께 보냄${work.hid ? ` · 이름 · 연락처 ${work.hid}곳은 가림` : ''}` : '' })
    let receiving = false
    const seen: OnText = (full) => {
      if (!receiving) {
        receiving = true
        step({ id: 'wait', label: `AI(${who}) 가 답을 쓰기 시작함`, state: 'done' })
        step({ id: 'recv', label: '답을 받는 중', state: 'run' })
      }
      onText(veil ? veil.stream(full) : full)
    }
    const r = await streamChat(settings, 'chat', choice, system, turns, free ? null : 0.2, seen, signal, extras, { web: useWeb, onStep: step })
    if (receiving) step({ id: 'recv', label: r.stopped ? '멈춘 곳까지 받음' : '답을 다 받음', state: r.stopped ? 'warn' : 'done', detail: `${r.text.trim().length.toLocaleString()}자` })
    if (!r.text.trim() && !r.stopped) return { ok: false, answer: '', sources: [], error: 'AI 가 빈 답을 보냈습니다. 다시 해 보거나 다른 모델을 골라 주세요.' }
    const cut = !r.stopped && /^(max_tokens|length|MAX_TOKENS)$/.test(r.finish)
    return {
      ok: true,
      answer: (veil ? veil.unmask(r.text.trim()) : r.text.trim()) + (cut ? '\n\n(… 답이 길어 여기서 끊겼습니다. "이어서 써 줘" 라고 하면 이어 씁니다)' : ''),
      sources: work?.used ?? [],
      ...(r.web ? { web: r.web } : {}),
      ...(dropped ? { dropped } : {}),
      ...(routed ? { routed } : {}),
      ...(r.stopped ? { stopped: true } : {})
    }
  } catch (e) {
    return { ok: false, answer: '', sources: [], error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * 연결 테스트는 설정에서 지금 고른 (서비스·모델) 로 보낸다.
 * 기능별 override 는 각 화면의 관심사이므로 여기선 굳이 안 쓴다.
 */
/* ---------- 문서 작업실 (docstudio.ts) ---------- */

/** 그림과 함께 보낼 때의 그림 한 장(base64) */
export interface StudioImage {
  mime: string
  data: string
}

/** 문서 작업실이 쓸 서비스 — 그림을 읽을 수 있는지 화면에 알리는 데 쓴다 */
export function studioProvider(settings: LocalSettings, override: ModelChoice | undefined | null): Provider {
  return resolveChoice(settings, 'scenario', override).provider
}

/**
 * 문서 작업실의 한 번 묻기. 설계도처럼 답이 길어서 출력 한도를 넉넉히 준다.
 * images 가 있으면 함께 보낸다(OpenAI · Claude · Gemini). K-EXAONE 은 그림을 읽지 못해 글만 보낸다.
 * 보내는 글은 부른 쪽에서 이미 가린 것이어야 한다.
 */
export async function askStudio(
  settings: LocalSettings,
  override: ModelChoice | undefined | null,
  system: string,
  user: string,
  images: StudioImage[] = [],
  signal?: AbortSignal
): Promise<string> {
  const choice = resolveChoice(settings, 'scenario', override)
  const key = keyFor(settings, choice.provider)
  if (!key) throw new Error(choice.provider === 'gemini' ? geminiMissingText(settings) : `${PROVIDER_LABEL[choice.provider]} API 키가 설정되지 않았습니다.`)
  if (key === SUB_KEY) {
    if (images.length) {
      if (!subTakesFiles(choice.provider)) throw new Error(`${PROVIDER_LABEL[choice.provider]} 구독 로그인으로는 그림을 함께 보낼 수 없습니다. 설정 → AI 연결에서 API 키를 넣어 주세요.`)
      const files = images.map((im) => ({ mime: im.mime, data: Buffer.from(im.data, 'base64') }))
      const r = await runSub({ provider: choice.provider, model: subModel(settings, choice.model), system, turns: [{ role: 'user', text: user, files }], json: false, ...(signal ? { signal } : {}) })
      return r.text
    }
    return chatModel(settings, 'scenario', override, system, [{ role: 'user', content: user }], false, signal)
  }
  if (choice.provider === 'exaone' || !images.length) {
    if (choice.provider === 'claude') {
      // 기본 출력 한도(8192)로는 긴 설계도가 잘린다
      return claudeStudio(key, choice.model, system, [{ type: 'text', text: user }], signal)
    }
    return chatModel(settings, 'scenario', override, system, [{ role: 'user', content: user }], false, signal)
  }
  if (choice.provider === 'claude') {
    return claudeStudio(
      key,
      choice.model,
      system,
      [...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.data } })), { type: 'text', text: user }],
      signal
    )
  }
  if (choice.provider === 'openai') {
    const messages = [
      ...(system ? [{ role: 'system', content: system }] : []),
      {
        role: 'user',
        content: [...images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.data}` } })), { type: 'text', text: user }]
      }
    ]
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
    const body = (o: { temp: boolean }): string => JSON.stringify({ model: choice.model, messages, ...(o.temp ? { temperature: 0.2 } : {}) })
    const res = await openaiPost(choice.model, headers, body, { temp: openaiSupportsTemperature(choice.model), effort: false }, signal)
    if (!res.ok) throw new Error(await describeHttpError(res, 'OpenAI'))
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const text = data.choices?.[0]?.message?.content
    if (!text) throw new Error('OpenAI가 빈 응답을 보냈습니다.')
    return text
  }
  const body = JSON.stringify({
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: [{ role: 'user', parts: [...images.map((im) => ({ inlineData: { mimeType: im.mime, data: im.data } })), { text: user }] }],
    generationConfig: { ...(isModernGemini(choice.model) ? {} : { temperature: 0.2 }) }
  })
  const res = await geminiFetch(settings, choice.model, 'generateContent', body, signal)
  if (!res.ok) throw new Error(await describeHttpError(res, 'Gemini', geminiModeOf(settings)))
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
  if (!text) throw new Error('Gemini가 빈 응답을 보냈습니다.')
  return text
}

async function claudeStudio(key: string, model: string, system: string, content: unknown[], signal?: AbortSignal): Promise<string> {
  const res = await httpFetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    ...(signal ? { signal } : {}),
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 16000, ...(system ? { system } : {}), messages: [{ role: 'user', content }], ...(claudeTakesTemperature(model) ? { temperature: 0.2 } : {}) })
  })
  if (!res.ok) throw new Error(await describeHttpError(res, 'Claude'))
  const data = (await res.json()) as { content?: { type: string; text?: string }[] }
  const text = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
  if (!text) throw new Error('Claude가 빈 응답을 보냈습니다.')
  return text
}

export async function testConnection(
  settings: LocalSettings
): Promise<{ ok: boolean; message: string }> {
  const choice: ModelChoice = {
    provider: settings.provider,
    model: defaultModelFor(settings, settings.provider)
  }
  // Vertex · Express 는 짧은 글로 확인한다(JSON 답을 강제하지 않는다)
  const cloud = choice.provider === 'gemini' && geminiModeOf(settings) !== 'key'
  try {
    const reply = cloud
      ? await callModel(settings, 'chat', choice, '연결 확인이라고만 답해 줘.', false)
      : await callModel(settings, 'chat', choice, '연결 확인용 요청입니다. {"tasks":[]} 라고만 답하세요.')
    return {
      ok: true,
      message: `연결에 성공했습니다. (${subOn(settings, choice.provider) ? `구독 로그인${settings.sub_use_model ? ` · ${choice.model}` : ''}` : choice.model}) 응답: ${reply.trim().slice(0, 60)}`
    }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * [최신 목록 불러오기] — 서비스가 이 키로 쓸 수 있다고 알려 주는 모델 이름들(새것 먼저).
 * 주소 · 머리글은 shared/modelList.ts 의 listRequestFor (실제 키로 확인하지 못했다 — 미확인). 키는 화면으로 보내지 않는다.
 */
export async function listModels(settings: LocalSettings, provider: Provider): Promise<{ ok: boolean; models?: string[]; error?: string }> {
  if (subOn(settings, provider)) return { ok: false, error: '구독 로그인은 모델 목록을 따로 받지 않습니다. 쓸 수 있는 모델은 각 공식 프로그램이 정합니다.' }
  if (provider === 'gemini' && geminiModeOf(settings) !== 'key') return { ok: false, error: VERTEX_NO_LIST }
  const key = (provider === 'gemini' ? settings.gemini_key ?? '' : keyFor(settings, provider)).trim()
  const who = PROVIDER_LABEL[provider]
  if (!key) return { ok: false, error: `${who} 키를 먼저 넣어 주세요.` }
  try {
    const req = listRequestFor(provider, key)
    const out: string[] = []
    let url = req.url
    // Claude 는 한 번에 다 안 올 수 있다(has_more) — 다음 쪽을 몇 번만 더 읽는다
    for (let page = 0; page < 5; page++) {
      const res = await httpFetch(url, { method: 'GET', headers: req.headers, signal: AbortSignal.timeout(20000) })
      if (!res.ok) {
        if (provider === 'exaone' && res.status !== 401 && res.status !== 403) return { ok: false, error: EXAONE_NO_LIST }
        return { ok: false, error: await describeHttpError(res, who) }
      }
      const json = (await res.json()) as { has_more?: boolean; last_id?: string }
      out.push(...parseModelList(provider, json))
      if (provider === 'claude' && json.has_more && json.last_id) url = `${req.url}&after_id=${encodeURIComponent(json.last_id)}`
      else break
    }
    const models = [...new Set(out)]
    if (provider === 'exaone' && models.length === 0) return { ok: false, error: EXAONE_NO_LIST }
    return { ok: true, models }
  } catch (e) {
    if (provider === 'exaone') return { ok: false, error: EXAONE_NO_LIST }
    return { ok: false, error: `${who} 모델 목록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요. (${e instanceof Error ? e.message : String(e)})`.slice(0, 300) }
  }
}
