/** 메인 프로세스와 렌더러가 함께 쓰는 타입 정의 */

import type { DocForm } from './docforms'
import type { Repeat } from './repeat'
import type { StepInput } from './work'

export interface Task {
  id: number
  /** 업무명 */
  title: string
  /** 화면에 보이는 시기 표기. 예: "3월 1주", "수시" */
  task_date_display: string
  /** 문서에 적혀 있던 원래 날짜 표현 */
  task_date_raw: string
  /** 출처 구분. 예: "길라잡이/매뉴얼", "개별 공문", "직접 등록" */
  task_type: string
  /** 처리 절차 글 — 단계(task_steps)를 고칠 때마다 함께 새로 쓴다. 3.9.5 이전 판이 읽는 칸 */
  workflow: string
  /** 상세 본문 (원문 보존) */
  draft_full: string
  /** 핵심 유의사항 */
  key_points: string
  /** 원본 파일명 */
  filename: string
  /** 완료 여부 (0/1) */
  is_completed: number
  /** 근거가 된 보관 문서의 id. 0이면 연결된 원문이 없다. */
  document_id: number
  /**
   * 어느 학년도의 일인지. 0 이면 아직 매기지 않은 것.
   *
   * 해가 바뀌어 업무를 넘길 때 "지난 학년도 것만 지우기" 를 하려면
   * 무엇이 어느 해 것인지 알아야 한다. 공문을 학습시킬 때 정해 둔다.
   */
  school_year: number
  /** 되풀이 업무면 언제 되풀이되는지와, 이번에 마친 달 (3.9.15~). 표의 칸이 아니라 settings 에서 읽어 붙인 것 */
  repeat?: Repeat & { doneMonths: number[] }
}

/** 학년도는 넣지 않아도 된다. 없으면 0(미지정)으로 들어간다. */
export type TaskInput = Omit<Task, 'id' | 'school_year' | 'repeat'> & {
  school_year?: number
  /** 새로 넣을 때만 — 단계를 함께 넣는다. 없으면 절차 글을 줄마다 나눈다 (3.9.6~) */
  steps?: StepInput[]
  /** 새로 넣을 때만 — 업무 묶음 이름. 없으면 제목을 보고 정한다 */
  bundle?: string
  /** 새로 넣을 때만 — 되풀이 업무. 달마다의 단계는 메인이 만든다 (3.9.15~) */
  repeat?: Repeat
  /** 새로 넣을 때만 — 어느 공문에서 왔는지. 같은 폴더를 다시 넣어도 겹치지 않게 (shared/yearplan.ts) */
  import_keys?: string[]
}

export interface Notice {
  id: number
  title: string
  content: string
  date: string
  link: string
}

export type NoticeInput = Omit<Notice, 'id'>

/** DB에 저장되어 인수인계 파일과 함께 넘어가는 설정 */
export interface DbSettings {
  job_title: string
  school_name: string
}

export type Provider = 'openai' | 'gemini' | 'claude' | 'exaone'

/**
 * AI 기능별로 어떤 서비스·모델을 쓸지.
 * 각 기능에서 개별 선택할 수 있고, 저장돼 다음에도 이어진다.
 */
export type AiFeature = 'analyze' | 'summary' | 'scenario' | 'chat' | 'batch' | 'seteuk'

export interface ModelChoice {
  provider: Provider
  model: string
  /** 구독 로그인의 모델 목록에서 고른 이름 — 구독을 끈 뒤 API 호출로 새지 않게 표시해 둔다 (3.9.14~) */
  sub?: boolean
}

export type FeatureModels = Partial<Record<AiFeature, ModelChoice>>

/** 사용자가 설정에서 직접 추가한 모델 이름들 (서비스별) */
export type CustomModels = Partial<Record<Provider, string[]>>

/**
 * 기본 제공 목록에서 사용자가 빼 버린 모델 이름들 (서비스별).
 * 기본 목록을 통째로 저장하지 않고 "뺀 것"만 기억하므로,
 * 나중에 프로그램이 새 모델을 기본으로 추가하면 그것은 그대로 나타난다.
 */
export type HiddenModels = Partial<Record<Provider, string[]>>

export type GeminiMode = 'key' | 'vertex' | 'express'

