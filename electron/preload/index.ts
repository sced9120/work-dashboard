import type { DocBundle, FilePreview } from '../../shared/bundle'
import type { SubProvider, SubStatus } from '../../shared/subscription'
import type { CopiesInfo } from '../../shared/copies'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AliasPair,
  AnalyzeResult,
  CalEvent,
  CalEventInput,
  CleanupPlan,
  CleanupResult,
  DocDraftInput,
  DocDraftResult,
  FormSketch,
  Deadline,
  DeadlineInput,
  Doc,
  DocFull,
  DocInput,
  JournalEntry,
  JournalInput,
  Memo,
  MemoPatch,
  DocKind,
  ExtractedDoc,
  LocalSettings,
  ModelChoice,
  Notice,
  NoticeInput,
  PickedFile,
  YearSummary,
  ScrubResult,
  SearchAnswer,
  SearchHit,
  Task,
  TaskInput,
  Template,
  TemplateInput,
  UpdateInfo
} from '../../shared/types'
import type { DatedStep, StepCount, StepInput, StepPatch, TaskFile, TaskStep, WorkMeta } from '../../shared/work'
import type { HelpCatalog, HelpHit, HelpMatch } from '../../shared/helpdocs'
import type { NeisLink } from '../../shared/campusSchool'
import type { NeisDay, NeisLesson, NeisMealDay, NeisResult, NeisSchool } from '../../shared/neis'
import type { IcsEvent } from '../../shared/ics'
import type { CampusCollection, CampusResult, CampusState, CampusSwapLesson, CampusSwapPick, CampusSwaps } from '../../shared/campus'
import type { WeatherPlace, WeatherResult } from '../../shared/weather'
import type { CurriculumCheck, CurriculumQuery, CurriculumResult, CurriculumSubject, Standard } from '../../shared/curriculum'
import type { InboxItem, MsgResult } from '../../shared/messenger'

export interface RelayInfoShape {
  hasKey: boolean
  connected: boolean
  url: string
  phone: string
  /** 이름표 열쇠 — 폰 주소 맨 뒤 #n= 에 붙인다 */
  nkey: string
  /** 이름표 열쇠를 새로 만들어 폰 주소가 바뀜 — QR 을 다시 찍어야 함 */
  rescan: boolean
  script: string
  /** 우편함 스크립트 판 (모르면 0) · 이 앱이 아는 최신 판 */
  ver: number
  latest: number
  /** 폰 명단 올리기 — pushing(올리는 중) · done · fail · none */
  board: 'none' | 'pushing' | 'done' | 'fail'
}
/** 폰에서 온 수업 관찰 · 출결을 넣었을 때 */
export interface PhoneRouted {
  obs: number
  att: number
  acts: string[]
}
import type { CatalogResult } from '../../shared/catalog'
import type { CounselMeta, CounselPlan, CounselRecord, PlanInput as CounselPlanInput, RecordInput as CounselRecordInput } from '../../shared/counsel'
import type { VeilPeek, VeilWords } from '../../shared/privacy'
import type { ChatAttachment, ChatDelta, ChatMeta, ChatPreset, ChatRecord, ChatStreamReply, ChatStreamRequest } from '../../shared/chat'
import type { StepEvent } from '../../shared/steps'
import type { OcrAnswer, OcrFile, OcrProgress, OcrRequest } from '../../shared/ocr'
import type { MdTable } from '../../shared/mdtable'
import type { BatchFolder, BatchOptions, BatchProgress, BatchRequest, BatchRow } from '../../shared/batch'
import type { ConvList, ConvProgress, ConvRequest, ConvResult, SplitFile } from '../../shared/convert'
import type { PeBegin, PeOpen, PePlan, PeSaved } from '../../shared/pdfedit'
import type { SeteukConfig, SeteukActivity, SeteukMode, SeteukProgress, SeteukOptions, SeteukRosters, SeteukRow, SeteukRows, SeteukStudent, SeteukStyle, SeteukWriteReply, SeteukWriteRequest } from '../../shared/seteuk'
import type { SeteukCompressReply, SeteukCompressRequest, SeteukSumPatch, SeteukSumProgress, SeteukSums } from '../../shared/seteukSum'
import type { NeisOptions, NeisPreviewReply } from '../../shared/seteukNeis'
import type { StudioBuild, StudioDraft, StudioFormDraft, StudioFormRequest, StudioPicture, StudioRequest, StudioSource, StudioVisual } from '../../shared/docspec'
import type { XlsxPreview } from '../../shared/seteukXlsx'
import type { SeteukReviewReply, SeteukReviewRequest } from '../../shared/seteukReview'
import type { SeteukMapReply, SeteukMapRequest } from '../../shared/seteukMap'
import type { SeteukSpellFix } from '../../shared/seteukSpell'
import type { PumuiLine } from '../../shared/pumui'
import type { SchoolTimetable, TtRow } from '../../shared/timetable'
import type {
  ComposeResult,
  DocItem,
  FormFillResult,
  FormLayout,
  FormRef,
  FrameLayout,
  HwpForm
} from '../../shared/hwpform'
import type { Deck, DesignSource } from '../../shared/slides'
import type { ListSheet, SeenBefore, YearFolder } from '../../shared/yearplan'
import type { GianmunDraftReply, GianmunDraftRequest, GianmunSaveReply } from '../../shared/gianmun'

export interface ActionResult {
  ok: boolean
  message: string
  path?: string
}