/** 이 PC에만 남는 설정. 인수인계 DB에 포함되지 않는다. */
export interface LocalSettings {
  /** 기능별 지정이 없을 때 쓸 기본 서비스 */
  provider: Provider
  openai_key: string
  gemini_key: string
  /** Gemini 연결 방식 — key: Google AI Studio API 키(기본) · vertex: Google Cloud 서비스 계정 · express: Vertex AI Express 키 */
  gemini_mode?: GeminiMode
  /** Vertex AI: Cloud 프로젝트 ID · 위치(global · asia-northeast3 …) · 서비스 계정 이메일(표시용) */
  vertex_project?: string
  vertex_location?: string
  vertex_email?: string
  /** 서비스 계정 비밀 키(JSON 문자열) — 메인 프로세스 안에서만. 화면에는 vertex_sa_set 만 간다 */
  vertex_sa?: string
  vertex_sa_set?: boolean
  /** Vertex AI Express 키 — 화면에는 vertex_express_key_set 만 간다(화면에서 새로 넣을 때만 값이 실려 간다) */
  vertex_express_key?: string
  vertex_express_key_set?: boolean
  claude_key: string
  /** 구독 로그인(3.9.0~) — 서비스별로 API 키 대신 이 PC 의 공식 프로그램(codex · claude · agy)에 로그인해 둔 구독으로 쓴다. 규칙은 shared/subscription.ts */
  sub_login?: Partial<Record<'openai' | 'claude' | 'gemini', boolean>>
  /** 구독 로그인에서 설정의 모델 이름을 프로그램에 그대로 넘길지(켜면) — 끄면 프로그램이 알아서 고른다(기본) */
  sub_use_model?: boolean
  /** AI 설정 첫 안내 창을 [다시 띄우지 않기] 로 닫음 (3.9.16~) */
  ai_intro_hidden?: boolean
  /** 구독 프로그램이 이 PC 에 남긴 사본이 이만큼(MB) 넘으면 알린다. 0 은 끄기, 기본 1024 (3.9.16~) */
  copies_limit_mb?: number
  /** 구독 로그인으로 쓸 때의 기본 모델 · 화면별 선택 (3.9.14~) — API · Vertex 가 쓰는 아래 *_model · feature_models 와 섞이지 않게 따로 둔다 */
  sub_models?: Partial<Record<'openai' | 'claude' | 'gemini', string>>
  sub_feature_models?: FeatureModels
  /** LG AI연구원 K-EXAONE (docs.exaone.ai, 무료 · 글만) */
  exaone_key: string
  /** 서비스별 기본 모델. 기능별로 따로 고르지 않았을 때 이 값을 쓴다. */
  openai_model: string
  gemini_model: string
  claude_model: string
  exaone_model: string
  /** 기능별 개별 선택. 비어 있으면 위의 기본값을 쓴다. */
  feature_models: FeatureModels
  /** 설정에서 추가한 모델 이름. 기본 목록과 합쳐 드롭다운에 나온다. */
  custom_models: CustomModels
  /** 기본 목록에서 빼 버린 모델 이름. */
  hidden_models: HiddenModels
  /** 기한이 다가오면 윈도우 알림을 띄운다 */
  notify_deadlines: boolean
  /** 며칠 전부터 알릴지 */
  notify_days: number
  /** 창을 닫아도 시계 옆(트레이)에 남긴다 */
  keep_in_tray: boolean
  /** 컴퓨터를 켤 때 자동으로 실행한다 */
  open_at_login: boolean
  /** 자동 실행일 때 창을 띄우지 않고 트레이에만 둔다 (트레이에 남기기를 켰을 때만) */
  start_hidden: boolean
  /** 나이스 교육정보 개방 포털 인증키. AI 키처럼 이 PC 에만 둔다 */
  neis_key: string
  /** 구글 캘린더 "iCal 형식의 비공개 주소". 아는 사람은 누구나 일정을 볼 수 있어 키처럼 이 PC 에만 둔다 */
  gcal_url: string
  /** 폰에서 보내기 — 선생님 구글 계정의 Apps Script 웹 앱 주소와 열쇠 (shared/relay.ts). 이 PC 에만 둔다 */
  relay_url: string
  relay_key: string
  /** 폰 화면의 학생 이름을 잠그는 열쇠 — 폰 주소의 # 뒤에만 실린다(구글로 가지 않음) */
  relay_nkey?: string
  /** AI 에 보낼 때 더 가릴 말 · 가리지 않을 말 (3.9.15~). 이름이 들어가므로 키처럼 이 PC 에만 두고, [privacy:words] 통로로만 바뀐다 */
  privacy_more?: string[]
  privacy_keep?: string[]
}