const api = {
  tasks: {
    list: (): Promise<Task[]> => ipcRenderer.invoke('tasks:list'),
    add: (t: TaskInput): Promise<number> => ipcRenderer.invoke('tasks:add', t),
    addMany: (list: TaskInput[]): Promise<number[]> => ipcRenderer.invoke('tasks:addMany', list),
    update: (id: number, patch: Partial<TaskInput>): Promise<void> =>
      ipcRenderer.invoke('tasks:update', id, patch),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('tasks:delete', id),
    /** 지난 업무로 새 학년도의 업무를 만든다 */
    copy: (id: number, year: number): Promise<number> => ipcRenderer.invoke('tasks:copy', id, year)
  },
  /** 업무의 단계 — 고치면 그 업무의 새 단계 목록이 온다 */
  steps: {
    list: (taskId: number): Promise<TaskStep[]> => ipcRenderer.invoke('steps:list', taskId),
    counts: (): Promise<StepCount[]> => ipcRenderer.invoke('steps:counts'),
    /** 날짜가 적힌 단계 모두 — 오늘 · 이번 주 · 달력 · 절차 기한이 함께 읽는다 */
    dated: (): Promise<DatedStep[]> => ipcRenderer.invoke('steps:dated'),
    add: (taskId: number, list: StepInput[], at?: number): Promise<TaskStep[]> => ipcRenderer.invoke('steps:add', taskId, list, at),
    update: (id: number, patch: StepPatch): Promise<TaskStep[]> => ipcRenderer.invoke('steps:update', id, patch),
    remove: (id: number): Promise<TaskStep[]> => ipcRenderer.invoke('steps:remove', id),
    reorder: (taskId: number, ids: number[]): Promise<TaskStep[]> => ipcRenderer.invoke('steps:reorder', taskId, ids)
  },
  work: {
    meta: (taskId: number): Promise<WorkMeta> => ipcRenderer.invoke('work:meta', taskId),
    undo: (taskId: number, keep: boolean): Promise<TaskStep[]> => ipcRenderer.invoke('work:undo', taskId, keep),
    /** 되풀이 업무의 한 번 할 때 차례 */
    repeatSteps: (taskId: number, steps: string[]): Promise<void> => ipcRenderer.invoke('work:repeatSteps', taskId, steps),
    problem: (): Promise<string> => ipcRenderer.invoke('work:problem'),
    files: (taskId: number): Promise<TaskFile[]> => ipcRenderer.invoke('work:files', taskId),
    addDoc: (taskId: number, docId: number, name: string): Promise<TaskFile[]> => ipcRenderer.invoke('work:addDoc', taskId, docId, name),
    pickFile: (taskId: number): Promise<TaskFile[]> => ipcRenderer.invoke('work:pickFile', taskId),
    addPicked: (taskId: number, file: string): Promise<TaskFile[]> => ipcRenderer.invoke('work:addPicked', taskId, file),
    addMade: (taskId: number, file: string, stepId?: number): Promise<TaskFile[]> => ipcRenderer.invoke('work:addMade', taskId, file, stepId),
    removeFile: (id: number): Promise<void> => ipcRenderer.invoke('work:removeFile', id),
    openFile: (id: number): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('work:openFile', id)
  },
  /** 전임자 공문 폴더 · 공문 목록으로 한 해 흐름 만들기 (3.9.15~) */
  year: {
    pickFolder: (): Promise<YearFolder | null> => ipcRenderer.invoke('year:pickFolder'),
    pickList: (): Promise<{ name: string; sheets: ListSheet[]; error: string } | null> => ipcRenderer.invoke('year:pickList'),
    /** 이미 넣은 공문 */
    seen: (): Promise<SeenBefore> => ipcRenderer.invoke('year:seen')
  },
  /** 업무 묶음 */
  bundles: {
    load: (): Promise<{ renames: Record<string, string>; pins: Record<string, string>; orphans: { name: string; boxes: number; text: boolean }[] }> =>
      ipcRenderer.invoke('bundles:load'),
    pin: (ids: number[], name: string): Promise<void> => ipcRenderer.invoke('bundles:pin', ids, name),
    rename: (from: string, to: string): Promise<void> => ipcRenderer.invoke('bundles:rename', from, to),
    attach: (from: string, to: string): Promise<void> => ipcRenderer.invoke('bundles:attach', from, to),
    remove: (name: string): Promise<number> => ipcRenderer.invoke('bundles:remove', name)
  },
  /** 공문 원본 파일 · 본문과 첨부 묶음 (3.9.11~) */
  origin: {
    /** 방금 고른 파일들을 이 공문의 원본으로 보관. 못 한 것의 까닭을 돌려준다 */
    keep: (headId: number, files: { path: string; docId: number }[]): Promise<string[]> => ipcRenderer.invoke('origin:keep', headId, files),
    bundle: (docId: number): Promise<DocBundle | null> => ipcRenderer.invoke('origin:bundle', docId),
    /** 파일을 골라 이 공문에 넣는다 */
    pick: (docId: number): Promise<{ added: number; errors: string[] }> => ipcRenderer.invoke('origin:pick', docId),
    open: (fileId: number): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('origin:open', fileId),
    remove: (fileId: number): Promise<void> => ipcRenderer.invoke('origin:remove', fileId),
    preview: (fileId: number): Promise<FilePreview> => ipcRenderer.invoke('origin:preview', fileId),
    chatFiles: (docId: number, names?: string[]): Promise<{ attachments: ChatAttachment[]; skipped: string[] }> => ipcRenderer.invoke('origin:chatFiles', docId, names),
    toForm: (fileId: number): Promise<{ id: number; message: string }> => ipcRenderer.invoke('origin:toForm', fileId)
  },
  docs: {
    list: (): Promise<Doc[]> => ipcRenderer.invoke('docs:list'),
    get: (id: number): Promise<DocFull | null> => ipcRenderer.invoke('docs:get', id),
    add: (d: DocInput): Promise<number> => ipcRenderer.invoke('docs:add', d),
    addMany: (list: DocInput[]): Promise<number[]> => ipcRenderer.invoke('docs:addMany', list),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('docs:delete', id),
    count: (): Promise<number> => ipcRenderer.invoke('docs:count'),
    guessDate: (text: string): Promise<string> => ipcRenderer.invoke('docs:guessDate', text),
    setDate: (id: number, date: string): Promise<void> =>
      ipcRenderer.invoke('docs:setDate', id, date)
  },
  search: {
    run: (query: string): Promise<SearchHit[]> => ipcRenderer.invoke('search:run', query)
  },
  events: {
    list: (): Promise<CalEvent[]> => ipcRenderer.invoke('events:list'),
    between: (from: string, to: string): Promise<CalEvent[]> =>
      ipcRenderer.invoke('events:between', from, to),
    add: (v: CalEventInput): Promise<number> => ipcRenderer.invoke('events:add', v),
    update: (id: number, patch: Partial<CalEventInput>): Promise<void> =>
      ipcRenderer.invoke('events:update', id, patch),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('events:delete', id),
    /** 한꺼번에 넣기. 같은 날 같은 제목이 이미 있으면 건너뛴다 */
    addMany: (list: CalEventInput[]): Promise<{ added: number; skipped: number }> =>
      ipcRenderer.invoke('events:addMany', list)
  },
  /** 구글 캘린더 — 비공개 iCal 주소로 받아 보기 · .ics 로 보내기 */
  campus: {
    state: (): Promise<CampusState> => ipcRenderer.invoke('campus:state'),
    refresh: (): Promise<CampusState> => ipcRenderer.invoke('campus:refresh'),
    connect: (text: string): Promise<CampusResult<CampusState>> => ipcRenderer.invoke('campus:connect', text),
    disconnect: (): Promise<{ told: boolean }> => ipcRenderer.invoke('campus:disconnect'),
    act: (action: 'ack' | 'done' | 'save' | 'close' | 'delete', body: unknown): Promise<CampusResult<CampusState>> => ipcRenderer.invoke('campus:act', action, body),
    training: (): Promise<CampusResult<CampusCollection[]>> => ipcRenderer.invoke('campus:training'),
    submit: (id: string, courses: string[]): Promise<CampusResult<CampusCollection[] | null>> => ipcRenderer.invoke('campus:submit', id, courses),
    unsubmit: (fileId: string): Promise<CampusResult<CampusCollection[]>> => ipcRenderer.invoke('campus:unsubmit', fileId),
    swaps: (): Promise<CampusResult<CampusSwaps | null>> => ipcRenderer.invoke('campus:swaps'),
    swapPicks: (lesson: CampusSwapLesson): Promise<CampusResult<CampusSwapPick[]>> => ipcRenderer.invoke('campus:swapPicks', lesson),
    swapAct: (action: 'item/add' | 'item/remove' | 'send' | 'discard' | 'cancel' | 'answer', body: unknown): Promise<CampusResult<CampusSwaps>> => ipcRenderer.invoke('campus:swapAct', action, body),
    onChanged: (cb: (s: CampusState) => void): (() => void) => {
      const handler = (_e: unknown, s: CampusState): void => cb(s)
      ipcRenderer.on('campus:changed', handler)
      return () => ipcRenderer.removeListener('campus:changed', handler)
    }
  },
  gcal: {
    events: (from: string, to: string): Promise<{ ok: boolean; events: IcsEvent[]; error?: string }> =>
      ipcRenderer.invoke('gcal:events', from, to),
    test: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('gcal:test'),
    clearCache: (): Promise<void> => ipcRenderer.invoke('gcal:clearCache'),
    exportIcs: (args: { from: string; to: string; deadlines: boolean; memo: boolean; steps?: boolean }): Promise<{ ok: boolean; message: string; count?: number; path?: string }> =>
      ipcRenderer.invoke('gcal:export', args)
  },
  /** 도구 모음 · 받은 테마. force 면 새로 받는다 */
  catalog: {
    get: (force?: boolean): Promise<CatalogResult> => ipcRenderer.invoke('catalog:get', force === true)
  },
  /** 스캔 문서 → 엑셀 (OCR) — 사용자의 Gemini 키로 */
  ocr: {
    pick: (): Promise<OcrFile[]> => ipcRenderer.invoke('ocr:pick'),
    /** 끌어 놓은 파일 — PDF · 사진만 받고 나머지는 이름을 돌려준다 */
    add: (paths: string[]): Promise<{ files: OcrFile[]; skipped: string[] }> => ipcRenderer.invoke('ocr:add', paths),
    run: (req: OcrRequest): Promise<OcrAnswer> => ipcRenderer.invoke('ocr:run', req),
    continue: (tab: string): Promise<OcrAnswer> => ipcRenderer.invoke('ocr:continue', tab),
    cancel: (tab: string): Promise<void> => ipcRenderer.invoke('ocr:cancel', tab),
    /** 탭을 닫을 때 — Gemini 에 올려 둔 파일을 지운다 */
    clear: (tab: string): Promise<void> => ipcRenderer.invoke('ocr:clear', tab),
    save: (tables: MdTable[], title: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('ocr:save', tables, title),
    onProgress: (cb: (p: OcrProgress & { tab: string }) => void): (() => void) => {
      const handler = (_e: unknown, p: OcrProgress & { tab: string }): void => cb(p)
      ipcRenderer.on('ocr:progress', handler)
      return () => ipcRenderer.removeListener('ocr:progress', handler)
    }
  },
  /** 폴더 일괄 분석 — 학생 결과물 폴더를 학생별로 묶어 정리 · 세특 · 채점 */
  batch: {
    pick: (): Promise<BatchFolder | null> => ipcRenderer.invoke('batch:pick'),
    /** 끌어 놓은 폴더 */
    add: (folderPath: string): Promise<BatchFolder> => ipcRenderer.invoke('batch:add', folderPath),
    run: (req: BatchRequest): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('batch:run', req),
    cancel: (job: string): Promise<void> => ipcRenderer.invoke('batch:cancel', job),
    save: (rows: BatchRow[], options: BatchOptions, title: string, format: 'xlsx' | 'csv'): Promise<{ ok: boolean; message: string }> =>
      ipcRenderer.invoke('batch:save', rows, options, title, format),
    onProgress: (cb: (p: BatchProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: BatchProgress): void => cb(p)
      ipcRenderer.on('batch:progress', handler)
      return () => ipcRenderer.removeListener('batch:progress', handler)
    }
  },
  /** 문서 → PDF 변환 · 합치기 · 나누기 — 모두 이 PC 안에서 */
  convert: {
    pickFiles: (): Promise<ConvList | null> => ipcRenderer.invoke('convert:pickFiles'),
    pickFolder: (): Promise<ConvList | null> => ipcRenderer.invoke('convert:pickFolder'),
    /** 끌어 놓은 파일 · 폴더 */
    add: (paths: string[]): Promise<ConvList> => ipcRenderer.invoke('convert:add', paths),
    run: (req: ConvRequest): Promise<ConvResult> => ipcRenderer.invoke('convert:run', req),
    cancel: (job: string): Promise<void> => ipcRenderer.invoke('convert:cancel', job),
    /** 저장한 폴더 열기 — 일 번호 또는 나눈 파일 번호로 */
    reveal: (key: string): Promise<boolean> => ipcRenderer.invoke('convert:reveal', key),
    pickSplit: (): Promise<SplitFile | null> => ipcRenderer.invoke('convert:pickSplit'),
    addSplit: (path: string): Promise<SplitFile> => ipcRenderer.invoke('convert:addSplit', path),
    split: (id: string, ranges: string): Promise<ConvResult> => ipcRenderer.invoke('convert:split', id, ranges),
    onProgress: (cb: (p: ConvProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: ConvProgress): void => cb(p)
      ipcRenderer.on('convert:progress', handler)
      return () => ipcRenderer.removeListener('convert:progress', handler)
    }
  },
  /** PDF 편집 — 파일은 번호로만 가리킨다. 저장은 늘 새 파일 */
  pdfedit: {
    pick: (): Promise<PeOpen | null> => ipcRenderer.invoke('pdfedit:pick'),
    /** 끌어 놓은 PDF */
    add: (paths: string[]): Promise<PeOpen> => ipcRenderer.invoke('pdfedit:add', paths),
    forget: (ids: string[]): Promise<void> => ipcRenderer.invoke('pdfedit:forget', ids),
    /** 완전 가리기 그림을 그릴 때 원본 내용을 다시 받는다 (연 뒤로 바뀌었으면 거절) */
    bytes: (id: string): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string }> => ipcRenderer.invoke('pdfedit:bytes', id),
    /** pdf.js 의 cMap · 기본 글꼴 자료 */
    asset: (kind: 'cmap' | 'font', name: string): Promise<Uint8Array | null> => ipcRenderer.invoke('pdfedit:asset', kind, name),
    pickImage: (): Promise<{ ok: boolean; error?: string; bytes?: Uint8Array; name?: string } | null> => ipcRenderer.invoke('pdfedit:pickImage'),
    begin: (plan: PePlan): Promise<PeBegin> => ipcRenderer.invoke('pdfedit:begin', plan),
    put: (job: string, key: string, data: Uint8Array): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('pdfedit:put', job, key, data),
    finish: (job: string): Promise<PeSaved> => ipcRenderer.invoke('pdfedit:finish', job),
    abort: (job: string): Promise<void> => ipcRenderer.invoke('pdfedit:abort', job),
    reveal: (key: string): Promise<boolean> => ipcRenderer.invoke('pdfedit:reveal', key)
  },
  journal: {
    list: (): Promise<JournalEntry[]> => ipcRenderer.invoke('journal:list'),
    add: (j: JournalInput): Promise<number> => ipcRenderer.invoke('journal:add', j),
    update: (id: number, j: JournalInput): Promise<void> =>
      ipcRenderer.invoke('journal:update', id, j),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('journal:delete', id)
  },
  /** 상담 기록 (담임) — 이 PC 에만 두고 인수인계 파일에는 넣지 않는다 */
  counsel: {
    load: (year?: number): Promise<{ year: number; years: number[]; records: CounselRecord[]; plans: CounselPlan[]; meta: CounselMeta }> => ipcRenderer.invoke('counsel:load', year),
    save: (input: CounselRecordInput, planId?: string): Promise<{ ok: true; record: CounselRecord } | { ok: false; message: string }> => ipcRenderer.invoke('counsel:save', input, planId),
    remove: (id: string): Promise<boolean> => ipcRenderer.invoke('counsel:delete', id),
    plan: (input: CounselPlanInput): Promise<{ ok: true; plan: CounselPlan } | { ok: false; message: string }> => ipcRenderer.invoke('counsel:plan', input),
    planCancel: (id: string): Promise<boolean> => ipcRenderer.invoke('counsel:planCancel', id),
    meta: (patch: { no?: number; contact?: string; memo?: string; teacher?: string }): Promise<CounselMeta> => ipcRenderer.invoke('counsel:meta', patch)
  },
  /** 세특 작성실 — 명단 · 활동 · 학생별 글은 이 PC 에만 둔다 */
  seteuk: {
    load: (): Promise<{ rosters: SeteukRosters; acts: SeteukActivity[]; rows: Record<string, SeteukRows>; style: SeteukStyle; options: SeteukOptions; config: SeteukConfig; demo: { filled: boolean; canFill: boolean } }> => ipcRenderer.invoke('seteuk:load'),
    saveRoster: (mode: SeteukMode, list: SeteukStudent[]): Promise<SeteukStudent[]> => ipcRenderer.invoke('seteuk:roster', mode, list),
    /** 키 없이 쓸 때 — AI 앱에 붙여 넣을 요청 글(규칙 + 이름을 가린 관찰 기록) */
    request: (actId: string, sid: string): Promise<{ ok: boolean; text?: string; error?: string }> => ipcRenderer.invoke('seteuk:request', actId, sid),
    /** 내 문체 — 예전에 쓴 세특과 문체 카드 */
    saveStyle: (style: SeteukStyle): Promise<SeteukStyle> => ipcRenderer.invoke('seteuk:style', style),
    /** 자동 고쳐쓰기 · 근거 확인 켜고 끄기 */
    saveOptions: (o: SeteukOptions): Promise<SeteukOptions> => ipcRenderer.invoke('seteuk:options', o),
    /** 내 규칙 — 끈 검사 · 내 금지어 · 더할 규칙 · 뺄 칸 */
    saveConfig: (c: SeteukConfig): Promise<SeteukConfig> => ipcRenderer.invoke('seteuk:config', c),
    /** AI 앱용 지침 — Gem · GPT · 프로젝트에 붙여 넣을 글 / Claude 스킬 zip 저장 */
    /** 이 글 조언 — 세특 한 편을 읽은 의견(글은 고쳐 주지 않음). dry 면 보낼 글만 */
    advice: (actId: string, sid: string, model: ModelChoice | null, dry = false): Promise<{ ok: boolean; report?: string; text?: string; error?: string }> =>
      ipcRenderer.invoke('seteuk:advice', actId, sid, model, dry),
    gemText: (actId: string): Promise<{ ok: boolean; text?: string; error?: string }> => ipcRenderer.invoke('seteuk:gem', actId),
    skillSave: (actId: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('seteuk:skill', actId),
    /** 긴 학생 글에서 세특 요점만 뽑기 (짧은 글은 그대로) */
    points: (items: { id: string; text: string }[], model: ModelChoice | null): Promise<{ ok: boolean; out: { id: string; text: string; error?: string }[] }> => ipcRenderer.invoke('seteuk:points', items, model),
    /** 학생부 분석 — 담임 상담 힌트(강점 · 관심의 흐름 · 물어볼 질문 …) */
    review: (req: SeteukReviewRequest): Promise<SeteukReviewReply> => ipcRenderer.invoke('seteuk:review', req),
    /** 학생부 주제 지도 — 주제 · 연결 · 이어 갈 추천 */
    map: (req: SeteukMapRequest): Promise<SeteukMapReply> => ipcRenderer.invoke('seteuk:map', req),
    /** 맞춤법 검사 — 최종본(없으면 초안)의 틀린 구절과 고친 모양. 글은 바꾸지 않는다 */
    spell: (actId: string, sid: string, model: ModelChoice | null): Promise<{ ok: boolean; field?: 'final' | 'ai'; text?: string; fixes?: SeteukSpellFix[]; error?: string }> =>
      ipcRenderer.invoke('seteuk:spell', actId, sid, model),
    ground: (actId: string, sid: string, model: ModelChoice | null): Promise<{ ok: boolean; row?: SeteukRow; error?: string }> => ipcRenderer.invoke('seteuk:ground', actId, sid, model),
    styleCard: (model: ModelChoice | null, dry: boolean): Promise<{ ok: boolean; card?: string; text?: string; error?: string }> => ipcRenderer.invoke('seteuk:styleCard', model, dry),
    demoFill: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('seteuk:demoFill'),
    demoClear: (): Promise<void> => ipcRenderer.invoke('seteuk:demoClear'),
    saveActs: (list: SeteukActivity[]): Promise<SeteukActivity[]> => ipcRenderer.invoke('seteuk:acts', list),
    saveRows: (actId: string, patch: Record<string, Partial<SeteukRow>>): Promise<void> => ipcRenderer.invoke('seteuk:rows', actId, patch),
    write: (req: SeteukWriteRequest): Promise<SeteukWriteReply> => ipcRenderer.invoke('seteuk:write', req),
    cancel: (job: string): Promise<void> => ipcRenderer.invoke('seteuk:cancel', job),
    onProgress: (cb: (p: SeteukProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: SeteukProgress): void => cb(p)
      ipcRenderer.on('seteuk:progress', handler)
      return () => ipcRenderer.removeListener('seteuk:progress', handler)
    },
    /** 엑셀로 주고받기 — 고른 파일의 경로는 화면에 넘기지 않는다 */
    xlsxExport: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('seteuk:xlsxExport'),
    xlsxPick: (): Promise<XlsxPreview | null> => ipcRenderer.invoke('seteuk:xlsxPick'),
    xlsxPreview: (id: string, overwrite: boolean): Promise<XlsxPreview> => ipcRenderer.invoke('seteuk:xlsxPreview', id, overwrite),
    xlsxApply: (id: string, overwrite: boolean): Promise<XlsxPreview> => ipcRenderer.invoke('seteuk:xlsxApply', id, overwrite),
    /** 취합 — 기록 영역마다 저장된 압축본 · 최종본 */
    sums: (): Promise<Record<string, SeteukSums>> => ipcRenderer.invoke('seteuk:sums'),
    saveSum: (rec: string, patch: SeteukSumPatch): Promise<void> => ipcRenderer.invoke('seteuk:sum', rec, patch),
    compress: (req: SeteukCompressRequest): Promise<SeteukCompressReply> => ipcRenderer.invoke('seteuk:compress', req),
    compressCancel: (job: string): Promise<void> => ipcRenderer.invoke('seteuk:compressCancel', job),
    onSumProgress: (cb: (p: SeteukSumProgress) => void): (() => void) => {
      const handler = (_e: unknown, p: SeteukSumProgress): void => cb(p)
      ipcRenderer.on('seteuk:sumProgress', handler)
      return () => ipcRenderer.removeListener('seteuk:sumProgress', handler)
    },
    /** 나이스 입력 양식 — 고른 파일의 경로는 화면에 넘기지 않는다 */
    neisPick: (rec: string, opt: NeisOptions): Promise<NeisPreviewReply | null> => ipcRenderer.invoke('seteuk:neisPick', rec, opt),
    neisPreview: (id: string, rec: string, opt: NeisOptions): Promise<NeisPreviewReply> => ipcRenderer.invoke('seteuk:neisPreview', id, rec, opt),
    neisSave: (id: string, rec: string, opt: NeisOptions): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('seteuk:neisSave', id, rec, opt)
  },
  /** 자유 메모장 — 글 메모 · 자유 워크플로우 */
  memos: {
    list: (): Promise<Memo[]> => ipcRenderer.invoke('memos:list'),
    add: (kind: 'memo' | 'flow', title: string, content: string): Promise<number> =>
      ipcRenderer.invoke('memos:add', kind, title, content),
    update: (id: number, patch: MemoPatch): Promise<void> => ipcRenderer.invoke('memos:update', id, patch),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('memos:delete', id)
  },
  notify: {
    checkNow: (): Promise<void> => ipcRenderer.invoke('notify:checkNow')
  },
  deadlines: {
    list: (): Promise<Deadline[]> => ipcRenderer.invoke('deadlines:list'),
    add: (d: DeadlineInput): Promise<number> => ipcRenderer.invoke('deadlines:add', d),
    update: (id: number, patch: Partial<DeadlineInput>): Promise<void> =>
      ipcRenderer.invoke('deadlines:update', id, patch),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('deadlines:delete', id)
  },
  templates: {
    list: (): Promise<Template[]> => ipcRenderer.invoke('templates:list'),
    add: (t: TemplateInput): Promise<number> => ipcRenderer.invoke('templates:add', t),
    update: (id: number, t: TemplateInput): Promise<void> =>
      ipcRenderer.invoke('templates:update', id, t),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('templates:delete', id)
  },
  privacy: {
    candidates: (text: string): Promise<string[]> => ipcRenderer.invoke('privacy:candidates', text),
    ids: (text: string): Promise<string[]> => ipcRenderer.invoke('privacy:ids', text),
    aliases: (entries: { name: string; role: string }[]): Promise<AliasPair[]> =>
      ipcRenderer.invoke('privacy:aliases', entries),
    mask: (text: string, pairs: AliasPair[]): Promise<string> =>
      ipcRenderer.invoke('privacy:mask', text, pairs),
    scrub: (text: string): Promise<ScrubResult> => ipcRenderer.invoke('privacy:scrub', text),
    /** 보내기 전 확인 — 무엇이 어떤 가명으로 나가는지 */
    peek: (texts: string[], chatId?: string, more?: string[]): Promise<VeilPeek> => ipcRenderer.invoke('privacy:peek', texts, chatId, more),
    words: (): Promise<VeilWords> => ipcRenderer.invoke('privacy:words'),
    setWords: (w: VeilWords): Promise<VeilWords> => ipcRenderer.invoke('privacy:setWords', w)
  },
  docdraft: {
    generate: (
      /** reqId 를 주면 과정 줄을 ai.onChatStep 으로 받는다 */
      args: DocDraftInput & { aliases: AliasPair[]; model?: ModelChoice; reqId?: string }
    ): Promise<DocDraftResult> => ipcRenderer.invoke('docdraft:generate', args),
    save: (args: { name: string; text: string }): Promise<ActionResult> =>
      ipcRenderer.invoke('scenario:save', args),
    extractForm: (args: {
      name: string
      sample: string
      model?: ModelChoice
    }): Promise<FormSketch> => ipcRenderer.invoke('docform:extract', args)
  },
  notices: {
    list: (): Promise<Notice[]> => ipcRenderer.invoke('notices:list'),
    add: (n: NoticeInput): Promise<number> => ipcRenderer.invoke('notices:add', n),
    update: (id: number, n: NoticeInput): Promise<void> =>
      ipcRenderer.invoke('notices:update', id, n),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('notices:delete', id)
  },
  setting: {
    get: (key: string, fallback = ''): Promise<string> =>
      ipcRenderer.invoke('setting:get', key, fallback),
    set: (key: string, value: string): Promise<void> =>
      ipcRenderer.invoke('setting:set', key, value),
    byPrefix: (prefix: string): Promise<{ key: string; value: string }[]> =>
      ipcRenderer.invoke('setting:byPrefix', prefix)
  },
  /** 구독 로그인 — 이 PC 의 공식 프로그램(codex · claude · agy)에 로그인해 둔 구독으로 AI 를 쓴다 */
  sub: {
    status: (p: SubProvider): Promise<SubStatus | null> => ipcRenderer.invoke('sub:status', p),
    /** 그 구독으로 고를 수 있는 모델 (Codex 는 빈 목록) */
    models: (p: SubProvider): Promise<string[]> => ipcRenderer.invoke('sub:models', p),
    login: (p: SubProvider): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('sub:login', p),
    /** PDF → 쪽 그림 부탁 (ChatGPT · Claude 구독으로 PDF 를 보낼 때 — 3.9.16~) */
    onRaster: (cb: (req: { id: string; data: Uint8Array; max: number }) => void): (() => void) => {
      const handler = (_e: unknown, req: { id: string; data: Uint8Array; max: number }): void => cb(req)
      ipcRenderer.on('sub:raster', handler)
      return () => ipcRenderer.removeListener('sub:raster', handler)
    },
    rasterDone: (id: string, r: { images: Uint8Array[]; pages: number } | { error: string }): Promise<void> => ipcRenderer.invoke('sub:rasterDone', id, r)
  },
  /** 구독 프로그램 사본 (3.9.16~) — 크기 · 비우기(누를 때만) · 넘었다는 알림 */
  copies: {
    info: (): Promise<CopiesInfo> => ipcRenderer.invoke('copies:info'),
    clean: (): Promise<{ ok: boolean; error?: string; freed: number; info: CopiesInfo }> => ipcRenderer.invoke('copies:clean'),
    onOver: (cb: (info: CopiesInfo) => void): (() => void) => {
      const handler = (_e: unknown, info: CopiesInfo): void => cb(info)
      ipcRenderer.on('copies:over', handler)
      return () => ipcRenderer.removeListener('copies:over', handler)
    }
  },
  local: {
    load: (): Promise<LocalSettings> => ipcRenderer.invoke('local:load'),
    save: (s: LocalSettings): Promise<void> => ipcRenderer.invoke('local:save', s),
    encrypted: (): Promise<boolean> => ipcRenderer.invoke('local:encrypted')
  },
  /** Gemini 를 Google Cloud(Vertex AI)로 — 서비스 계정 JSON 은 메인이 읽어 암호화해 두고, 화면에는 이메일 · 프로젝트만 온다 */
  vertex: {
    pickSa: (): Promise<{ ok: boolean; canceled?: boolean; error?: string; project?: string; email?: string }> => ipcRenderer.invoke('vertex:pickSa'),
    clearSa: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('vertex:clearSa')
  },
  files: {
    pick: (): Promise<PickedFile[]> => ipcRenderer.invoke('files:pick'),
    extract: (filePath: string): Promise<ExtractedDoc> =>
      ipcRenderer.invoke('files:extract', filePath),
    /** 끌어 놓은 파일의 경로 (일렉트론 32 부터 File.path 가 없어졌다) */
    pathOf: (file: File): string => {
      try {
        return webUtils.getPathForFile(file)
      } catch {
        return ''
      }
    }
  },
  /** 업무 도우미 대화 보관 · 파일 올리기 · 지침 모음 */
  chats: {
    list: (): Promise<ChatMeta[]> => ipcRenderer.invoke('chats:list'),
    get: (id: string): Promise<ChatRecord<Record<string, unknown>> | null> => ipcRenderer.invoke('chats:get', id),
    save: (rec: ChatRecord<unknown>): Promise<{ ok: boolean; meta?: ChatMeta; error?: string }> => ipcRenderer.invoke('chats:save', rec),
    rename: (id: string, title: string): Promise<ChatMeta | null> => ipcRenderer.invoke('chats:rename', id, title),
    remove: (id: string): Promise<boolean> => ipcRenderer.invoke('chats:delete', id),
    folder: (id: string, folder: string): Promise<ChatMeta | null> => ipcRenderer.invoke('chats:folder', id, folder),
    memory: (): Promise<string> => ipcRenderer.invoke('chats:memory'),
    saveMemory: (text: string): Promise<string> => ipcRenderer.invoke('chats:saveMemory', text),
    presets: (): Promise<ChatPreset[]> => ipcRenderer.invoke('chats:presets'),
    savePresets: (list: ChatPreset[]): Promise<ChatPreset[]> => ipcRenderer.invoke('chats:savePresets', list),
    pick: (): Promise<string[]> => ipcRenderer.invoke('chat:pick'),
    paste: (mime: string, data: Uint8Array): Promise<{ attachment?: ChatAttachment; error?: string }> => ipcRenderer.invoke('chat:paste', mime, data),
    search: (q: string): Promise<{ id: string; snippet: string }[]> => ipcRenderer.invoke('chats:search', q),
    backups: (): Promise<{ file: string; kind: string; at: number; count: number }[]> => ipcRenderer.invoke('chats:backups'),
    restore: (file: string): Promise<ActionResult> => ipcRenderer.invoke('chats:restore', file),
    attach: (paths: string[]): Promise<{ attachments: ChatAttachment[]; errors: string[] }> => ipcRenderer.invoke('chat:attach', paths)
  },
  ai: {
    analyze: (args: {
      filename: string
      text: string
      kind: DocKind
      jobTitle: string
      model?: ModelChoice
      /** false 면 이름 · 연락처를 가리지 않는다 */
      hide?: boolean
    }): Promise<AnalyzeResult> => ipcRenderer.invoke('ai:analyze', args),
    answer: (args: {
      jobTitle: string
      query: string
      sources: { label: string; text: string }[]
      model?: ModelChoice
    }): Promise<SearchAnswer> => ipcRenderer.invoke('ai:answer', args),
    /** 업무 도우미 · 일반 대화 — 받는 중인 글은 onChatDelta 로 */
    chatStream: (req: ChatStreamRequest): Promise<ChatStreamReply> => ipcRenderer.invoke('ai:chatStream', req),
    chatStop: (reqId: string): Promise<void> => ipcRenderer.invoke('ai:chatStop', reqId),
    onChatDelta: (cb: (d: ChatDelta) => void): (() => void) => {
      const handler = (_e: unknown, d: ChatDelta): void => cb(d)
      ipcRenderer.on('ai:chatDelta', handler)
      return () => ipcRenderer.removeListener('ai:chatDelta', handler)
    },
    /** 과정 줄 — 지금 하는 일 (대화 · 한글 양식 카드 · 문서 만들기가 준 reqId 로 온다, 3.8.6~) */
    onChatStep: (cb: (s: StepEvent) => void): (() => void) => {
      const handler = (_e: unknown, s: StepEvent): void => cb(s)
      ipcRenderer.on('ai:chatStep', handler)
      return () => ipcRenderer.removeListener('ai:chatStep', handler)
    },
    test: (provider?: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('ai:test', provider),
    /** [최신 목록 불러오기] — 이 서비스가 내 키로 쓸 수 있다고 알려 주는 모델 이름들 */
    listModels: (provider: import('../../shared/types').Provider): Promise<{ ok: boolean; models?: string[]; error?: string }> => ipcRenderer.invoke('ai:listModels', provider),
    onProgress: (cb: (msg: string) => void): (() => void) => {
      const handler = (_e: unknown, msg: string): void => cb(msg)
      ipcRenderer.on('ai:progress', handler)
      return () => ipcRenderer.removeListener('ai:progress', handler)
    }
  },
  /** 나이스 교육정보 개방 포털 (학교 공개 자료) */
  neis: {
    /** 어느 학교에, 어디(학교 서버 · 내 인증키)로 이어져 있는지 */
    link: (): Promise<NeisLink> => ipcRenderer.invoke('neis:link'),
    /** 학교 서버의 학사일정 · 급식이 바뀌었다 */
    onSchool: (cb: () => void): (() => void) => {
      const handler = (): void => cb()
      ipcRenderer.on('school:changed', handler)
      return () => ipcRenderer.removeListener('school:changed', handler)
    },
    schools: (name: string): Promise<NeisResult<NeisSchool[]>> => ipcRenderer.invoke('neis:schools', name),
    meals: (day: string): Promise<NeisMealDay> => ipcRenderer.invoke('neis:meals', day),
    /** day 다음(dir=1) 또는 앞(dir=-1)으로 급식이 있는 날 */
    nextMeals: (day: string, dir: 1 | -1): Promise<NeisMealDay> => ipcRenderer.invoke('neis:nextMeals', day, dir),
    schedule: (from: string, to: string): Promise<NeisResult<NeisDay[]>> => ipcRenderer.invoke('neis:schedule', from, to),
    test: (): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('neis:test'),
    clearCache: (): Promise<void> => ipcRenderer.invoke('neis:clearCache'),
    /** 학급 시간표 (키 필요) */
    classTimetable: (grade: number, cls: number, from: string, to: string): Promise<NeisResult<NeisLesson[]>> =>
      ipcRenderer.invoke('neis:classTimetable', grade, cls, from, to)
  },
  /** 메신저 정리 — 붙여 넣은 글에서 할 일 · 출결 뽑기 (이름은 가려 보냄) */
  msg: {
    /** AI 에 보낼 글(가린 것) 미리 보기 */
    mask: (text: string): Promise<string> => ipcRenderer.invoke('msg:mask', text),
    extract: (text: string, model?: ModelChoice): Promise<{ ok: boolean; error?: string; result?: MsgResult; masked?: string }> =>
      ipcRenderer.invoke('msg:extract', text, model)
  },
  /** 폰에서 온 글 */
  inbox: {
    list: (): Promise<InboxItem[]> => ipcRenderer.invoke('inbox:list'),
    remove: (ids: string[]): Promise<void> => ipcRenderer.invoke('inbox:remove', ids),
    onChanged: (cb: (n: number) => void): (() => void) => {
      const handler = (_e: unknown, n: number): void => cb(n)
      ipcRenderer.on('inbox:changed', handler)
      return () => ipcRenderer.removeListener('inbox:changed', handler)
    }
  },
  /** 폰에서 보내기 — 선생님 구글 계정의 Apps Script 우편함 */
  relay: {
    info: (): Promise<RelayInfoShape> => ipcRenderer.invoke('relay:info'),
    newKey: (): Promise<RelayInfoShape> => ipcRenderer.invoke('relay:newKey'),
    connect: (url: string): Promise<{ ok: boolean; error?: string; info?: RelayInfoShape }> => ipcRenderer.invoke('relay:connect', url),
    disconnect: (): Promise<RelayInfoShape> => ipcRenderer.invoke('relay:disconnect'),
    /** QR 을 다시 찍었음 — '주소가 바뀜' 안내를 닫는다 */
    seenQr: (): Promise<RelayInfoShape> => ipcRenderer.invoke('relay:seenQr'),
    pull: (): Promise<{ ok: boolean; added: number; obs?: number; att?: number; error?: string }> => ipcRenderer.invoke('relay:pull'),
    /** 구글 설문지 응답 시트에서 after(ms) 보다 뒤의 응답만 (스크립트 v3) */
    form: (
      sheetUrl: string,
      after: number
    ): Promise<{ ok: boolean; error?: string; needVer?: number; data?: { title: string; head: string[]; rows: string[][]; times: number[]; last: number; more: boolean } }> =>
      ipcRenderer.invoke('relay:form', sheetUrl, after),
    /** 폰에서 온 수업 관찰 · 출결을 제자리에 넣었을 때 */
    onRouted: (cb: (r: PhoneRouted) => void): (() => void) => {
      const handler = (_e: unknown, r: PhoneRouted): void => cb(r)
      ipcRenderer.on('phone:routed', handler)
      return () => ipcRenderer.removeListener('phone:routed', handler)
    }
  },
  /** 날씨 위젯 (Open-Meteo, 키 없음) */
  weather: {
    at: (lat: number, lon: number, force = false): Promise<WeatherResult> => ipcRenderer.invoke('weather:at', lat, lon, force),
    search: (q: string): Promise<{ ok: boolean; places: WeatherPlace[]; error?: string }> => ipcRenderer.invoke('weather:search', q),
    /** 나이스에 연결한 학교 주소의 시 · 군 · 구 */
    schoolPlace: (): Promise<WeatherPlace | null> => ipcRenderer.invoke('weather:schoolPlace')
  },
  /** 2022 개정 교육과정 성취기준 (3.8.0~) — 프로그램 안의 자료, 인터넷을 쓰지 않는다 */
  curriculum: {
    subjects: (): Promise<{ subjects: CurriculumSubject[]; total: number; version: string }> => ipcRenderer.invoke('curriculum:subjects'),
    search: (q: CurriculumQuery): Promise<CurriculumResult> => ipcRenderer.invoke('curriculum:search', q),
    get: (keys: string[]): Promise<Standard[]> => ipcRenderer.invoke('curriculum:get', keys),
    /** 글 속 성취기준 코드 중 자료에 없는 것 */
    check: (text: string): Promise<CurriculumCheck> => ipcRenderer.invoke('curriculum:check', text)
  },
  /** 학교 시간표 (엑셀에서 읽은 것) */
  tt: {
    get: (): Promise<SchoolTimetable | null> => ipcRenderer.invoke('tt:get'),
    /** 파일을 골라 읽는다. 고르지 않으면 { ok: false, error: '' } */
    /** canAi: 모양을 못 알아봤다 — [AI로 읽기] 를 보일 수 있다 */
    import: (): Promise<{ ok: boolean; tt?: SchoolTimetable; error?: string; canAi?: boolean }> => ipcRenderer.invoke('tt:import'),
    /** 시트마다 수업이 다른 판일 때, 같은 파일을 이 시트 기준으로 다시 읽는다 */
    useSheet: (name: string): Promise<{ ok: boolean; tt?: SchoolTimetable; error?: string }> => ipcRenderer.invoke('tt:useSheet', name),
    /** AI 로 읽기 — 'failed' 방금 못 읽은 파일, 'current' 지금 불러온 파일. 한글 낱말은 가려 보낸다 */
    aiRead: (which: 'failed' | 'current'): Promise<{ ok: boolean; tt?: SchoolTimetable; error?: string }> =>
      ipcRenderer.invoke('tt:aiRead', which),
    onAiProgress: (cb: (msg: string) => void): (() => void) => {
      const handler = (_e: unknown, msg: string): void => cb(msg)
      ipcRenderer.on('tt:aiProgress', handler)
      return () => ipcRenderer.removeListener('tt:aiProgress', handler)
    },
    clear: (): Promise<void> => ipcRenderer.invoke('tt:clear'),
    /** 표준 자료(교사 · 요일 · 교시 · 반 · 과목 · 블록 · 구분)를 엑셀로 저장 */
    exportStandard: (rows: TtRow[]): Promise<ActionResult> => ipcRenderer.invoke('tt:exportStandard', rows)
  },
  /** 물품 품의 목록을 학교 회계 시스템 품목내역 양식(엑셀)으로 저장 (3.9.5~) */
  pumui: {
    save: (lines: PumuiLine[]): Promise<ActionResult> => ipcRenderer.invoke('pumui:save', lines)
  },
  image: {
    savePng: (args: { name: string; dataUrl: string }): Promise<ActionResult> => ipcRenderer.invoke('image:savePng', args)
  },
  /** 학교업무 도움자료 목록 */
  help: {
    catalog: (): Promise<HelpCatalog> => ipcRenderer.invoke('help:catalog'),
    /** 적은 내 업무(여러 줄)에 맞는 것 */
    match: (text: string, level: string): Promise<HelpMatch[]> => ipcRenderer.invoke('help:match', text, level),
    search: (query: string, limit?: number): Promise<HelpHit[]> => ipcRenderer.invoke('help:search', query, limit)
  },
  years: {
    summary: (): Promise<YearSummary[]> => ipcRenderer.invoke('years:summary'),
    setDocs: (ids: number[], year: number): Promise<number> =>
      ipcRenderer.invoke('years:setDocs', ids, year),
    setTasks: (ids: number[], year: number): Promise<number> =>
      ipcRenderer.invoke('years:setTasks', ids, year),
    auto: (): Promise<{ docs: number; tasks: number }> => ipcRenderer.invoke('years:auto'),
    cleanup: (plan: CleanupPlan): Promise<CleanupResult> =>
      ipcRenderer.invoke('years:cleanup', plan)
  },
  briefing: {
    build: (args: { year: number; from: string; to: string }): Promise<string> =>
      ipcRenderer.invoke('briefing:build', args),
    package: (args: {
      year: number
      text: string
      includePersonal: boolean
    }): Promise<ActionResult> => ipcRenderer.invoke('briefing:package', args)
  },
  data: {
    info: (): Promise<{ path: string; backups: string; sizeKb: number }> =>
      ipcRenderer.invoke('data:info'),
    export: (includePersonal = false): Promise<ActionResult> =>
      ipcRenderer.invoke('data:export', includePersonal),
    import: (): Promise<ActionResult> => ipcRenderer.invoke('data:import'),
    clear: (): Promise<ActionResult> => ipcRenderer.invoke('data:clear'),
    openFolder: (target: string): Promise<string> => ipcRenderer.invoke('data:openFolder', target)
  },
  /** 자료 폴더 (3.7.1~) — USB · OneDrive 같은 곳에 두고 학교 · 집 PC 에서 함께 */
  dataLocation: {
    get: (): Promise<{ dir: string; custom: boolean; defaultDir: string; synced: boolean }> => ipcRenderer.invoke('data:location'),
    choose: (): Promise<ActionResult> => ipcRenderer.invoke('data:chooseLocation'),
    reset: (): Promise<ActionResult> => ipcRenderer.invoke('data:resetLocation')
  },
  /** 백업 — 날마다 자동 · 지금 백업 · 이 때로 되돌리기 */
  backup: {
    list: (): Promise<{ file: string; kind: string; at: number; sizeKb: number }[]> => ipcRenderer.invoke('backup:list'),
    now: (): Promise<ActionResult> => ipcRenderer.invoke('backup:now'),
    restore: (file: string): Promise<ActionResult> => ipcRenderer.invoke('backup:restore', file)
  },
  shell: {
    open: (url: string): Promise<string | void> => ipcRenderer.invoke('shell:open', url)
  },
  /** 오류 기록 — %APPDATA%\work-dashboard\logs\error.log (이 PC 에만) */
  log: {
    error: (where: string, message: string, stack = ''): Promise<void> => ipcRenderer.invoke('log:error', { where, message, stack }),
    openFolder: (): Promise<string> => ipcRenderer.invoke('log:open')
  },
  ui: {
    /** 창 제목 줄 · 스크롤바 밝기. 'system' | 'light' | 'dark' */
    setNativeTheme: (mode: string): Promise<void> => ipcRenderer.invoke('ui:nativeTheme', mode),
    /** 글자 크기 — 창 전체 배율 (0.9 ~ 1.25) */
    setZoom: (factor: number): Promise<void> => ipcRenderer.invoke('ui:zoom', factor)
  },
  clipboard: {
    read: (): Promise<string> => ipcRenderer.invoke('clipboard:read'),
    write: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text),
    writeImage: (png: Uint8Array): Promise<boolean> => ipcRenderer.invoke('clipboard:writeImage', png),
    saveImage: (name: string, png: Uint8Array): Promise<ActionResult> => ipcRenderer.invoke('image:save', name, png),
    writeRich: (html: string, text: string): Promise<void> => ipcRenderer.invoke('clipboard:writeRich', html, text)
  },
  /** 학교 한글 양식 */
  hwp: {
    list: (): Promise<HwpForm[]> => ipcRenderer.invoke('hwpforms:list'),
    add: (docKind?: string): Promise<{ added: { id: number; name: string; personal: string[] }[]; errors: string[] }> =>
      ipcRenderer.invoke('hwpforms:add', docKind),
    rename: (id: number, name: string): Promise<void> => ipcRenderer.invoke('hwpforms:rename', id, name),
    /** 이 양식이 어느 문서(문서 만들기의 문서 종류 id)의 양식인지. 빈 문자열이면 묶지 않음 */
    link: (id: number, docKind: string): Promise<void> => ipcRenderer.invoke('hwpforms:link', id, docKind),
    remove: (id: number): Promise<void> => ipcRenderer.invoke('hwpforms:delete', id),
    layout: (ref: FormRef): Promise<FormLayout> => ipcRenderer.invoke('hwpforms:layout', ref),
    /** 양식의 모양(문단·표·글상자) */
    frame: (ref: FormRef): Promise<FrameLayout> => ipcRenderer.invoke('hwpforms:frame', ref),
    /** 양식을 틀로 AI 가 새 문서의 글을 쓴다 */
    compose: (args: {
      ref: FormRef
      content: string
      aliases: AliasPair[]
      /** 문서 종류와 쓰는 법 */
      guide?: string
      model?: ModelChoice
      /** 과정 줄을 ai.onChatStep 으로 받을 번호 */
      reqId?: string
    }): Promise<ComposeResult> =>
      ipcRenderer.invoke('hwpforms:compose', args),
    /** 쓴 글을 양식의 모양으로 한글 파일로 만든다 */
    /** 기본 .hwpx — .hwp 양식은 만든 뒤 이 PC 의 한글로 바꾼다(못 하면 .hwp). format 'hwp' 면 .hwp 로 (3.8.6~) */
    build: (args: { ref: FormRef; items: DocItem[]; name: string; format?: 'hwp' | 'hwpx'; reqId?: string }): Promise<ActionResult & { notes: string[] }> =>
      ipcRenderer.invoke('hwpforms:build', args),
    fillSlots: (args: {
      ref: FormRef
      values: Record<string, string>
      blanks: Record<string, string>
      name: string
    }): Promise<FormFillResult> => ipcRenderer.invoke('hwpforms:fillSlots', args),
    /** 출결 기록 → 결석계. 건마다 값을 양식에 넣어 폴더에 한 파일씩 저장 (3.7.8~) */
    makeAttDocs: (args: {
      ref: FormRef
      items: { fileName: string; values: Record<string, string>; blanks: Record<string, string> }[]
    }): Promise<{ ok: boolean; written: number; failed: { name: string; message: string }[]; folder: string; first: string; message: string }> =>
      ipcRenderer.invoke('attdocs:make', args),
    newDoc: (args: { name: string; text: string }): Promise<ActionResult> => ipcRenderer.invoke('hwp:newDoc', args),
    /** 도우미 답(마크다운)을 제목 · 목록 · 표를 살린 한글 문서로 — name 은 문서 제목(없으면 빈 글) */
    answerDoc: (args: { name: string; markdown: string }): Promise<ActionResult> => ipcRenderer.invoke('hwp:answerDoc', args),
    /** 이 프로그램이 방금 저장한 파일만 열 수 있다 */
    open: (target: string): Promise<string> => ipcRenderer.invoke('files:openSaved', target),
    reveal: (target: string): Promise<void> => ipcRenderer.invoke('files:revealSaved', target)
  },
  /** 받은 공문으로 기안문 쓰기 */
  gianmun: {
    draft: (args: GianmunDraftRequest): Promise<GianmunDraftReply> => ipcRenderer.invoke('gianmun:draft', args),
    save: (args: { name?: string; text: string }): Promise<GianmunSaveReply> => ipcRenderer.invoke('gianmun:save', args),
    /** 한글로 짠 쪽 모양 (한글이 없으면 why 에 까닭) */
    preview: (text: string): Promise<{ pdf?: Uint8Array; why: string }> => ipcRenderer.invoke('gianmun:preview', text)
  },
  /** 발표자료(PPT) */
  slides: {
    pickDesign: (): Promise<{ ok: boolean; source?: DesignSource; error?: string }> =>
      ipcRenderer.invoke('slides:pickDesign'),
    draft: (args: {
      input: { topic: string; audience: string; count: number; minutes: number; material: string; notes: boolean }
      model?: ModelChoice
      hide?: boolean
    }): Promise<{ ok: boolean; deck?: Deck; error?: string; hidden?: string }> => ipcRenderer.invoke('slides:draft', args),
    save: (args: { deck: Deck; design: DesignSource }): Promise<ActionResult & { notes: string[] }> =>
      ipcRenderer.invoke('slides:save', args)
  },
  /** AI 문서 작업실 — 학교 문서 만들기 안의 작업 화면 (3.8.6~) */
  studio: {
    list: (): Promise<StudioSource[]> => ipcRenderer.invoke('studio:list'),
    add: (asForm: boolean): Promise<{ added: StudioSource[]; errors: string[] }> => ipcRenderer.invoke('studio:add', asForm),
    /** 보관한 공문을 근거 자료로 (업무의 [문서 만들기]). 0 이면 앞서 이렇게 넣은 것을 뺀다 */
    addDoc: (docId: number, names?: string[]): Promise<StudioSource[]> => ipcRenderer.invoke('studio:addDoc', docId, names),
    remove: (id: string): Promise<void> => ipcRenderer.invoke('studio:remove', id),
    scanBytes: (id: string): Promise<Uint8Array | null> => ipcRenderer.invoke('studio:scanBytes', id),
    draft: (args: { req: StudioRequest; model?: ModelChoice }): Promise<StudioDraft> => ipcRenderer.invoke('studio:draft', args),
    build: (spec: string): Promise<StudioBuild> => ipcRenderer.invoke('studio:build', spec),
    /** 등록한 양식을 틀로 설계도 짜기 · 한글로 짜기 (학교 문서 만들기, 3.8.6~) */
    formDraft: (args: { req: StudioFormRequest; model?: ModelChoice }): Promise<StudioFormDraft> => ipcRenderer.invoke('studio:formDraft', args),
    formBuild: (args: { formId: number; plan: string; title: string }): Promise<StudioBuild> => ipcRenderer.invoke('studio:formBuild', args),
    visual: (args: { spec: string; pages: StudioPicture[]; names?: string[]; model?: ModelChoice }): Promise<StudioVisual> => ipcRenderer.invoke('studio:visual', args),
    cancel: (): Promise<void> => ipcRenderer.invoke('studio:cancel'),
    save: (format: 'hwp' | 'hwpx'): Promise<ActionResult> => ipcRenderer.invoke('studio:save', format),
    onProgress: (cb: (line: string) => void): (() => void) => {
      const handler = (_e: unknown, line: string): void => cb(line)
      ipcRenderer.on('studio:progress', handler)
      return () => ipcRenderer.removeListener('studio:progress', handler)
    }
  },
  /** 윈도우 기한 알림을 눌렀을 때 열 곳 */
  onNotifyOpen: (cb: (t: { page: '로드맵' | '달력' | '기한'; task?: number }) => void): (() => void) => {
    const handler = (_e: unknown, t: { page: '로드맵' | '달력' | '기한'; task?: number }): void => cb(t)
    ipcRenderer.on('notify:open', handler)
    return () => ipcRenderer.removeListener('notify:open', handler)
  },
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  /** 의견 보내기에 채울 운영체제 이름 · 버전 */
  appOs: (): Promise<string> => ipcRenderer.invoke('app:os'),
  update: {
    check: (): Promise<UpdateInfo> => ipcRenderer.invoke('update:check'),
    download: (): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke('update:download'),
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    onProgress: (cb: (percent: number) => void): (() => void) => {
      const handler = (_e: unknown, percent: number): void => cb(percent)
      ipcRenderer.on('update:progress', handler)
      return () => ipcRenderer.removeListener('update:progress', handler)
    },
    onDownloaded: (cb: () => void): (() => void) => {
      const handler = (): void => cb()
      ipcRenderer.on('update:downloaded', handler)
      return () => ipcRenderer.removeListener('update:downloaded', handler)
    },
    onError: (cb: (msg: string) => void): (() => void) => {
      const handler = (_e: unknown, msg: string): void => cb(msg)
      ipcRenderer.on('update:error', handler)
      return () => ipcRenderer.removeListener('update:error', handler)
    }
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