export interface ExtractedDoc {
  filename: string
  text: string
  chars: number
  error?: string
}

/** AI가 문서에서 뽑아낸 업무 후보. 사용자가 확인 후 등록한다. */
export interface TaskDraft {
  title: string
  task_date_display: string
  task_date_raw: string
  workflow: string
  draft_full: string
  key_points: string
  filename: string
  /** 등록 대상으로 선택되었는지 */
  selected: boolean
  /**
   * 이미 보관된 공문에서 뽑은 것이면 그 문서 id.
   * 보관함을 다시 학습시킬 때 원문을 두 번 넣지 않으려고 들고 다닌다.
   */
  document_id?: number
  /** 근거가 된 공문에 매겨 둔 학년도. 없으면 화면에서 고른 값을 쓴다. */
  school_year?: number
  /**
   * 내 업무분장에 드는 일인가.
   *
   * 길라잡이에는 부서 전체의 일이 실려 있어 그대로 다 등록하면
   * 내가 맡지도 않은 일까지 쌓인다. 설정에 업무분장을 적어 두면
   * AI가 이것을 매겨 주고, 검토 목록에서 내 일만 켜 둔 채로 보여 준다.
   * 분장을 안 적었으면 모두 true 다.
   */
  mine?: boolean
  /** 내 일이 아니면, 문서가 적어 둔 담당 부서 */
  owner?: string

  /* ---- 공문 · 기안문 한 건에서 뽑은 것 (3.9.7~, shared/gongmun.ts). 길라잡이에는 없다 ---- */
  kind?: DocKind
  /** AI 없이 규칙으로 뽑은 것 */
  quick?: boolean
  steps?: DraftStep[]
  /** 문서에서 날짜가 적힌 줄 — 기본 틀을 바꿔도 다시 끼워 넣게 따로 둔다 (빠른 정리) */
  dated?: DraftStep[]
  /** 마감 YYYY-MM-DD ('' 이면 문서에 없음) 와 그 문장 */
  due?: string
  due_source?: string
  due_check?: string
  /** 문서에 적힌 기한이 여럿이거나 말로만 적혀 있으면 — 확인 화면에서 고른다 (3.9.12~) */
  choices?: { dues: { ymd: string; what: string; source: string; check: string }[]; loose: { source: string; what: string; ymd: string }[] }
  attachments?: string[]
  /** 업무 묶음 이름 */
  bundle?: string
  /** 올린 파일 — 등록할 때 원문을 보관하고 업무 자료로 붙인다 */
  originals?: DraftFile[]
  /** 이미 보관해 둔 공문에서 뽑았으면 그 공문들 */
  docs?: { id: number; name: string }[]
}

/** 확인 화면에 보일 단계 한 줄 */
export interface DraftStep {
  title: string
  due_date: string
  /** 날짜가 적힌 문서의 문장 */
  source: string
  form_note: string
  ref_date: string
  /** 틀 · 작년 · 문서 · AI · 직접 */
  origin: string
  on: boolean
  /** 날짜를 한 번 더 봐야 할 까닭 */
  check: string
}

export interface DraftFile {
  path: string
  name: string
  /** 읽어 낸 글 (못 읽었으면 빈 글) */
  text: string
}

/** '개별 공문' 은 받은 공문 — 저장된 자료에 이 이름으로 남아 있어 그대로 쓴다 */
export type DocKind = '길라잡이/매뉴얼' | '개별 공문' | '기안문/계획서'

/* ---------- 학년도 ---------- */

/**
 * 그 날짜가 몇 학년도에 드는지.
 *
 * 학교의 한 해는 3월에 시작해 이듬해 2월에 끝난다.
 * 그래서 2027년 1월은 아직 2026학년도다.
 */
export function schoolYearOf(date: Date | string): number {
  const d = typeof date === 'string' ? new Date(date + 'T00:00:00') : date
  if (Number.isNaN(d.getTime())) return 0
  // 1월과 2월은 지난 학년도에 속한다
  return d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1
}

/** 지금이 몇 학년도인지 */
export function currentSchoolYear(): number {
  return schoolYearOf(new Date())
}

/** 화면에 보일 이름 */
export function schoolYearLabel(year: number): string {
  return year ? year + '학년도' : '학년도 미지정'
}

/** 어느 학년도의 자료가 얼마나 있는지 */
export interface YearSummary {
  year: number
  docs: number
  tasks: number
}

/** 학년도 정리에서 무엇을 지울지. year 가 0 이면 "학년도를 매기지 않은 것" */
export interface CleanupPlan {
  year: number
  docs: boolean
  tasks: boolean
  journal: boolean
  events: boolean
}

export interface CleanupResult {
  ok: boolean
  docs: number
  tasks: number
  journal: number
  events: number
  /** 지우기 전에 남긴 백업 파일 경로 */
  backup: string
  message: string
}

/* ---------- 보관 문서 (공문 원문) ---------- */

/** 목록용. 본문(content)은 무거워서 빼고 보낸다. */
export interface Doc {
  id: number
  /** 원본 파일명 */
  filename: string
  /** 길라잡이/매뉴얼 · 개별 공문 */
  doc_kind: string
  /** 문서에서 찾아낸 접수·시행 일자. 못 찾으면 빈 문자열 */
  doc_date: string
  /** 프로그램에 보관한 날짜 */
  added_at: string
  /** 본문 글자 수 */
  chars: number
  /** 어느 학년도의 공문인지. 0 이면 아직 매기지 않은 것 */
  school_year: number
}

/** 본문까지 포함한 문서 */
export interface DocFull extends Doc {
  content: string
}

export type DocInput = Omit<Doc, 'id' | 'chars' | 'school_year'> & {
  content: string
  school_year?: number
}

/* ---------- 통합 검색 ---------- */

export interface SearchHit {
  /** 등록된 업무인지, 보관된 공문 원문인지, 업무 일지인지, 자유 메모인지 */
  kind: 'task' | 'document' | 'journal' | 'memo'
  id: number
  title: string
  /** 업무면 시기, 문서면 접수일자 */
  subtitle: string
  filename: string
  /** 정렬용 날짜 (YYYY-MM-DD). 없으면 빈 문자열 */
  date: string
  /** 관련도 점수. 높을수록 먼저 */
  score: number
  /** 검색어 주변을 잘라낸 미리보기 */
  snippets: string[]
}

export interface SearchAnswer {
  ok: boolean
  answer: string
  error?: string
}

/* ---------- 개인정보 가리기 ---------- */

/** 싹 가리기로 무엇을 몇 군데 지웠는지 */
export interface ScrubHit {
  label: string
  n: number
}

export interface ScrubResult {
  /** 개인정보를 ○ 로 덮은 글 */
  text: string
  hits: ScrubHit[]
}

/** 실명과 가명의 짝. 이 PC 밖으로 나가지 않는다. */
export interface AliasPair {
  real: string
  alias: string
}

/**
 * 예전에 쓰던 문서. AI 에 "이 학교는 이렇게 쓴다" 는 본보기로 함께 보낸다.
 *
 * kind 에는 문서 서식의 id(shared/docforms.ts) 가 들어간다.
 * '서식' 만 예외로, 빈칸 채우기용 서식을 뜻한다.
 */
export interface Template {
  id: number
  name: string
  kind: string
  content: string
  added_at: string
}

export type TemplateInput = Omit<Template, 'id'>

/**
 * 화면에서 채운 문서 입력. 실명이 들어 있을 수 있다.
 *
 * 서식 전체를 실어 보낸다. 쓰는 사람이 직접 만든 서식은 메인 쪽 목록에
 * 없어서 id 만으로는 찾을 수 없기 때문이다.
 */
export interface DocDraftInput {
  form: DocForm
  /** 칸 이름 → 적은 내용 */
  values: Record<string, string>
  /** 본보기로 함께 보낼 예시의 id */
  exampleIds: number[]
}

/** 예시 하나를 읽고 AI 가 뽑아낸 서식 얼개 */
export interface FormSketch {
  ok: boolean
  outline: string[]
  fields: { key: string; label: string; lines?: number; required?: boolean }[]
  guide: string
  error?: string
}

export interface DocDraftResult {
  ok: boolean
  /** 실명으로 되돌린 결과 */
  text: string
  /** 실제로 AI에 보낸 글. 무엇이 나갔는지 확인용 */
  sentToAi: string
  error?: string
  /** 낱말 속에 남아 억지로 가린 말 (3.8.6~ — 멈추지 않고 가려 보낸다) */
  forced?: string[]
}

export const ROLES = ['학생', '보호자', '교사', '위원', '관계자', '학번'] as const

/* ---------- 업무 일지 ---------- */

/** 그날 무슨 일을 했는지 짧게 남기는 기록. 인수인계 파일에 함께 넘어간다. */
export interface JournalEntry {
  id: number
  /** YYYY-MM-DD */
  entry_date: string
  content: string
}

export type JournalInput = Omit<JournalEntry, 'id'>

/**
 * 자유 메모장의 한 장 — 글 메모, 또는 업무 주제에 매이지 않은 자유 워크플로우.
 * 나 혼자 쓰는 것이 기본이라, share 를 켠 것만 인수인계 파일로 넘긴다.
 */
export interface Memo {
  id: number
  kind: 'memo' | 'flow'
  title: string
  /** 메모면 글, 워크플로우면 Workflow JSON */
  content: string
  /** 1이면 목록 맨 위에 */
  pinned: number
  /** 1이면 인수인계 파일에 함께 넘긴다 */
  share: number
  /** YYYY-MM-DD HH:MM */
  created_at: string
  updated_at: string
}

export type MemoPatch = Partial<Pick<Memo, 'title' | 'content' | 'pinned' | 'share'>>

/* ---------- 달력 일정 ---------- */

/**
 * 달력에 직접 넣는 일정·할 일.
 * 업무(tasks)가 "3월 1주" 같은 뭉뚱그린 시기라면, 이쪽은 실제 날짜를 가진다.
 */
export interface CalEvent {
  id: number
  /** 시작일 YYYY-MM-DD */
  event_date: string
  /** 종료일 YYYY-MM-DD. 하루짜리면 시작일과 같다. */
  end_date: string
  /** 시작 시각 HH:MM. 하루 종일이면 빈 문자열 */
  start_time: string
  title: string
  content: string
  /** 색 이름. EVENT_COLORS 중 하나 */
  color: string
  /** 기한으로 챙길지. 켜면 D-day 가 붙고 윈도우 알림 대상이 된다 */
  remind: number
  /** 완료 여부 (0/1) */
  done: number
}

export type CalEventInput = Omit<CalEvent, 'id'>

/** 달력에서 고를 수 있는 색. 갤럭시 달력처럼 일정 성격을 색으로 구분한다. */
export const EVENT_COLORS = [
  { id: 'blue', label: '파랑' },
  { id: 'green', label: '초록' },
  { id: 'orange', label: '주황' },
  { id: 'red', label: '빨강' },
  { id: 'purple', label: '보라' },
  { id: 'gray', label: '회색' }
] as const

export const BLANK_EVENT: CalEventInput = {
  event_date: '',
  end_date: '',
  start_time: '',
  title: '',
  content: '',
  color: 'blue',
  remind: 0,
  done: 0
}

/* ---------- 업무 워크플로우 (그림으로 그리는 흐름도) ---------- */

/** 흐름도의 상자 하나 */
export interface WfNode {
  id: string
  /** 판 위의 자리 */
  x: number
  y: number
  /** 상자 너비. 높이는 글자 수에 따라 늘어난다 */
  w: number
  text: string
  /** 시작·일반 단계·판단(마름모)·끝 */
  kind: 'start' | 'step' | 'decision' | 'end'
}

/** 상자와 상자를 잇는 화살표 */
export interface WfEdge {
  id: string
  from: string
  to: string
  /** 화살표에 붙는 말. 판단 뒤의 "예 / 아니오" 같은 것 */
  label: string
}

export interface Workflow {
  nodes: WfNode[]
  edges: WfEdge[]
}

export const BLANK_WORKFLOW: Workflow = { nodes: [], edges: [] }

/** 상자 종류별 이름과 기본 크기 */
export const WF_KINDS: { id: WfNode['kind']; label: string }[] = [
  { id: 'start', label: '시작' },
  { id: 'step', label: '단계' },
  { id: 'decision', label: '판단' },
  { id: 'end', label: '끝' }
]

/* ---------- 업데이트 확인 ---------- */

export interface UpdateInfo {
  /** 새 버전이 있는지 */
  available: boolean
  /** 지금 쓰고 있는 버전 */
  current: string
  /** 올라와 있는 최신 버전. 확인 못 했으면 빈 문자열 */
  latest: string
  /** 내려받을 페이지 주소 */
  url: string
  /** 프로그램 안에서 바로 받아 설치할 수 있는 환경인지. Portable·개발 중이면 false */
  canAutoInstall: boolean
  /** 확인에 실패한 이유. 학교망에서 막히는 경우가 있어 조용히 넘긴다. */
  error?: string
  /**
   * 이번 판에서 무엇이 달라졌는지.
   *
   * 태그를 붙인 커밋 메시지를 릴리스 설명으로 올려 두고 그것을 그대로 가져온다.
   * 없으면 빈 문자열이고, 그때는 팝업에 목록 없이 버전만 보여 준다.
   */
  notes?: string
}

/* ---------- 절차 기한 ---------- */

/**
 * 놓치면 절차에 하자가 생기는 날짜를 챙기기 위한 것.
 * 사안명에 개인정보가 들어갈 수 있어, 인수인계 파일에서는 기본으로 빠진다.
 */
export interface Deadline {
  id: number
  /** 무엇을 해야 하는지 */
  title: string
  /** 관련 사안이나 대상 (선택) */
  case_ref: string
  /** 기한 YYYY-MM-DD */
  due_date: string
  note: string
  /** 처리 완료 여부 (0/1) */
  done: number
}

export type DeadlineInput = Omit<Deadline, 'id'>

export const BLANK_DEADLINE: DeadlineInput = {
  title: '',
  case_ref: '',
  due_date: '',
  note: '',
  done: 0
}

/**
 * 자주 쓰는 기한 항목. 날짜만 채우면 되도록 이름을 미리 준비해 둔다.
 * 부서를 가리지 않는 것부터 두었다. 여기 없는 것은 직접 적으면 된다.
 */
export const DEADLINE_PRESETS = [
  '공문 제출 기한',
  '결재 상신',
  '보호자 안내 발송',
  '신청 마감',
  '예산 집행 마감',
  '결과 보고 제출',
  '위원회 개최 통보',
  '심의 결과 통지',
  '재심 청구 기간 만료',
  '조치 이행 완료'
] as const

export interface AnalyzeResult {
  ok: boolean
  drafts: TaskDraft[]
  error?: string
  /** 너무 길어 앞쪽만 읽었으면 — 읽은 글자 수와 전체 */
  cut?: { read: number; total: number }
}

export interface PickedFile {
  path: string
  name: string
}

/** 기본 목록 (2027-01-01 공식 안내 확인) — 새로 나온 것을 앞에 둔다. sol 이 주력, luna 가 싼 등급(스캔 문서 → 엑셀의 OpenAI 권장) */
export const OPENAI_MODELS = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'] as const
export const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-helium', 'gemini-4-hydrogen'] as const
/** LG AI연구원 K-EXAONE. 글만 읽는다 — 사진 · 스캔 PDF 는 못 읽음 */
export const EXAONE_MODELS = ['k-exaone'] as const
export const CLAUDE_MODELS = ['claude-fable-5-2', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'] as const

/** 처음 값 — 서비스마다 따로 고르지 않았을 때 쓰는 모델 */
export const DEFAULT_MODELS: Record<Provider, string> = { gemini: 'gemini-3.8-flash', openai: 'gpt-6.2-sol', claude: 'claude-sonnet-5-6', exaone: 'k-exaone' }

/**
 * 예전 기본 목록의 모델 → 같은 등급의 새 모델 (v3.3.1 · 3.9.14). 이 PC 의 설정을 한 번만 바꾼다(secrets.ts 의 models_rev).
 * 바뀐 뒤에 사람이 다시 예전 모델을 고르면 그대로 둔다.
 */
export const MODEL_UPGRADES: Record<string, string> = {
  'gpt-6-astra': 'gpt-6.3-astra',
  'gpt-6-sol': 'gpt-6.2-sol',
  'gpt-6.1-sol': 'gpt-6.2-sol',
  'gpt-5.6-terra': 'gpt-6.1-terra',
  'gpt-5.6-luna': 'gpt-6-luna',
  'claude-fable-5-1': 'claude-fable-5-2',
  'claude-opus-5': 'claude-opus-5-6',
  'claude-opus-5-5': 'claude-opus-5-6',
  'claude-sonnet-5': 'claude-sonnet-5-6',
  'claude-sonnet-5-5': 'claude-sonnet-5-6',
  'claude-haiku-4-5': 'claude-haiku-5-5',
  // 지원이 끝남
  'gemini-4-argon': 'gemini-3.8-flash',
  'k-exaone_v2.5': 'k-exaone'
}

/**
 * 업무 도우미(chat) 전용 자동 모델 — 질문에 맞춰 작은 모델 · 큰 모델을 알아서 고른다 (shared/autoroute.ts).
 * 모델 목록(BUILTIN_MODELS)에는 넣지 않는다 · 설정의 기본 모델로도 쓸 수 없다(대화 밖에서는 실제 모델로 바꿔 쓴다).
 */
export const AUTO_MODELS: Record<'openai' | 'gemini', string> = { openai: 'gpt-auto', gemini: 'gemini-auto' }
export const isAutoModel = (m: string | null | undefined): boolean => m === AUTO_MODELS.openai || m === AUTO_MODELS.gemini

/** 프로그램이 기본으로 아는 모델 목록. 여기 있는 것은 지울 수 없다. */
export const BUILTIN_MODELS: Record<Provider, readonly string[]> = {
  gemini: GEMINI_MODELS,
  openai: OPENAI_MODELS,
  claude: CLAUDE_MODELS,
  exaone: EXAONE_MODELS
}

/** 모델 목록을 이루는 두 조각. 함께 저장되고 함께 바뀐다. */
export interface ModelLists {
  custom: CustomModels
  hidden: HiddenModels
}

/** 화면에 보여 줄 최종 목록 = (기본 목록 − 뺀 것) + 추가한 것 */
export function modelsFor(p: Provider, custom?: CustomModels, hidden?: HiddenModels): string[] {
  const hide = new Set(hidden?.[p] ?? [])
  const out = BUILTIN_MODELS[p].filter((m) => !hide.has(m))
  for (const m of custom?.[p] ?? []) {
    if (m && !out.includes(m)) out.push(m)
  }
  return out
}

/** 프로그램이 기본으로 아는 이름인지 (되돌리기 가능 여부 표시에 쓴다) */
export function isBuiltinModel(p: Provider, model: string): boolean {
  return (BUILTIN_MODELS[p] as readonly string[]).includes(model)
}

/**
 * 목록에 모델 하나를 넣는다.
 * 기본 제공 이름을 다시 넣는 경우라면 "뺀 것" 목록에서 빼 주면 된다.
 */
export function addModel(lists: ModelLists, p: Provider, model: string): ModelLists {
  const m = model.trim()
  if (!m) return lists

  if (isBuiltinModel(p, m)) {
    const hiddenList = (lists.hidden[p] ?? []).filter((x) => x !== m)
    return { custom: lists.custom, hidden: { ...lists.hidden, [p]: hiddenList } }
  }

  const list = lists.custom[p] ?? []
  if (list.includes(m)) return lists
  return { custom: { ...lists.custom, [p]: [...list, m] }, hidden: lists.hidden }
}

/**
 * 목록에서 모델 하나를 뺀다.
 * 직접 추가한 것은 지우고, 기본 제공 이름은 "뺀 것" 목록에 넣어 감춘다.
 */
export function removeModel(lists: ModelLists, p: Provider, model: string): ModelLists {
  if (isBuiltinModel(p, model)) {
    const hiddenList = lists.hidden[p] ?? []
    if (hiddenList.includes(model)) return lists
    return { custom: lists.custom, hidden: { ...lists.hidden, [p]: [...hiddenList, model] } }
  }

  const list = (lists.custom[p] ?? []).filter((x) => x !== model)
  return { custom: { ...lists.custom, [p]: list }, hidden: lists.hidden }
}

/** 그 서비스의 목록을 기본 상태로 되돌린다(추가한 것도 함께 사라진다). */
export function resetModels(lists: ModelLists, p: Provider): ModelLists {
  return {
    custom: { ...lists.custom, [p]: [] },
    hidden: { ...lists.hidden, [p]: [] }
  }
}

/* ---------- 업무 도우미 (문서 기반 챗봇) ---------- */

/** 도우미와 주고받은 한 마디. user=사용자, assistant=도우미 */
export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export const SUPPORTED_EXTENSIONS = [
  'hwp',
  'hwpx',
  'pdf',
  'xlsx',
  'xls',
  'docx',
  'txt',
  'md',
  'csv'
]
