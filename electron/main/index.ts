import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  shell,
  Tray
} from 'electron'
import path from 'node:path'
import os from 'node:os'
import * as db from './db'
import { installCrashHandlers, logDir, logError, logRendererError } from './errlog'
import { joinParts } from '../../shared/bundle'
import { askedOf, pickPassages } from '../../shared/passages'
import { addOriginals, bundleOf, bundleTexts, chatFiles, clearViews, copyOriginals, drop as dropOriginals, keepOriginal, originalPath, previewGianmun, previewOriginal, sweepOriginals, withAttachments } from './originals'
import { DB_NAME, defaultDir, looksSynced, otherLock, releaseLock, resolveLocation, takeLock, writeLocation } from './datalocation'
import { encryptionAvailable, loadLocalSettings, localForRenderer, saveLocalSettings } from './secrets'
import { clearServiceAccount, pickServiceAccount } from './vertex'
import { extractFile } from './extract'
import {
  analyzeDocument,
  answerFromSources,
  askForTimetable,
  CHAT_TIMEOUT,
  chatStream,
  composeFromForm,
  draftSlides,
  extractDocForm,
  draftGianmun,
  generateDocDraft,
  testConnection,
  listModels,
  type SlideDraftInput
} from './ai'
import { setPdfRaster, stopSubs, subLogin, subModels, subStatus, sweepSubFiles } from './subscription'
import { pdfRasterVia } from './pdfRaster'
import { checkCopies, cleanCopies, copiesInfo, watchCopies } from './copies'
import { isSubProvider } from '../../shared/subscription'
import { buildGianmun } from './hwpxbuild'
import { answerToHwpx, fillSlots, kindOf, readLayout, textToHwpx } from './hwpdoc'
import { extractRef, formatGianmun, GIANMUN_BUDGET, type GianmunDraftRequest } from '../../shared/gianmun'
import { exportFileName } from '../../shared/answerdoc'
import { buildFromFrame, readFrame } from './hwpgen'
import { helpCatalog, helpForChat, helpMatch, helpSearch, myHelpLine } from './helpdocs'
import { campusAct, campusConnect, campusDisconnect, campusRefresh, campusSchool, campusState, campusSubmit, campusSwapAct, campusSwapPicks, campusSwaps, campusTraining, campusUnsubmit, startCampus } from './campus'
import { clearGcalCache, exportIcs, gcalEvents, gcalTest } from './gcal'
import type { PlanInput, RecordInput } from '../../shared/counsel'
import { counselDelete, counselLoad, counselMetaSave, counselPlan, counselPlanCancel, counselSave } from './counsel'
import { getCatalog } from './catalog'
import { addPaths, cancelOcr, clearOcr, continueOcr, pickFiles, runOcr, saveXlsx } from './ocr'
import { addFolder, cancelBatch, pickFolder, runBatch, saveBatch } from './batch'
import { addPaths as addConvertPaths, addSplit, cancelConvert, pickFiles as pickConvertFiles, pickFolder as pickConvertFolder, pickSplit, revealOutput, runConvert, runSplit } from './convert'
import type { ConvRequest } from '../../shared/convert'
import { abortSave as abortPdfEdit, beginSave as beginPdfEdit, clearPdfEdit, fileBytes as pdfEditBytes, finishSave as finishPdfEdit, forget as forgetPdfEdit, openPaths as openPdfEdit, pdfjsAsset, pickImage as pickPdfEditImage, pickPdfs as pickPdfEdit, putPart as putPdfEdit, revealSaved as revealPdfEdit } from './pdfedit'
import { seteukCancel, seteukDemoClear, seteukDemoFill, seteukLoad, seteukRequest, seteukSaveActs, seteukSaveRoster, seteukSaveRows, seteukAdvice, seteukGemText, seteukGround, seteukSpell, seteukPoints, seteukReview, seteukMap,seteukSaveConfig, seteukSkillSave, seteukSaveOptions, seteukSaveStyle, seteukStyleCard, seteukWrite } from './seteuk'
import type { SeteukActivity, SeteukConfig, SeteukMode, SeteukOptions, SeteukRow, SeteukStudent, SeteukStyle, SeteukWriteRequest } from '../../shared/seteuk'
import { seteukCompress, seteukCompressCancel, seteukNeisPick, seteukNeisPreview, seteukNeisSave, seteukSaveSum, seteukSums } from './seteukSum'
import type { SeteukCompressRequest, SeteukSumPatch } from '../../shared/seteukSum'
import type { NeisOptions } from '../../shared/seteukNeis'
import type { SeteukReviewRequest } from '../../shared/seteukReview'
import type { SeteukMapRequest } from '../../shared/seteukMap'
import { seteukXlsxApply, seteukXlsxExport, seteukXlsxPick, seteukXlsxPreview } from './seteukXlsx'
import type { BatchOptions, BatchRequest, BatchRow } from '../../shared/batch'
import { backupChats, deleteChat, folderChat, getChat, getMemory, saveMemory, listChatBackups, listChats, listPresets, renameChat, restoreChats, saveChat, savePasted, savePresets, searchChats } from './chats'
import type { ChatAttachment, ChatStreamReply, ChatStreamRequest } from '../../shared/chat'
import { CHAT_IMAGE_TYPES, CHAT_MAX_FILE } from '../../shared/chat'
import type { WorkStep } from '../../shared/steps'
import { hancomProblem, runHancom, said } from './hancomDoc'
import type { OcrRequest } from '../../shared/ocr'
import type { MdTable } from '../../shared/mdtable'
import { classTimetable, clearNeisCache, mealsOn, neisLink, nextMealDay, scheduleCached, schoolInfoForDocs, searchSchools, testNeis } from './neis'
import type { TtRow } from '../../shared/timetable'
import type { PumuiLine } from '../../shared/pumui'
import { pumuiWorkbook } from './pumui'
import { STD_EXAMPLE, aiReadTimetable, importTimetable, loadTimetable, rereadWithSheet, standardWorkbook } from './timetable'
import { schoolContext } from './context'
import { dropChatVeil, peek as veilPeek, veilWords } from './veil'
import { cleanWords } from '../../shared/privacy'
import { findNames } from './pii'
import { schoolPlace, searchPlaces, weatherAt } from './weather'
import { curriculumCheck, curriculumGet, curriculumSearch, curriculumSubjects } from './curriculum'
import type { CurriculumQuery } from '../../shared/curriculum'
import { extractMessages, inboxList, inboxRemove, maskMessages, relayConnect, relayDisconnect, relayForm, relayInfo, relayNewKey, relayPull, relayPushSoon, relaySeenQr, startRelayWatch, stopRelayWatch } from './messenger'
import { ymd } from '../../shared/neis'
import { withSchool } from '../../shared/campusSchool'
import { buildFromTemplate, buildWithTheme, readDesignMd, readPptxDesign } from './slides'
import type {
  ComposeResult,
  DocItem,
  FormEdit,
  FormFillResult,
  FormRef,
  FrameLayout,
  HwpKind
} from '../../shared/hwpform'
import type { Deck, DesignSource } from '../../shared/slides'
import {
  buildAliases,
  findIdNumbers,
  findNameCandidates,
  maskText,
  scrubPersonal
} from './anonymize'
import { buildBriefing } from './briefing'
import { checkForUpdate } from './update'
import { downloadUpdate, installUpdate, wireAutoUpdate } from './autoupdate'
import { applyLocalSettings, checkDeadlinesNow, setNotifyOpener, stopDeadlineWatch } from './notify'
import fs from 'node:fs'
import {
  addDocSources as studioAddDocs,
  addSources as studioAdd,
  dropDocSources as studioDropDocs,
  buildDoc as studioBuild,
  buildWithForm as studioFormBuild,
  draftWithForm as studioFormDraft,
  cleanupStudio,
  draftDoc as studioDraft,
  lastBuilt as studioLast,
  listSources as studioList,
  removeSource as studioRemove,
  sourceBytes as studioScanBytes,
  visualCheck as studioVisual
} from './docstudio'
import type { StudioFormRequest, StudioPicture, StudioRequest } from '../../shared/docspec'
import type {
  AliasPair,
  CalEventInput,
  CleanupPlan,
  DocDraftInput,
  DeadlineInput,
  DocInput,
  DocKind,
  JournalInput,
  LocalSettings,
  MemoPatch,
  ModelChoice,
  NoticeInput,
  TaskInput,
  TemplateInput
} from '../../shared/types'
import { SUPPORTED_EXTENSIONS } from '../../shared/types'
import { pickYearFolder, pickYearList } from './yearImport'
import type { StepInput, StepPatch } from '../../shared/work'
import { asksDue } from '../../shared/work'
import { dueForChat } from './dueForChat'

let mainWindow: BrowserWindow | null = null

/**
 * [파일 고르기] 창에서 사람이 고른 파일. 업무 도우미 대화에 올린 한글 파일을 양식으로
 * 쓸 때, 화면이 넘긴 경로가 정말 사람이 고른 것인지 이것으로 확인한다.
 */
const pickedPaths = new Set<string>()
let tray: Tray | null = null

/** 진짜 종료하려는 중인지. 트레이로 숨기기와 구분하기 위한 것. */
let quitting = false

function trayIconPath(): string {
  return path.join(app.getAppPath(), 'build', 'icon.png')
}

function showWindow(): void {
  if (!mainWindow) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** 시계 옆에 아이콘을 올린다. 아이콘 파일이 없으면 조용히 넘어간다. */
function createTray(): void {
  if (tray) return
  try {
    const img = nativeImage.createFromPath(trayIconPath())
    if (img.isEmpty()) return

    tray = new Tray(img.resize({ width: 16, height: 16 }))
    tray.setToolTip('업무데스크 오르빗')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '창 열기', click: () => showWindow() },
        { label: '기한 지금 확인', click: () => checkDeadlinesNow() },
        { type: 'separator' },
        {
          label: '완전히 종료',
          click: () => {
            quitting = true
            app.quit()
          }
        }
      ])
    )
    tray.on('double-click', () => showWindow())
  } catch {
    // 트레이를 못 만드는 환경이면 없이 동작한다.
    tray = null
  }
}

function destroyTray(): void {
  tray?.destroy()
  tray = null
}

/** 설정에 맞춰 트레이를 올리거나 내린다. */
function syncTray(): void {
  if (loadLocalSettings().keep_in_tray) createTray()
  else destroyTray()
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: '업무데스크 오르빗',
    autoHideMenuBar: true,
    backgroundColor: '#f6f7f9',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // 자동 실행으로 켜졌고 [켤 때 창은 띄우지 않기]를 골랐을 때만 창 없이 트레이에만 올린다.
  // 설정도 함께 본다 — 예전 판이 '--hidden' 을 붙여 등록해 둔 자동 실행으로 켜져도 창이 뜨게.
  const settings = loadLocalSettings()
  const startHidden = process.argv.includes('--hidden') && settings.keep_in_tray && settings.start_hidden
  mainWindow.on('ready-to-show', () => {
    if (!startHidden) mainWindow?.show()
  })

  // [트레이에 남기기]가 켜져 있으면 창을 닫아도 프로그램은 살아 있게 한다.
  // 그래야 기한 알림이 뜬다. 완전히 끄려면 트레이 메뉴의 [완전히 종료].
  mainWindow.on('close', (e) => {
    if (quitting || !loadLocalSettings().keep_in_tray) return
    e.preventDefault()
    mainWindow?.hide()
  })

  // 앱 안에서 외부 링크를 열면 기본 브라우저로 보낸다.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  // 본창은 오르빗 화면만 띄운다 — 바깥 페이지가 본창에 들어오면 화면용 통로(window.api)를 쓸 수 있게 되므로 막고, 바깥 브라우저로 보낸다
  const ownPage = (url: string): boolean => (devUrl ? url.startsWith(devUrl) : url.startsWith('file://'))
  const guard = (e: Electron.Event, url: string): void => {
    if (ownPage(url)) return
    e.preventDefault()
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  }
  mainWindow.webContents.on('will-navigate', guard)
  mainWindow.webContents.on('will-redirect', guard)
  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function send(channel: string, payload: unknown): void {
  mainWindow?.webContents.send(channel, payload)
}

/** 인수인계 꾸러미 폴더에 함께 넣는 안내문 */
function readmeText(job: string): string {
  return `${job} 업무 인수인계 꾸러미

이 폴더에 세 가지가 들어 있습니다.

1. 인수인계서 (.txt)
   먼저 이것부터 읽으세요. 한 해가 어떻게 돌아가는지, 업무별로 어떤 순서로
   처리하는지, 무엇을 조심해야 하는지가 적혀 있습니다.
   한글에서 열어 인쇄하셔도 됩니다.

2. 인수인계 파일 (.db)
   업무데스크 오르빗(일정 · 기한 · 학교 문서 · 한 해 업무 흐름을 함께 쓰는 교사용 프로그램)에서 여는 파일입니다.
   공문 원문, 업무와 단계, 흐름도, 서식이 모두 들어 있어
   검색하고 이어서 쓸 수 있습니다.

3. 이 안내문

프로그램은 아래에서 받으실 수 있습니다.
https://github.com/sced9120/work-dashboard/releases/latest

설치한 뒤 처음 실행하면 [인수인계 파일 불러오기] 를 고르고
위 .db 파일을 열면 됩니다.
`
}

function registerIpc(): void {
  /* ---------- 업무 ---------- */
  ipcMain.handle('tasks:list', () => db.listTasks())
  ipcMain.handle('tasks:add', (_e, t: TaskInput) => db.addTask(t))
  ipcMain.handle('tasks:update', (_e, id: number, patch: Partial<TaskInput>) =>
    db.updateTask(id, patch)
  )
  ipcMain.handle('tasks:delete', (_e, id: number) => db.deleteTask(id))
  // 여러 건을 한 번에. 건마다 DB 전체를 다시 쓰지 않도록 묶어서 저장한다.
  ipcMain.handle('tasks:addMany', (_e, list: TaskInput[]) =>
    db.addTasks(list)
  )
  ipcMain.handle('tasks:copy', (_e, id: number, year: number) => db.copyTask(Number(id), Number(year)))

  /* ---------- 전임자 공문으로 한 해 흐름 (3.9.15~) ---------- */
  ipcMain.handle('year:pickFolder', async () => {
    const got = await pickYearFolder(mainWindow)
    for (const f of got?.files ?? []) pickedPaths.add(path.resolve(f.path))
    return got
  })
  ipcMain.handle('year:pickList', () => pickYearList(mainWindow))
  ipcMain.handle('year:seen', () => db.seenBefore())
  ipcMain.handle('work:repeatSteps', (_e, taskId: number, steps: string[]) => db.setRepeatSteps(Number(taskId), Array.isArray(steps) ? steps.map(String) : []))

  /* ---------- 업무의 단계 · 자료 · 묶음 (3.9.6~) ---------- */
  ipcMain.handle('steps:list', (_e, taskId: number) => db.listSteps(Number(taskId)))
  ipcMain.handle('steps:counts', () => db.stepCounts())
  ipcMain.handle('steps:dated', () => db.datedSteps())
  ipcMain.handle('steps:add', (_e, taskId: number, list: StepInput[], at?: number) => db.addSteps(Number(taskId), Array.isArray(list) ? list : [], at))
  ipcMain.handle('steps:update', (_e, id: number, patch: StepPatch) => db.updateStep(Number(id), patch ?? {}))
  ipcMain.handle('steps:remove', (_e, id: number) => db.removeStep(Number(id)))
  ipcMain.handle('steps:reorder', (_e, taskId: number, ids: number[]) => db.reorderSteps(Number(taskId), ids.map(Number)))
  ipcMain.handle('work:meta', (_e, taskId: number) => db.workMeta(Number(taskId)))
  ipcMain.handle('work:undo', (_e, taskId: number, keep: boolean) => db.undoMerge(Number(taskId), !!keep))
  ipcMain.handle('work:problem', () => db.workProblem())
  ipcMain.handle('work:files', (_e, taskId: number) => db.listFiles(Number(taskId)))
  ipcMain.handle('work:addDoc', (_e, taskId: number, docId: number, name: string) =>
    db.addFile({ task_id: Number(taskId), step_id: 0, kind: 'doc', ref_id: Number(docId), name: String(name ?? ''), path: '' })
  )
  // 파일은 자리만 기억한다. 화면이 보낸 경로가 아니라 여기서 고른 것 · 여기서 저장한 것만 받는다
  ipcMain.handle('work:pickFile', async (_e, taskId: number) => {
    if (!mainWindow) return db.listFiles(Number(taskId))
    const res = await dialog.showOpenDialog(mainWindow, { title: '업무에 붙일 파일 고르기', properties: ['openFile', 'multiSelections'] })
    for (const f of res.canceled ? [] : res.filePaths) {
      db.addFile({ task_id: Number(taskId), step_id: 0, kind: 'file', ref_id: 0, name: path.basename(f), path: f })
    }
    return db.listFiles(Number(taskId))
  })
  // 방금 [파일 고르기] 로 고른 파일만 — 화면이 보낸 다른 경로는 받지 않는다
  ipcMain.handle('work:addPicked', (_e, taskId: number, file: string) => {
    const full = path.resolve(String(file ?? ''))
    if (pickedPaths.has(full)) db.addFile({ task_id: Number(taskId), step_id: 0, kind: 'file', ref_id: 0, name: path.basename(full), path: full })
    return db.listFiles(Number(taskId))
  })
  ipcMain.handle('work:addMade', (_e, taskId: number, file: string, stepId?: number) => {
    const step = db.listSteps(Number(taskId)).some((s) => s.id === Number(stepId)) ? Number(stepId) : 0
    if (savedPaths.has(path.resolve(String(file ?? '')))) db.addFile({ task_id: Number(taskId), step_id: step, kind: 'made', ref_id: 0, name: path.basename(file), path: file })
    return db.listFiles(Number(taskId))
  })
  ipcMain.handle('work:removeFile', (_e, id: number) => db.removeFile(Number(id)))
  const openAny = async (file: string, none: string): Promise<{ ok: boolean; message: string }> => {
    if (!file) return { ok: false, message: none }
    if (!fs.existsSync(file)) return { ok: false, message: `파일을 찾을 수 없습니다. 옮겼거나 지운 것 같습니다: ${file}` }
    // 문서 · 그림만 바로 열고, 실행될 수 있는 파일은 폴더에서 보여 주기만 한다
    if (!/\.(hwpx?|hwtx?|pdf|docx?|xlsx?|xlsm|pptx?|csv|txt|md|rtf|odt|ods|zip|jpe?g|png|gif|bmp|webp|tiff?)$/i.test(file)) {
      shell.showItemInFolder(file)
      return { ok: true, message: '' }
    }
    const err = await shell.openPath(file)
    return { ok: !err, message: err }
  }
  ipcMain.handle('work:openFile', async (_e, id: number) => {
    const file = db.filePath(Number(id))
    return openAny(file, '파일이 있던 자리를 모릅니다. 전임자의 PC 에 있던 파일이면 파일을 따로 받아 다시 붙여 주세요.')
  })
  ipcMain.handle('bundles:load', () => db.loadBundles())
  ipcMain.handle('bundles:pin', (_e, ids: number[], name: string) => db.pinTasks(ids.map(Number), String(name ?? '')))
  ipcMain.handle('bundles:rename', (_e, from: string, to: string) => db.renameBundle(String(from), String(to)))
  ipcMain.handle('bundles:attach', (_e, from: string, to: string) => db.attachContent(String(from), String(to)))
  ipcMain.handle('bundles:remove', (_e, name: string) => db.removeBundle(String(name)))

  /* ---------- 보관 문서 (공문 원문) ---------- */
  ipcMain.handle('docs:list', () => db.listDocs())
  ipcMain.handle('docs:get', (_e, id: number) => db.getDoc(id))
  ipcMain.handle('docs:add', (_e, d: DocInput) => db.addDoc(d))
  ipcMain.handle('docs:delete', (_e, id: number) => {
    db.deleteDoc(id)
    dropOriginals(db.dropOrphanFiles())
  })
  /* 원본 파일 · 본문과 첨부 묶음 (3.9.11~) */
  ipcMain.handle('origin:keep', (_e, headId: number, files: { path: string; docId: number }[]) => {
    const failed: string[] = []
    for (const f of (Array.isArray(files) ? files : []).slice(0, 60)) {
      const full = path.resolve(String(f?.path ?? ''))
      if (!pickedPaths.has(full) || !db.getDoc(Number(headId))) continue
      const r = keepOriginal(Number(headId), Number(f.docId) || 0, full)
      if (!r.ok) failed.push(r.message)
    }
    return failed
  })
  ipcMain.handle('origin:bundle', (_e, docId: number) => bundleOf(Number(docId)))
  ipcMain.handle('origin:pick', async (_e, docId: number) => {
    if (!mainWindow) return { added: 0, errors: [] }
    const res = await dialog.showOpenDialog(mainWindow, { title: '이 공문의 원본 · 첨부 파일 고르기', properties: ['openFile', 'multiSelections'] })
    return res.canceled ? { added: 0, errors: [] } : addOriginals(Number(docId), res.filePaths)
  })
  ipcMain.handle('origin:open', (_e, fileId: number) => openAny(originalPath(Number(fileId)), '이 PC 에 원본 파일이 없습니다. [원본 파일 넣기]로 다시 넣어 주세요.'))
  ipcMain.handle('origin:remove', (_e, fileId: number) => dropOriginals(db.removeDocFile(Number(fileId))))
  ipcMain.handle('origin:preview', (_e, fileId: number) => previewOriginal(Number(fileId)))
  ipcMain.handle('origin:chatFiles', (_e, docId: number, names?: string[]) => {
    const r = chatFiles(Number(docId), Array.isArray(names) ? names.map(String) : undefined)
    // 우리가 보관한 사본만 — 도우미가 다시 읽고, 한글 파일은 양식으로 쓸 수 있게
    for (const a of r.attachments) if (a.path) pickedPaths.add(path.resolve(a.path))
    return r
  })
  /** 첨부로 온 한글 서식을 학교 한글 양식에 넣고 그 번호를. 같은 것이 있으면 그것을 */
  ipcMain.handle('origin:toForm', async (_e, fileId: number) => {
    const file = originalPath(Number(fileId))
    const name = db.docFile(Number(fileId))?.name ?? ''
    if (!file) return { id: 0, message: '이 PC 에 원본 파일이 없습니다.' }
    try {
      const data = new Uint8Array(fs.readFileSync(file))
      const had = db.listHwpForms().find((f) => f.filename === name && db.getHwpFormData(f.id)?.length === data.length)
      if (had) return { id: had.id, message: '' }
      const kind = kindOf(data)
      if (!kind) throw new Error('한글 파일이 아닙니다.')
      const layout = await readLayout(data)
      if (!layout.ok) throw new Error(layout.error || '읽지 못했습니다.')
      return { id: db.addHwpForm(name.replace(/\.(hwpx?)$/i, ''), name, kind, data), message: '' }
    } catch (e) {
      return { id: 0, message: `${name}: ${e instanceof Error ? e.message : String(e)}` }
    }
  })
  ipcMain.handle('docs:count', () => db.docCount())
  ipcMain.handle('docs:addMany', (_e, list: DocInput[]) =>
    db.batched(() => list.map((d) => db.addDoc(d)))
  )
  ipcMain.handle('docs:guessDate', (_e, text: string) => db.guessDocDate(text))
  ipcMain.handle('docs:setDate', (_e, id: number, date: string) => db.setDocDate(id, date))

  /* ---------- 업무 일지 ---------- */
  ipcMain.handle('journal:list', () => db.listJournal())
  ipcMain.handle('journal:add', (_e, j: JournalInput) => db.addJournal(j))
  ipcMain.handle('journal:update', (_e, id: number, j: JournalInput) => db.updateJournal(id, j))
  ipcMain.handle('journal:delete', (_e, id: number) => db.deleteJournal(id))

  /* ---------- 자유 메모장 ---------- */
  ipcMain.handle('memos:list', () => db.listMemos())
  ipcMain.handle('memos:add', (_e, kind: 'memo' | 'flow', title: string, content: string) =>
    db.addMemo(kind, String(title ?? ''), String(content ?? ''))
  )
  ipcMain.handle('memos:update', (_e, id: number, patch: MemoPatch) => db.updateMemo(Number(id), patch ?? {}))
  ipcMain.handle('memos:delete', (_e, id: number) => db.deleteMemo(Number(id)))

  /* ---------- 달력 일정 ---------- */
  // 학교 서버의 학사일정은 저장하지 않고 얹어서 보여 준다 (id 가 음수, 읽기 전용)
  ipcMain.handle('events:list', () => withSchool(db.listEvents(), campusSchool()?.data ?? null))
  ipcMain.handle('events:between', (_e, from: string, to: string) =>
    withSchool(db.listEventsBetween(from, to), campusSchool()?.data ?? null, from, to)
  )
  ipcMain.handle('events:add', (_e, v: CalEventInput) => db.addEvent(v))
  ipcMain.handle('events:update', (_e, id: number, patch: Partial<CalEventInput>) =>
    db.updateEvent(id, patch)
  )
  ipcMain.handle('events:delete', (_e, id: number) => db.deleteEvent(id))
  ipcMain.handle('events:addMany', (_e, list: CalEventInput[]) =>
    db.addEventsMany(Array.isArray(list) ? list.slice(0, 1000) : [])
  )

  /* ---------- 구글 캘린더 (원하는 사람만) ---------- */
  const dayArg = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  ipcMain.handle('gcal:events', (_e, from: string, to: string) =>
    dayArg(from) && dayArg(to) ? gcalEvents(dayArg(from), dayArg(to)) : { ok: false, events: [], error: '기간이 맞지 않습니다.' }
  )
  ipcMain.handle('gcal:test', () => gcalTest())
  ipcMain.handle('gcal:clearCache', () => clearGcalCache())
  ipcMain.handle('gcal:export', (_e, args: { from: string; to: string; deadlines: boolean; memo: boolean; steps?: boolean }) =>
    exportIcs(mainWindow, { from: dayArg(args?.from), to: dayArg(args?.to), deadlines: !!args?.deadlines, memo: !!args?.memo, steps: !!args?.steps })
  )

  /* ---------- 학교 서버 (캠퍼스뷰) ---------- */
  ipcMain.handle('campus:state', () => campusState())
  ipcMain.handle('campus:refresh', () => campusRefresh())
  ipcMain.handle('campus:connect', (_e, text: unknown) => campusConnect(typeof text === 'string' ? text.slice(0, 500) : ''))
  ipcMain.handle('campus:disconnect', () => campusDisconnect())
  ipcMain.handle('campus:act', (_e, action: string, body: unknown) => campusAct(action, body))
  ipcMain.handle('campus:training', () => campusTraining())
  ipcMain.handle('campus:submit', (_e, id: string, courses: string[]) => campusSubmit(mainWindow, id, Array.isArray(courses) ? courses : []))
  ipcMain.handle('campus:unsubmit', (_e, fileId: string) => campusUnsubmit(fileId))
  ipcMain.handle('campus:swaps', () => campusSwaps())
  ipcMain.handle('campus:swapPicks', (_e, lesson: unknown) => campusSwapPicks(lesson))
  ipcMain.handle('campus:swapAct', (_e, action: unknown, body: unknown) => campusSwapAct(action, body))

  /* ---------- 도구 모음 · 받은 테마 (저장소의 remote/catalog.json) ---------- */
  ipcMain.handle('catalog:get', (_e, force?: boolean) => getCatalog(force === true))

  /* ---------- 스캔 문서 → 엑셀 (OCR, 사용자의 Gemini 키) ---------- */
  ipcMain.handle('ocr:pick', () => pickFiles(mainWindow))
  ipcMain.handle('ocr:add', (_e, paths: string[]) => addPaths(paths))
  ipcMain.handle('ocr:run', (_e, req: OcrRequest) => runOcr(req, (p) => send('ocr:progress', { tab: req?.tab, ...p })))
  ipcMain.handle('ocr:continue', (_e, tab: string) => continueOcr(String(tab), (p) => send('ocr:progress', { tab, ...p })))
  ipcMain.handle('ocr:cancel', (_e, tab: string) => cancelOcr(String(tab)))
  // 탭을 닫을 때 — Gemini 에 올려 둔 파일도 지운다 (화면을 떠나는 것만으로는 지우지 않는다)
  ipcMain.handle('ocr:clear', (_e, tab: string) => clearOcr(String(tab)))
  ipcMain.handle('ocr:save', (_e, tables: MdTable[], title: string) => saveXlsx(mainWindow, tables, String(title ?? '')))

  /* ---------- 폴더 일괄 분석 (학생별 정리 · 세특 · 채점) ---------- */
  ipcMain.handle('batch:pick', () => pickFolder(mainWindow))
  ipcMain.handle('batch:add', (_e, p: string) => addFolder(p))
  ipcMain.handle('batch:run', (_e, req: BatchRequest) => runBatch(req, (p) => send('batch:progress', p)))
  ipcMain.handle('batch:cancel', (_e, job: string) => cancelBatch(String(job)))
  ipcMain.handle('batch:save', (_e, rows: BatchRow[], options: BatchOptions, title: string, format: string) =>
    saveBatch(mainWindow, rows, options, String(title ?? ''), format === 'csv' ? 'csv' : 'xlsx')
  )

  /* ---------- 문서 → PDF 변환 (이 PC 안에서만) ---------- */
  ipcMain.handle('convert:pickFiles', () => pickConvertFiles(mainWindow))
  ipcMain.handle('convert:pickFolder', () => pickConvertFolder(mainWindow))
  ipcMain.handle('convert:add', (_e, paths: string[]) => addConvertPaths(paths))
  ipcMain.handle('convert:run', (_e, req: ConvRequest) => runConvert(req, (p) => send('convert:progress', p)))
  ipcMain.handle('convert:cancel', (_e, job: string) => cancelConvert(String(job)))
  ipcMain.handle('convert:reveal', (_e, key: string) => revealOutput(String(key)))
  ipcMain.handle('convert:pickSplit', () => pickSplit(mainWindow))
  ipcMain.handle('convert:addSplit', (_e, p: string) => addSplit(p))
  ipcMain.handle('convert:split', (_e, id: string, ranges: string) => runSplit(String(id), String(ranges ?? '')))

  /* ---------- PDF 편집 (이 PC 안에서만 · 원본은 그대로, 늘 새 파일) ---------- */
  ipcMain.handle('pdfedit:pick', () => pickPdfEdit(mainWindow))
  ipcMain.handle('pdfedit:add', (_e, paths: unknown) => openPdfEdit(paths))
  ipcMain.handle('pdfedit:forget', (_e, ids: unknown) => forgetPdfEdit(ids))
  ipcMain.handle('pdfedit:bytes', (_e, id: unknown) => pdfEditBytes(id))
  ipcMain.handle('pdfedit:asset', (_e, kind: unknown, name: unknown) => pdfjsAsset(kind, name))
  ipcMain.handle('pdfedit:pickImage', () => pickPdfEditImage(mainWindow))
  ipcMain.handle('pdfedit:begin', (_e, plan: unknown) => beginPdfEdit(plan))
  ipcMain.handle('pdfedit:put', (_e, job: unknown, key: unknown, data: unknown) => putPdfEdit(job, key, data))
  ipcMain.handle('pdfedit:finish', (_e, job: unknown) => finishPdfEdit(job))
  ipcMain.handle('pdfedit:abort', (_e, job: unknown) => abortPdfEdit(job))
  ipcMain.handle('pdfedit:reveal', (_e, key: unknown) => revealPdfEdit(key))

  /* ---------- 상담 기록 (담임) — 인수인계 파일에는 넣지 않는다 ---------- */
  ipcMain.handle('counsel:load', (_e, year?: number) => counselLoad(year))
  ipcMain.handle('counsel:save', (_e, input: RecordInput, planId?: string) => counselSave(input, planId ? String(planId) : undefined))
  ipcMain.handle('counsel:delete', (_e, id: string) => counselDelete(String(id)))
  ipcMain.handle('counsel:plan', (_e, input: PlanInput) => counselPlan(input))
  ipcMain.handle('counsel:planCancel', (_e, id: string) => counselPlanCancel(String(id)))
  ipcMain.handle('counsel:meta', (_e, patch: { no?: number; contact?: string; memo?: string; teacher?: string }) => counselMetaSave(patch ?? {}))

  /* ---------- 세특 작성실 (명단 · 활동 · 관찰 기록 → 초안 → 최종본) ---------- */
  ipcMain.handle('seteuk:load', () => seteukLoad())
  ipcMain.handle('seteuk:roster', (_e, mode: SeteukMode, list: SeteukStudent[]) => {
    const r = seteukSaveRoster(mode, list)
    relayPushSoon()
    return r
  })
  ipcMain.handle('seteuk:request', (_e, actId: string, sid: string) => seteukRequest(String(actId), String(sid)))
  ipcMain.handle('seteuk:style', (_e, style: SeteukStyle) => seteukSaveStyle(style))
  ipcMain.handle('seteuk:options', (_e, o: SeteukOptions) => seteukSaveOptions(o))
  ipcMain.handle('seteuk:config', (_e, c: SeteukConfig) => seteukSaveConfig(c))
  ipcMain.handle('seteuk:advice', (_e, actId: string, sid: string, model: ModelChoice | null, dry = false) => seteukAdvice(String(actId), String(sid), model, dry === true))
  ipcMain.handle('seteuk:gem', (_e, actId: string) => seteukGemText(String(actId)))
  ipcMain.handle('seteuk:skill', (_e, actId: string) => seteukSkillSave(mainWindow, String(actId)))
  ipcMain.handle('seteuk:points', (_e, items: { id: string; text: string }[], model: ModelChoice | null) => seteukPoints(items, model))
  ipcMain.handle('seteuk:review', (_e, req: SeteukReviewRequest) => seteukReview(req))
  ipcMain.handle('seteuk:map', (_e, req: SeteukMapRequest) => seteukMap(req))
  ipcMain.handle('seteuk:spell', (_e, actId: string, sid: string, model: ModelChoice | null) => seteukSpell(String(actId), String(sid), model))
  ipcMain.handle('seteuk:ground', (_e, actId: string, sid: string, model: ModelChoice | null) => seteukGround(String(actId), String(sid), model))
  ipcMain.handle('seteuk:styleCard', (_e, model: ModelChoice | null, dry: boolean) => seteukStyleCard(model, dry === true))
  ipcMain.handle('seteuk:demoFill', () => seteukDemoFill())
  ipcMain.handle('seteuk:demoClear', () => seteukDemoClear())
  ipcMain.handle('seteuk:acts', (_e, list: SeteukActivity[]) => {
    const r = seteukSaveActs(list)
    relayPushSoon()
    return r
  })
  ipcMain.handle('seteuk:rows', (_e, actId: string, patch: Record<string, Partial<SeteukRow>>) => seteukSaveRows(String(actId), patch))
  ipcMain.handle('seteuk:write', (_e, req: SeteukWriteRequest) => seteukWrite(req, (p) => send('seteuk:progress', p)))
  ipcMain.handle('seteuk:cancel', (_e, job: string) => seteukCancel(String(job)))
  ipcMain.handle('seteuk:xlsxExport', () => seteukXlsxExport(mainWindow))
  ipcMain.handle('seteuk:xlsxPick', () => seteukXlsxPick(mainWindow))
  ipcMain.handle('seteuk:xlsxPreview', (_e, id: string, overwrite: boolean) => seteukXlsxPreview(String(id), overwrite === true))
  ipcMain.handle('seteuk:xlsxApply', (_e, id: string, overwrite: boolean) => seteukXlsxApply(String(id), overwrite === true))
  ipcMain.handle('seteuk:sums', () => seteukSums())
  ipcMain.handle('seteuk:sum', (_e, rec: string, patch: SeteukSumPatch) => seteukSaveSum(String(rec), patch))
  ipcMain.handle('seteuk:compress', (_e, req: SeteukCompressRequest) => seteukCompress(req, (p) => send('seteuk:sumProgress', p)))
  ipcMain.handle('seteuk:compressCancel', (_e, job: string) => seteukCompressCancel(String(job)))
  ipcMain.handle('seteuk:neisPick', (_e, rec: string, opt: NeisOptions) => seteukNeisPick(mainWindow, String(rec), opt))
  ipcMain.handle('seteuk:neisPreview', (_e, id: string, rec: string, opt: NeisOptions) => seteukNeisPreview(String(id), String(rec), opt))
  ipcMain.handle('seteuk:neisSave', (_e, id: string, rec: string, opt: NeisOptions) => seteukNeisSave(mainWindow, String(id), String(rec), opt))

  /* ---------- 알림 ---------- */
  ipcMain.handle('notify:checkNow', () => checkDeadlinesNow())

  /* ---------- 절차 기한 ---------- */
  ipcMain.handle('deadlines:list', () => db.listDeadlines())
  ipcMain.handle('deadlines:add', (_e, d: DeadlineInput) => db.addDeadline(d))
  ipcMain.handle('deadlines:update', (_e, id: number, patch: Partial<DeadlineInput>) =>
    db.updateDeadline(id, patch)
  )
  ipcMain.handle('deadlines:delete', (_e, id: number) => db.deleteDeadline(id))

  /* ---------- 통합 검색 ---------- */
  ipcMain.handle('search:run', (_e, query: string) => db.searchAll(query))

  /* ---------- 대본 · 회의록 본보기 ---------- */
  ipcMain.handle('templates:list', () => db.listTemplates())
  ipcMain.handle('templates:add', (_e, t: TemplateInput) => db.addTemplate(t))
  ipcMain.handle('templates:update', (_e, id: number, t: TemplateInput) => db.updateTemplate(id, t))
  ipcMain.handle('templates:delete', (_e, id: number) => db.deleteTemplate(id))

  /* ---------- 가명처리 ---------- */
  ipcMain.handle('privacy:candidates', (_e, text: string) => findNameCandidates(text))
  ipcMain.handle('privacy:ids', (_e, text: string) => findIdNumbers(text))
  ipcMain.handle('privacy:aliases', (_e, entries: { name: string; role: string }[]) =>
    buildAliases(entries)
  )
  ipcMain.handle('privacy:mask', (_e, text: string, pairs: AliasPair[]) => maskText(text, pairs))
  // 되돌릴 수 없게 싹 가린다. 예시나 학습용 원문처럼 누가 누구인지가
  // 필요 없는 글에 쓴다.
  ipcMain.handle('privacy:scrub', (_e, text: string) => scrubPersonal(text))
  // 보내기 전 확인 (3.9.15~) — 무엇이 어떤 가명으로 나가는지. 더 가릴 말 · 가리지 않을 말은 모든 화면이 함께 쓴다
  ipcMain.handle('privacy:peek', (_e, texts: unknown, chatId?: unknown, more?: unknown) =>
    veilPeek(Array.isArray(texts) ? texts.slice(0, 120).map(String) : [], typeof chatId === 'string' ? chatId : '', Array.isArray(more) ? more.map(String) : []))
  ipcMain.handle('privacy:words', () => veilWords())
  ipcMain.handle('privacy:setWords', (_e, w: { more?: unknown; keep?: unknown }) => {
    const keep = cleanWords(w?.keep)
    saveLocalSettings({ ...loadLocalSettings(), privacy_more: cleanWords(w?.more).filter((x) => !keep.includes(x)), privacy_keep: keep })
    return veilWords()
  })

  /* ---------- 학교 문서 만들기 ---------- */
  ipcMain.handle(
    'docdraft:generate',
    async (_e, args: DocDraftInput & { aliases: AliasPair[]; model?: ModelChoice; reqId?: string }) => {
      if (!args.form?.name) {
        return { ok: false, text: '', sentToAi: '', error: '문서 종류를 고르지 않았습니다.' }
      }
      const picked = db.listTemplates().filter((t) => args.exampleIds.includes(t.id))
      const reqId = typeof args.reqId === 'string' ? args.reqId.slice(0, 80) : ''
      return generateDocDraft(
        loadLocalSettings(),
        db.getSetting('school_name', ''),
        db.getSetting('job_title', ''),
        args.form,
        args.values,
        picked,
        args.aliases,
        args.model,
        schoolInfoForDocs(),
        reqId ? (s: WorkStep) => send('ai:chatStep', { reqId, ...s }) : undefined
      )
    }
  )

  // 예시 문서 하나를 뜯어 "직접 만든 서식" 의 얼개를 뽑아 준다
  ipcMain.handle(
    'docform:extract',
    (_e, args: { name: string; sample: string; model?: ModelChoice }) =>
      extractDocForm(loadLocalSettings(), args.name, args.sample, args.model)
  )

  ipcMain.handle('scenario:save', async (_e, args: { name: string; text: string }) => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '문서로 저장',
      defaultPath: `${args.name}.txt`,
      filters: [{ name: '텍스트 문서', extensions: ['txt'] }]
    })
    if (res.canceled || !res.filePath) return { ok: false, message: '취소했습니다.' }
    try {
      // 한글(HWP)에서 바로 열리도록 BOM 을 붙여 UTF-8 로 저장한다.
      fs.writeFileSync(res.filePath, `﻿${args.text}`, 'utf8')
      return { ok: true, message: `저장했습니다: ${res.filePath}`, path: res.filePath }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })

  /* ---------- 학교 한글 양식 ---------- */

  /** 이번에 이 프로그램이 저장한 파일. [열기] 는 이 목록에 있는 것만 연다. */
  const savedPaths = new Set<string>()

  /** 파일로 저장하는 창을 띄운다. 취소하면 빈 문자열. */
  const saveAs = async (title: string, name: string, ext: string, label: string): Promise<string> => {
    if (!mainWindow) return ''
    const safe = name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '문서'
    const res = await dialog.showSaveDialog(mainWindow, {
      title,
      defaultPath: `${safe}.${ext}`,
      filters: [{ name: label, extensions: [ext] }]
    })
    return res.canceled || !res.filePath ? '' : res.filePath
  }

  const writeOut = (target: string, data: Uint8Array): void => {
    fs.writeFileSync(target, data)
    savedPaths.add(path.resolve(target))
  }

  ipcMain.handle('hwpforms:list', () => db.listHwpForms())

  // 양식 파일을 골라 보관한다. 이름·번호가 보이면 화면에서 알려 줄 수 있게 함께 돌려준다.
  // 문서 만들기에서 어떤 문서를 고른 채로 넣으면 그 문서의 양식으로 묶어 둔다.
  ipcMain.handle('hwpforms:add', async (_e, docKind?: string) => {
    if (!mainWindow) return { added: [], errors: [] }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '학교 한글 양식 고르기',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '한글 문서', extensions: ['hwp', 'hwpx'] }]
    })
    if (res.canceled) return { added: [], errors: [] }
    const added: { id: number; name: string; personal: string[] }[] = []
    const errors: string[] = []
    for (const p of res.filePaths) {
      const name = path.basename(p)
      try {
        const data = new Uint8Array(fs.readFileSync(p))
        const kind = kindOf(data)
        if (!kind) throw new Error('한글 파일이 아닙니다.')
        if (data.length > 20 * 1024 * 1024) throw new Error('20MB 가 넘는 파일은 양식으로 쓸 수 없습니다.')
        const layout = await readLayout(data)
        if (!layout.ok) throw new Error(layout.error || '읽지 못했습니다.')
        const personal = [...findNameCandidates(layout.plain), ...findIdNumbers(layout.plain)].slice(0, 8)
        const id = db.addHwpForm(name.replace(/\.(hwpx?)$/i, ''), name, kind, data)
        if (typeof docKind === 'string' && docKind) db.linkHwpForm(id, docKind)
        added.push({ id, name, personal })
      } catch (e) {
        errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return { added, errors }
  })

  ipcMain.handle('hwpforms:rename', (_e, id: number, name: string) => db.renameHwpForm(id, name))
  ipcMain.handle('hwpforms:link', (_e, id: number, docKind: string) => db.linkHwpForm(id, String(docKind ?? '')))
  ipcMain.handle('hwpforms:delete', (_e, id: number) => db.deleteHwpForm(id))

  /** 넣어 둔 양식(id) 또는 대화에 올린 한글 파일(경로)을 읽는다 */
  const loadForm = (ref: FormRef): { data: Uint8Array; name: string; kind: HwpKind } | null => {
    if ('id' in ref) {
      const data = db.getHwpFormData(ref.id)
      const form = db.listHwpForms().find((f) => f.id === ref.id)
      return data && form ? { data, name: form.name, kind: form.kind } : null
    }
    const full = path.resolve(ref.path)
    if (!pickedPaths.has(full) || !fs.existsSync(full)) return null
    const data = new Uint8Array(fs.readFileSync(full))
    const kind = kindOf(data)
    return kind ? { data, name: ref.name.replace(/\.(hwpx?)$/i, ''), kind } : null
  }

  ipcMain.handle('hwpforms:layout', async (_e, ref: FormRef) => {
    const form = loadForm(ref)
    if (!form) return { ok: false, kind: 'hwp', spots: [], slots: [], blanks: [], plain: '', error: '양식을 찾지 못했습니다.' }
    return readLayout(form.data)
  })

  // 양식의 모양(문단·표·글상자). 새 문서를 만들 때 본뜰 틀이다.
  ipcMain.handle('hwpforms:frame', (_e, ref: FormRef): FrameLayout => {
    const form = loadForm(ref)
    if (!form) return { ok: false, kind: 'hwp', blocks: [], tables: [], boxes: [], notes: [], error: '양식을 찾지 못했습니다.' }
    return readFrame(form.data)
  })

  // 양식을 틀로 AI 가 새 문서의 글을 쓴다. 파일은 보내지 않고 양식의 모습만 보낸다.
  ipcMain.handle(
    'hwpforms:compose',
    (_e, args: { ref: FormRef; content: string; aliases: AliasPair[]; guide?: string; model?: ModelChoice; reqId?: string }): Promise<ComposeResult> | ComposeResult => {
      const form = loadForm(args.ref)
      if (!form) return { ok: false, items: [], note: '', sentToAi: '', error: '양식을 찾지 못했습니다.' }
      // 과정 줄 — 카드가 준 번호로 지금 하는 일을 알린다 (3.8.6~)
      const reqId = typeof args.reqId === 'string' ? args.reqId.slice(0, 80) : ''
      return composeFromForm(loadLocalSettings(), {
        formName: form.name,
        data: form.data,
        content: args.content,
        aliases: args.aliases,
        schoolName: db.getSetting('school_name', ''),
        guide: typeof args.guide === 'string' ? args.guide : '',
        schoolInfo: schoolInfoForDocs(),
        override: args.model,
        ...(reqId ? { onStep: (s: WorkStep) => send('ai:chatStep', { reqId, ...s }) } : {})
      })
    }
  )

  /**
   * .hwp 양식으로 만든 파일을 이 PC 의 한글로 .hwpx 로 다시 저장한다 (3.8.6~).
   * 이 프로그램은 .hwp 바이너리를 .hwpx 로 직접 옮겨 적지 못한다 — 한글(한컴오피스)이 있어야 한다.
   * 한글이 없거나 열린 한글 창이 있으면 까닭을 돌려준다(부르는 쪽이 .hwp 로 저장한다).
   */
  const hwpToHwpx = async (data: Uint8Array): Promise<{ data?: Uint8Array; problem: string }> => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-hwpx-'))
    try {
      const input = path.join(dir, 'in.hwp')
      const output = path.join(dir, 'out.hwpx')
      fs.writeFileSync(input, data)
      const run = await runHancom(dir, { op: 'tohwpx', items: [{ id: 'doc', input, output }] })
      if (run.end !== 'done') return { problem: hancomProblem(run.end) }
      if (!said(run, 'OK', 'doc') || !fs.existsSync(output)) return { problem: '한글이 이 문서를 .hwpx 로 바꾸지 못했습니다.' }
      return { data: new Uint8Array(fs.readFileSync(output)), problem: '' }
    } catch (e) {
      return { problem: e instanceof Error ? e.message : String(e) }
    } finally {
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {
        // 임시 폴더 — 못 지워도 그만
      }
    }
  }

  // 쓴 글을 양식의 모양으로 한글 파일로 만든다.
  // 기본은 .hwpx (3.8.6~). .hwpx 양식은 그대로, .hwp 양식은 만든 뒤 한글로 .hwpx 로 바꾼다. format: 'hwp' 면 .hwp 로.
  ipcMain.handle('hwpforms:build', async (_e, args: { ref: FormRef; items: DocItem[]; name: string; format?: 'hwp' | 'hwpx'; reqId?: string }) => {
    const form = loadForm(args.ref)
    if (!form) return { ok: false, message: '양식을 찾지 못했습니다.', notes: [] }
    const reqId = typeof args.reqId === 'string' ? args.reqId.slice(0, 80) : ''
    const step = (s: WorkStep): void => {
      if (reqId) send('ai:chatStep', { reqId, ...s })
    }
    try {
      step({ id: 'build', label: '양식의 글꼴 · 문단 모양을 입혀 한글 파일을 만드는 중', state: 'run' })
      const built = buildFromFrame(form.data, args.items)
      const notes = [...built.notes]
      let data = built.data
      let kind: HwpKind = form.kind
      step({ id: 'build', label: '양식의 글꼴 · 문단 모양을 입혀 한글 파일을 만듦', state: 'done' })
      if (form.kind === 'hwp' && args.format !== 'hwp') {
        step({ id: 'convert', label: '이 PC 의 한글로 .hwpx 로 바꾸는 중', state: 'run' })
        const conv = await hwpToHwpx(data)
        if (conv.data) {
          data = conv.data
          kind = 'hwpx'
          step({ id: 'convert', label: '한글로 .hwpx 로 바꿈', state: 'done' })
        } else {
          notes.push(`.hwpx 로 바꾸지 못해 양식과 같은 .hwp 로 저장합니다 — ${conv.problem}`)
          step({ id: 'convert', label: '.hwpx 로 바꾸지 못해 .hwp 로 저장', state: 'warn', detail: conv.problem })
        }
      }
      step({ id: 'save', label: '저장할 곳을 고르는 중', state: 'run' })
      const target = await saveAs('한글 문서로 저장', args.name || form.name, kind, kind === 'hwp' ? '한글 문서' : '한글 표준 문서')
      if (!target) {
        step({ id: 'save', label: '저장을 취소함', state: 'skip' })
        return { ok: false, message: '저장을 취소했습니다.', notes }
      }
      writeOut(target, data)
      step({ id: 'save', label: '저장함', state: 'done', detail: path.basename(target) })
      return { ok: true, path: target, message: `저장했습니다: ${target}`, notes }
    } catch (e) {
      step({ id: 'build', label: '한글 파일을 만들지 못함', state: 'warn' })
      return { ok: false, message: e instanceof Error ? e.message : String(e), notes: [] }
    }
  })

  const finishFill = async (
    ref: FormRef,
    name: string,
    run: (data: Uint8Array) => Promise<{ data: Uint8Array; applied: number; missed: FormEdit[] }>
  ): Promise<FormFillResult> => {
    const form = loadForm(ref)
    if (!form) return { ok: false, applied: 0, missed: [], message: '양식을 찾지 못했습니다.' }
    const data = form.data
    try {
      const out = await run(data)
      const labels = new Map((await readLayout(data)).spots.map((sp) => [sp.id, sp.label || sp.text.slice(0, 20)]))
      const missed = out.missed.map((m) => ({ ...m, label: labels.get(m.id) ?? m.id }))
      if (!out.applied) {
        return { ok: false, applied: 0, missed, message: '바뀐 곳이 없어 저장하지 않았습니다.' }
      }
      const target = await saveAs('한글 문서로 저장', name || form.name, form.kind, form.kind === 'hwp' ? '한글 문서' : '한글 표준 문서')
      if (!target) return { ok: false, applied: out.applied, missed, message: '저장을 취소했습니다.' }
      writeOut(target, out.data)
      return { ok: true, applied: out.applied, missed, path: target, message: `저장했습니다: ${target}` }
    } catch (e) {
      return { ok: false, applied: 0, missed: [], message: e instanceof Error ? e.message : String(e) }
    }
  }

  ipcMain.handle(
    'hwpforms:fillSlots',
    (_e, args: { ref: FormRef; values: Record<string, string>; blanks: Record<string, string>; name: string }) =>
      finishFill(args.ref, args.name, (data) => fillSlots(data, args.values, args.blanks))
  )

  // 출결 기록 → 결석계: 고른 양식에 건마다 값을 넣어 폴더에 파일 하나씩 저장한다 (3.7.8~). 인터넷 · AI 를 쓰지 않는다
  ipcMain.handle(
    'attdocs:make',
    async (_e, args: { ref: FormRef; items: { fileName: string; values: Record<string, string>; blanks: Record<string, string> }[] }) => {
      const none = { ok: false, written: 0, failed: [] as { name: string; message: string }[], folder: '', first: '' }
      const form = loadForm(args.ref)
      if (!form) return { ...none, message: '양식을 찾지 못했습니다.' }
      if (!mainWindow) return { ...none, message: '창을 찾지 못했습니다.' }
      const pick = await dialog.showOpenDialog(mainWindow, { title: '결석계를 저장할 폴더 고르기', properties: ['openDirectory', 'createDirectory'] })
      if (pick.canceled || !pick.filePaths[0]) return { ...none, message: '저장을 취소했습니다.' }
      const dir = pick.filePaths[0]
      const used = new Set<string>()
      let written = 0
      let first = ''
      const failed: { name: string; message: string }[] = []
      for (const it of (args.items ?? []).slice(0, 300)) {
        const label = String(it.fileName ?? '')
        try {
          const out = await fillSlots(form.data, it.values ?? {}, it.blanks ?? {})
          if (!out.applied) {
            failed.push({ name: label, message: '채울 칸이 없어 만들지 않았습니다. 양식의 칸 연결을 확인하세요.' })
            continue
          }
          const base = label.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || '결석계'
          let n = 1
          let file = `${base}.${form.kind}`
          while (used.has(file) || fs.existsSync(path.join(dir, file))) file = `${base}(${++n}).${form.kind}`
          used.add(file)
          const target = path.join(dir, file)
          writeOut(target, out.data)
          written++
          if (!first) first = target
        } catch (e) {
          failed.push({ name: label, message: e instanceof Error ? e.message : String(e) })
        }
      }
      return { ok: written > 0, written, failed, folder: dir, first, message: written ? `${written}건을 저장했습니다: ${dir}` : '만든 파일이 없습니다.' }
    }
  )

  // 양식 없이 글만으로 한글 문서를 만든다
  ipcMain.handle('hwp:newDoc', async (_e, args: { name: string; text: string }) => {
    try {
      const data = await textToHwpx(args.text)
      const target = await saveAs('한글 문서로 저장', args.name, 'hwpx', '한글 표준 문서')
      if (!target) return { ok: false, message: '저장을 취소했습니다.' }
      writeOut(target, data)
      return { ok: true, message: `저장했습니다: ${target}`, path: target }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })

  // 도우미 답(마크다운)을 제목 · 목록 · 표가 살아 있는 한글 문서로 — 저장 창은 언제나 뜬다
  ipcMain.handle('hwp:answerDoc', async (_e, args: { name?: string; markdown: string }) => {
    try {
      const title = String(args?.name ?? '')
      const data = await answerToHwpx(String(args?.markdown ?? ''), title)
      const target = await saveAs('한글 문서로 저장', exportFileName(title, '업무도우미_문서'), 'hwpx', '한글 표준 문서')
      if (!target) return { ok: false, message: '저장을 취소했습니다.' }
      writeOut(target, data)
      return { ok: true, message: `저장했습니다: ${target}`, path: target }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })

  // 받은 공문(보관 문서)으로 기안문 초안을 만든다 — 이름 · 연락처는 가려서 보낸다
  ipcMain.handle('gianmun:draft', async (_e, args: GianmunDraftRequest) => {
    const doc = db.getDoc(Number(args?.docId))
    if (!doc) return { ok: false, text: '', error: '보관된 공문을 찾을 수 없습니다.' }
    const found = extractRef(doc.content)
    const ref = { ...found, ...Object.fromEntries(Object.entries(args.ref ?? {}).filter(([, v]) => typeof v === 'string')) }
    // 첨부까지 근거로 — 화면에서 고른 것만 (with 를 안 주면 본문만)
    const b = Array.isArray(args.with) && args.with.length ? bundleOf(doc.id) : null
    const content = b ? joinParts(bundleTexts(b, args.with!.map(String)), GIANMUN_BUDGET) : doc.content
    const r = await draftGianmun(
      loadLocalSettings(),
      (args.model as ModelChoice | null | undefined) ?? undefined,
      content,
      String(args.kind ?? ''),
      ref,
      String(args.extra ?? ''),
      String(args.prev ?? '')
    )
    return { ok: r.ok, text: r.text, sentToAi: r.sentToAi, error: r.error }
  })

  // 기안문 글 → 한글(.hwpx). 번호(1. 가.)는 목록이 아닌 글자로 둔다
  ipcMain.handle('gianmun:save', async (_e, args: { name?: string; text: string }) => {
    try {
      const text = formatGianmun(String(args?.text ?? ''))
      if (!text.trim()) return { ok: false, message: '저장할 글이 없습니다.' }
      const data = buildGianmun(text)
      const target = await saveAs('기안문을 한글 문서로 저장', exportFileName(String(args?.name ?? ''), '기안문'), 'hwpx', '한글 표준 문서')
      if (!target) return { ok: false, message: '저장을 취소했습니다.' }
      writeOut(target, data)
      return { ok: true, message: `저장했습니다: ${target}`, path: target }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })

  /** 한글로 짠 모양 그대로 보기 */
  ipcMain.handle('gianmun:preview', (_e, text: string) => previewGianmun(formatGianmun(String(text ?? ''))))

  // 방금 저장한 파일을 한글·PowerPoint 로 연다
  ipcMain.handle('files:openSaved', async (_e, target: string) => {
    const full = path.resolve(target)
    if (!savedPaths.has(full)) return '이 프로그램이 저장한 파일만 열 수 있습니다.'
    return shell.openPath(full)
  })
  ipcMain.handle('files:revealSaved', (_e, target: string) => {
    const full = path.resolve(target)
    if (savedPaths.has(full)) shell.showItemInFolder(full)
  })

  /* ---------- 발표자료(PPT) ---------- */

  /** 디자인 참고로 고른 파일. 저장할 때 이 목록에 있는 파일만 다시 읽는다. */
  const designPaths = new Set<string>()

  ipcMain.handle('slides:pickDesign', async () => {
    if (!mainWindow) return { ok: false }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '디자인을 참고할 파일 고르기',
      properties: ['openFile'],
      filters: [
        { name: 'PowerPoint · DESIGN.md', extensions: ['pptx', 'md'] },
        { name: 'PowerPoint', extensions: ['pptx'] },
        { name: 'DESIGN.md', extensions: ['md'] }
      ]
    })
    if (res.canceled || !res.filePaths.length) return { ok: false }
    const p = res.filePaths[0]
    const label = path.basename(p)
    try {
      const buf = fs.readFileSync(p)
      if (buf.length > 60 * 1024 * 1024) throw new Error('60MB 가 넘는 파일은 참고할 수 없습니다.')
      const source: DesignSource = /\.md$/i.test(p)
        ? readDesignMd(buf.toString('utf8'), label)
        : readPptxDesign(new Uint8Array(buf), label)
      source.path = p
      designPaths.add(path.resolve(p))
      return { ok: true, source }
    } catch (e) {
      return { ok: false, error: `${label}: ${e instanceof Error ? e.message : String(e)}` }
    }
  })

  ipcMain.handle('slides:draft', (_e, args: { input: SlideDraftInput; model?: ModelChoice; hide?: boolean }) =>
    draftSlides(loadLocalSettings(), args.input, db.getSetting('school_name', ''), args.model, args.hide !== false)
  )

  ipcMain.handle('slides:save', async (_e, args: { deck: Deck; design: DesignSource }) => {
    try {
      let data: Uint8Array
      let notes: string[] = []
      if (args.design.kind === 'pptx') {
        const p = path.resolve(args.design.path ?? '')
        if (!designPaths.has(p)) throw new Error('참고 파일을 다시 골라 주세요.')
        if (!fs.existsSync(p)) throw new Error(`참고 파일이 옮겨졌거나 지워졌습니다: ${p}`)
        const built = await buildFromTemplate(args.deck, new Uint8Array(fs.readFileSync(p)))
        data = built.data
        notes = built.notes
      } else {
        data = await buildWithTheme(args.deck, args.design.theme)
      }
      const target = await saveAs('발표자료로 저장', args.deck.title || '발표자료', 'pptx', 'PowerPoint 프레젠테이션')
      if (!target) return { ok: false, message: '저장을 취소했습니다.', notes }
      writeOut(target, data)
      return { ok: true, message: `저장했습니다: ${target}`, path: target, notes }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e), notes: [] }
    }
  })

  /* ---------- AI 문서 작업실 ---------- */
  let studioRun: AbortController | null = null
  const studioStart = (): AbortSignal => {
    studioRun?.abort()
    studioRun = new AbortController()
    return studioRun.signal
  }

  ipcMain.handle('studio:list', () => studioList())
  ipcMain.handle('studio:add', async (_e, asForm: boolean) => {
    if (!mainWindow) return { added: [], errors: [] }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: asForm ? '문서 끝에 붙일 서식 고르기' : '근거 자료 고르기',
      properties: ['openFile', 'multiSelections'],
      filters: asForm
        ? [{ name: '한글 문서', extensions: ['hwp', 'hwpx'] }]
        : [{ name: '자료 · 그림', extensions: ['hwp', 'hwpx', 'pdf', 'docx', 'xlsx', 'xls', 'txt', 'md', 'csv', 'png', 'jpg', 'jpeg', 'gif', 'bmp'] }]
    })
    if (res.canceled) return { added: [], errors: [] }
    return studioAdd(res.filePaths, Boolean(asForm))
  })
  // 업무의 [문서 만들기] — 그 업무에 붙은 보관 공문을 근거 자료로 (0 이면 앞서 넣은 것을 뺀다)
  ipcMain.handle('studio:addDoc', (_e, docId: number, names?: string[]) => {
    const b = Number(docId) ? bundleOf(Number(docId)) : null
    // 본문과 함께 고른 첨부도 근거로 (3.9.11~). 이름은 작업실이 보낼 때 가명으로 가린다
    const texts = b ? bundleTexts(b, Array.isArray(names) ? names.map(String) : undefined) : []
    if (b)
      studioAddDocs(
        texts.map((t) => {
          const p = b.parts.find((x) => x.name === t.name)!
          return { id: p.docId || `f${p.fileId}`, name: p.name, text: t.text, file: !t.text.trim() && p.ext === 'pdf' && p.fileId ? originalPath(p.fileId) : '' }
        })
      )
    else studioDropDocs()
    return studioList()
  })
  ipcMain.handle('studio:remove', (_e, id: string) => studioRemove(String(id)))
  ipcMain.handle('studio:scanBytes', (_e, id: string) => studioScanBytes(String(id)))
  ipcMain.handle('studio:draft', (_e, args: { req: StudioRequest; model?: ModelChoice }) =>
    studioDraft(loadLocalSettings(), args.model, args.req, db.getSetting('school_name', ''), (s) => send('studio:progress', s), studioStart())
  )
  ipcMain.handle('studio:build', (_e, spec: string) => studioBuild(String(spec), studioStart()))
  ipcMain.handle('studio:visual', (_e, args: { spec: string; pages: StudioPicture[]; names?: string[]; model?: ModelChoice }) =>
    studioVisual(loadLocalSettings(), args.model, args.spec, args.pages, (args.names ?? []).map(String), studioStart())
  )
  // 학교 문서 만들기 ② 양식 등록 — 등록한 양식을 틀로 설계도를 짜고(양식 엔진) 한글로 짠다 (3.8.6~)
  ipcMain.handle('studio:formDraft', (_e, args: { req: StudioFormRequest; model?: ModelChoice }) => {
    const req = args?.req
    const form = req && Number.isFinite(Number(req.formId)) ? loadForm({ id: Number(req.formId) }) : null
    if (!form) return { ok: false, error: '양식을 찾지 못했습니다. 양식 보관함에서 지워졌을 수 있습니다.', plan: '', findings: '', questions: '', notes: [], sentToAi: '' }
    return studioFormDraft(
      loadLocalSettings(),
      args.model,
      {
        formName: form.name,
        data: form.data,
        title: String(req.title ?? ''),
        content: String(req.content ?? ''),
        hint: typeof req.hint === 'string' ? req.hint : '',
        names: Array.isArray(req.names) ? req.names.map(String) : [],
        schoolName: db.getSetting('school_name', ''),
        schoolInfo: schoolInfoForDocs()
      },
      (s) => send('studio:progress', s)
    )
  })
  ipcMain.handle('studio:formBuild', (_e, args: { formId: number; plan: string; title: string }) => {
    const form = loadForm({ id: Number(args?.formId) })
    if (!form) return { ok: false, error: '양식을 찾지 못했습니다.', pages: 0, notes: [], formats: [] }
    return studioFormBuild(form, String(args.plan ?? ''), String(args.title ?? ''), studioStart())
  })
  ipcMain.handle('studio:cancel', () => studioRun?.abort())
  ipcMain.handle('studio:save', async (_e, format: 'hwp' | 'hwpx') => {
    const fmt = format === 'hwp' ? 'hwp' : 'hwpx'
    const built = studioLast(fmt)
    if (!built) return { ok: false, message: '먼저 [한글로 짜기]를 해 주세요.' }
    const target = await saveAs('문서 저장', built.title.replace(/\*\*|!!/g, ''), fmt, fmt === 'hwp' ? '한글 문서' : '한글 문서(HWPX)')
    if (!target) return { ok: false, message: '저장을 취소했습니다.' }
    writeOut(target, new Uint8Array(fs.readFileSync(built.file)))
    return { ok: true, message: `저장했습니다: ${target}`, path: target }
  })

  /* ---------- 학년도 · 새 학년도 정리 ---------- */
  ipcMain.handle('years:summary', () => db.yearSummary())
  ipcMain.handle('years:setDocs', (_e, ids: number[], year: number) => db.setDocYear(ids, year))
  ipcMain.handle('years:setTasks', (_e, ids: number[], year: number) => db.setTaskYear(ids, year))
  ipcMain.handle('years:auto', () => db.autoAssignYears())
  ipcMain.handle('years:cleanup', (_e, plan: CleanupPlan) => {
    const r = db.cleanupYear(plan)
    dropOriginals(db.dropOrphanFiles())
    return r
  })

  /* ---------- 인수인계 브리핑 ---------- */
  ipcMain.handle('briefing:build', (_e, args: { year: number; from: string; to: string }) =>
    buildBriefing(args)
  )

  /**
   * 인수인계 꾸러미 — 폴더 하나에 .db 파일과 인수인계서를 함께 담는다.
   * 받는 사람이 "무엇부터 봐야 하나" 를 알 수 있게 하려는 것이다.
   */
  ipcMain.handle(
    'briefing:package',
    async (_e, args: { year: number; text: string; includePersonal: boolean }) => {
      if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
      const res = await dialog.showOpenDialog(mainWindow, {
        title: '인수인계 꾸러미를 만들 폴더를 고르세요',
        properties: ['openDirectory', 'createDirectory']
      })
      if (res.canceled || !res.filePaths.length) return { ok: false, message: '취소했습니다.' }

      const job = db.getSetting('job_title', '업무')
      const stamp = new Date().toISOString().slice(0, 10)
      const label = args.year ? `${args.year}학년도_` : ''
      const dir = path.join(res.filePaths[0], `인수인계_${label}${job}_${stamp}`)

      try {
        fs.mkdirSync(dir, { recursive: true })
        await db.exportTo(path.join(dir, `인수인계_${job}_${stamp}.db`), args.includePersonal)
        // 한글(HWP)에서 바로 열리도록 BOM 을 붙여 UTF-8 로 저장한다.
        fs.writeFileSync(path.join(dir, `인수인계서_${job}_${stamp}.txt`), `﻿${args.text}`, 'utf8')
        fs.writeFileSync(
          path.join(dir, '먼저 읽어 주세요.txt'),
          `﻿${readmeText(job)}`,
          'utf8'
        )
        return { ok: true, message: `꾸러미를 만들었습니다: ${dir}`, path: dir }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : String(e) }
      }
    }
  )

  /* ---------- 공지 ---------- */
  ipcMain.handle('notices:list', () => db.listNotices())
  ipcMain.handle('notices:add', (_e, n: NoticeInput) => db.addNotice(n))
  ipcMain.handle('notices:update', (_e, id: number, n: NoticeInput) => db.updateNotice(id, n))
  ipcMain.handle('notices:delete', (_e, id: number) => db.deleteNotice(id))

  /* ---------- DB에 저장되는 설정 ---------- */
  ipcMain.handle('setting:get', (_e, key: string, fallback: string) => db.getSetting(key, fallback))
  ipcMain.handle('setting:set', (_e, key: string, value: string) => db.setSetting(key, value))
  ipcMain.handle('setting:byPrefix', (_e, prefix: string) => db.settingsByPrefix(prefix))

  /* ---------- 이 PC에만 저장되는 설정 ---------- */
  // 서비스 계정 비밀 키 · Express 키는 화면으로 내려가지 않는다(있다 · 없다 표시만)
  ipcMain.handle('local:load', () => localForRenderer(loadLocalSettings()))
  ipcMain.handle('vertex:pickSa', () => pickServiceAccount(mainWindow))
  ipcMain.handle('vertex:clearSa', () => clearServiceAccount())
  ipcMain.handle('local:save', (_e, incoming: LocalSettings) => {
    // 서비스 계정 비밀 키는 화면에서 받지 않는다 — 고르기 · 빼기 전용 통로로만 바뀐다(저장돼 있던 값이 그대로 남는다)
    const s: LocalSettings = { ...incoming, vertex_sa: undefined, privacy_more: undefined, privacy_keep: undefined }
    const before = loadLocalSettings()
    // 알림·트레이·자동실행에 얽힌 값이 실제로 바뀌었을 때만 OS 쪽을 다시 건드린다.
    // 이 셋은 각각 레지스트리 쓰기·트레이 재생성·기한 재조회를 부르기 때문에,
    // 모델을 고를 때마다 함께 돌면 드롭다운 하나 바꾸는 데도 눈에 띄게 느려진다.
    const osChanged =
      before.open_at_login !== s.open_at_login ||
      before.keep_in_tray !== s.keep_in_tray ||
      before.start_hidden !== s.start_hidden ||
      before.notify_deadlines !== s.notify_deadlines ||
      before.notify_days !== s.notify_days

    saveLocalSettings(s)

    // 저장만 하고 반영하지 않으면 켰는데 동작하지 않는다.
    if (osChanged) {
      applyLocalSettings()
      syncTray()
    }
  })
  ipcMain.handle('local:encrypted', () => encryptionAvailable())

  /* ---------- 파일 ---------- */
  ipcMain.handle('files:pick', async () => {
    if (!mainWindow) return []
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '공문 · 기안문 고르기',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '업무 문서', extensions: SUPPORTED_EXTENSIONS },
        { name: '모든 파일', extensions: ['*'] }
      ]
    })
    if (res.canceled) return []
    for (const p of res.filePaths) pickedPaths.add(path.resolve(p))
    return res.filePaths.map((p) => ({ path: p, name: path.basename(p) }))
  })

  ipcMain.handle('files:extract', async (_e, filePath: string) => extractFile(filePath))

  /* ---------- AI ---------- */
  ipcMain.handle(
    'ai:analyze',
    async (
      _e,
      args: {
        filename: string
        text: string
        kind: DocKind
        jobTitle: string
        model?: ModelChoice
        hide?: boolean
      }
    ) =>
      analyzeDocument(
        loadLocalSettings(),
        args.jobTitle,
        args.filename,
        args.text,
        args.kind,
        // 여러 기관에 함께 온 공문에서 우리 학교 몫만 가려내는 데 쓴다
        db.getSetting('school_name', ''),
        // 길라잡이에서 뽑은 업무가 내 분장에 드는지 AI가 가려 준다
        db.getSetting('duty_roster', ''),
        (msg: string) => send('ai:progress', msg),
        args.model,
        args.hide !== false
      )
  )
  ipcMain.handle(
    'ai:answer',
    async (
      _e,
      args: {
        jobTitle: string
        query: string
        sources: { label: string; text: string }[]
        model?: ModelChoice
      }
    ) =>
      answerFromSources(loadLocalSettings(), args.jobTitle, args.query, args.sources, args.model)
  )
  ipcMain.handle('ai:test', (_e, p?: string) => {
    const s = loadLocalSettings()
    // 구독 연결 안내는 기본 서비스가 아니어도 그 서비스를 확인한다
    return testConnection(p && isSubProvider(p) ? { ...s, provider: p } : s)
  })
  /* 구독 로그인 — 공식 프로그램(codex · claude · agy) 상태 보기 · 로그인 창 열기 */
  ipcMain.handle('sub:status', (_e, p: string) => (isSubProvider(p) ? subStatus(p) : null))
  ipcMain.handle('sub:models', (_e, p: string) => (isSubProvider(p) ? subModels(p) : []))
  ipcMain.handle('sub:login', (_e, p: string) => (isSubProvider(p) ? subLogin(p) : { ok: false, error: '알 수 없는 서비스입니다.' }))
  // ChatGPT · Claude 구독으로 PDF 를 보낼 때 — 오르빗 창의 pdf.js 가 쪽 그림을 그린다
  setPdfRaster(pdfRasterVia(() => mainWindow))
  /* 구독 프로그램 사본 (3.9.16~) — 크기 보기 · 사용자가 누를 때만 비우기 */
  ipcMain.handle('copies:info', () => copiesInfo())
  ipcMain.handle('copies:check', () => checkCopies())
  ipcMain.handle('copies:clean', () => cleanCopies())
  ipcMain.handle('ai:listModels', (_e, provider: import('../../shared/types').Provider) => listModels(loadLocalSettings(), provider === 'openai' || provider === 'claude' || provider === 'exaone' ? provider : 'gemini'))
  /* ---------- 업무 도우미 · 일반 대화 ---------- */
  /** 받는 중인 답 — 멈추기에 쓴다 */
  const chatRuns = new Map<string, AbortController>()
  ipcMain.handle('ai:chatStream', async (_e, req: ChatStreamRequest): Promise<ChatStreamReply> => {
    const reqId = typeof req?.reqId === 'string' ? req.reqId.slice(0, 80) : ''
    if (!reqId || !Array.isArray(req.history)) return { ok: false, answer: '', sources: [], error: '보낼 질문이 없습니다.' }
    const ctrl = new AbortController()
    chatRuns.set(reqId, ctrl)
    const timer = setTimeout(() => ctrl.abort(), CHAT_TIMEOUT)
    try {
      const today = ymd(new Date())
      // 대화에 올린 파일 가운데 사람이 고르거나 끌어 놓은 것만 다시 읽는다
      const history = req.history.map((t) => ({
        ...t,
        attachments: (t.attachments ?? []).map((a) => (a.path && !pickedPaths.has(path.resolve(a.path)) ? { ...a, path: '' } : a))
      }))
      const lastUser = [...history].reverse().find((t) => t.role === 'user')
      const q = typeof req.query === 'string' && req.query ? req.query : (lastUser?.content ?? '')
      // 과정 줄 — 지금 하는 일을 화면에 알린다 (3.8.6~)
      const step = (s: WorkStep): void => send('ai:chatStep', { reqId, ...s })
      let sources: { label: string; text: string; room?: number; open?: boolean; guide?: boolean }[] = []
      let origins: db.ChatFound[] = []
      let helps: ReturnType<typeof helpForChat> = []
      let forms: string[] = []
      if (req.mode !== 'free') {
        // 가장 최근 질문을 근거로 관련 자료를 골라 함께 넘긴다
        step({ id: 'search', label: '보관한 공문 · 업무 · 일지에서 찾는 중', state: 'run' })
        // 되묻는 말("그거 기한은?")이면 앞 질문에서 찾던 자료를 이어 싣는다 (3.9.11~)
        const { prior } = askedOf(history, q)
        const got = q ? db.retrieveForChat(q, prior) : { found: [], carried: 0 }
        const found = withAttachments(got.found, 2, (text, room) => pickPassages(text, q, prior, room).body)
        origins = found.filter((f) => f.docId)
        step({ id: 'search', label: '보관한 공문 · 업무 · 일지에서 찾음', state: found.length ? 'done' : 'skip', detail: found.length ? `${found.length}건${got.carried ? ' · 앞 질문의 자료를 이어 봄' : ''}` : '맞는 자료 없음' })
        // 할 일 · 기한을 물으면 다가오는 업무 단계도 (3.9.8~). 학생 이름이 섞이는 절차 기한은 싣지 않는다
        const due = q && asksDue(q) ? dueForChat(today) : null
        if (due) step({ id: 'due', label: '업무 단계 · 마감 확인함', state: 'done', detail: due.detail })
        // 교육청 학교업무 도움자료 가운데 질문에 맞는 자료 폴더. 파일 이름만 있어서 짧게 싣는다.
        step({ id: 'help', label: '학교업무 도움자료 찾는 중', state: 'run' })
        helps = q ? helpForChat(q) : []
        step({ id: 'help', label: '학교업무 도움자료 찾음', state: helps.length ? 'done' : 'skip', detail: helps.length ? `${helps.length}개` : '맞는 자료 없음' })
        // 이 학교의 급식 · 학사일정 · 내 시간표 — 질문에 맞을 때만
        const school = q ? await schoolContext(q, today).catch(() => []) : []
        if (school.length) step({ id: 'school', label: '학교 급식 · 학사일정 · 시간표 확인함', state: 'done', detail: school.map((s) => s.label).join(' · ').slice(0, 80) })
        sources = [...school.map((s) => ({ ...s, open: true })), ...(due ? [due.source] : []), ...found, ...helps.map((h) => ({ label: h.label, text: h.text, room: 2500, open: true, guide: true }))]
        // 도우미가 "이 양식에 맞춰" 부탁을 받을 수 있게 쓸 수 있는 양식 이름을 알려 준다
        forms = [...db.listHwpForms().map((f) => f.name), ...(req.formFiles ?? []).map((n) => `${n} (이 대화에 올린 파일)`)]
      }
      let lastSent = 0
      const res = await chatStream(
        loadLocalSettings(),
        { ...req, history },
        { sources, today, forms, mine: req.mode === 'free' ? '' : myHelpLine(), memory: getMemory() },
        (text) => {
          const now = Date.now()
          if (now - lastSent < 80) return
          lastSent = now
          send('ai:chatDelta', { reqId, text })
        },
        ctrl.signal,
        step
      )
      // 실제로 실린 도움자료만 버튼으로 내준다
      const links = helps.filter((h) => res.sources.includes(h.label)).map((h) => ({ title: h.title, url: h.url }))
      // 근거로 실은 공문 — 답에서 원본과 첨부를 바로 연다 (3.9.11~)
      const docs = origins.filter((o) => res.sources.includes(o.label)).map((o) => ({ id: o.docId!, label: o.label }))
      return { ...res, ...(links.length ? { links } : {}), ...(docs.length ? { docs } : {}) }
    } finally {
      clearTimeout(timer)
      chatRuns.delete(reqId)
    }
  })
  ipcMain.handle('ai:chatStop', (_e, reqId: string) => {
    chatRuns.get(String(reqId))?.abort()
  })

  /** 대화에 올릴 파일 고르기 — 문서와 사진 */
  ipcMain.handle('chat:pick', async () => {
    if (!mainWindow) return []
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '대화에 올릴 파일 고르기',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '문서 · 사진', extensions: [...SUPPORTED_EXTENSIONS, ...Object.keys(CHAT_IMAGE_TYPES)] },
        { name: '모든 파일', extensions: ['*'] }
      ]
    })
    return res.canceled ? [] : res.filePaths
  })

  /**
   * 고르거나 끌어 놓은 파일을 대화에 올릴 모양으로. 글자를 뽑을 수 있으면 글로, 사진 · 글자 없는 PDF(스캔본)는 파일 그대로.
   * 사람이 고르거나 끌어 놓은 경로라 한글 양식 · 다시 보내기에 쓸 수 있게 기억한다.
   */
  ipcMain.handle('chat:attach', async (_e, paths: string[]) => {
    const attachments: ChatAttachment[] = []
    const errors: string[] = []
    for (const raw of (Array.isArray(paths) ? paths : []).slice(0, 20)) {
      if (typeof raw !== 'string' || !raw) continue
      const full = path.resolve(raw)
      const name = path.basename(full)
      let stat: fs.Stats
      try {
        stat = fs.statSync(full)
      } catch {
        errors.push(`${name}: 파일을 찾을 수 없습니다.`)
        continue
      }
      if (!stat.isFile()) {
        errors.push(`${name}: 폴더는 올릴 수 없습니다. 파일을 골라 주세요.`)
        continue
      }
      const ext = path.extname(full).slice(1).toLowerCase()
      const image = CHAT_IMAGE_TYPES[ext]
      if (image) {
        if (stat.size > CHAT_MAX_FILE) errors.push(`${name}: 사진이 너무 큽니다(15MB 까지).`)
        else {
          pickedPaths.add(full)
          attachments.push({ kind: 'image', name, path: full, mime: image, size: stat.size })
        }
        continue
      }
      if (!SUPPORTED_EXTENSIONS.includes(ext)) {
        errors.push(`${name}: 올릴 수 없는 형식입니다 (.${ext}). PDF · 한글 · 엑셀 · 워드 · 텍스트 · 사진을 올릴 수 있습니다.`)
        continue
      }
      const doc = await extractFile(full)
      if (!doc.error && doc.text.trim()) {
        pickedPaths.add(full)
        attachments.push({ kind: 'text', name, text: doc.text, path: full })
      } else if (ext === 'pdf' && stat.size <= CHAT_MAX_FILE) {
        // 글자가 없는 스캔본 — AI 가 그림으로 읽도록 파일 그대로
        pickedPaths.add(full)
        attachments.push({ kind: 'pdf', name, path: full, mime: 'application/pdf', size: stat.size })
      } else errors.push(`${name}: ${doc.error || '글자를 읽지 못했습니다.'}`)
    }
    return { attachments, errors }
  })

  /** 붙여 넣은 화면 캡처 — 파일이 없으니 대화 폴더에 적어 두고 올린다 (3.9.11~) */
  ipcMain.handle('chat:paste', (_e, mime: string, data: Uint8Array) => {
    const r = savePasted(String(mime), data)
    if (r.attachment?.path) pickedPaths.add(path.resolve(r.attachment.path))
    return r
  })

  ipcMain.handle('chats:list', () => listChats())
  ipcMain.handle('chats:search', (_e, q: string) => searchChats(String(q ?? '')))
  ipcMain.handle('chats:backups', () => listChatBackups())
  ipcMain.handle('chats:restore', (_e, name: string) => {
    try {
      return restoreChats(String(name ?? ''))
    } catch (e) {
      logError('대화 되살리기', e)
      return { ok: false, message: '대화 백업을 열지 못했습니다. 다른 날짜를 골라 주세요.' }
    }
  })
  ipcMain.handle('chats:get', (_e, id: string) => {
    const r = getChat(String(id))
    // 다시 연 대화의 파일도 이어서 보낼 수 있게 (그 대화에서 사람이 올린 것)
    for (const m of r?.messages ?? []) for (const a of (m.attachments as ChatAttachment[] | undefined) ?? []) if (a.path) pickedPaths.add(path.resolve(a.path))
    return r
  })
  ipcMain.handle('chats:save', (_e, rec: unknown) => saveChat(rec))
  ipcMain.handle('chats:rename', (_e, id: string, title: string) => renameChat(String(id), String(title ?? '')))
  ipcMain.handle('chats:folder', (_e, id: string, folder: string) => folderChat(String(id), String(folder ?? '')))
  ipcMain.handle('chats:memory', () => getMemory())
  ipcMain.handle('chats:saveMemory', (_e, text: string) => saveMemory(String(text ?? '')))
  ipcMain.handle('chats:delete', (_e, id: string) => {
    dropChatVeil(String(id))
    return deleteChat(String(id))
  })
  ipcMain.handle('chats:presets', () => listPresets())
  ipcMain.handle('chats:savePresets', (_e, list: unknown) => savePresets(list))

  /* ---------- 나이스 교육정보 개방 포털 ---------- */
  const dayOk = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  ipcMain.handle('neis:schools', (_e, name: string) => searchSchools(String(name ?? '')))
  ipcMain.handle('neis:link', () => neisLink())
  ipcMain.handle('neis:meals', (_e, day: string) => mealsOn(dayOk(day) || ymd(new Date())))
  ipcMain.handle('neis:nextMeals', (_e, day: string, dir: number) => nextMealDay(dayOk(day), dir === -1 ? -1 : 1))
  ipcMain.handle('neis:schedule', (_e, from: string, to: string) => scheduleCached(dayOk(from), dayOk(to)))
  ipcMain.handle('neis:classTimetable', (_e, grade: number, cls: number, from: string, to: string) =>
    classTimetable(Number(grade) || 0, Number(cls) || 0, dayOk(from), dayOk(to))
  )

  /* ---------- 시간표 ---------- */
  ipcMain.handle('tt:get', () => loadTimetable())
  ipcMain.handle('tt:import', async () => {
    if (!mainWindow) return { ok: false, error: '창을 찾을 수 없습니다.' }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '학교 시간표 엑셀 고르기 (여러 개를 함께 골라도 됩니다)',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '엑셀', extensions: ['xlsx'] }]
    })
    if (res.canceled || !res.filePaths.length) return { ok: false, error: '' }
    return importTimetable(res.filePaths)
  })
  ipcMain.handle('tt:useSheet', (_e, name: string) => rereadWithSheet(String(name ?? '')))
  /** AI 로 읽기 — 글자를 가린 표만 보낸다 */
  ipcMain.handle('tt:aiRead', (_e, which: string) =>
    aiReadTimetable(
      which === 'current' ? 'current' : 'failed',
      (prompt, json) => askForTimetable(loadLocalSettings(), prompt, json),
      (msg) => send('tt:aiProgress', msg)
    )
  )
  ipcMain.handle('tt:clear', () => db.setSetting('timetable_school', ''))
  /** 표준 자료를 엑셀로 저장 (화면에서 블록 · 창체를 얹어 편 줄) */
  ipcMain.handle('tt:exportStandard', async (_e, rows: TtRow[]) => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    if (!Array.isArray(rows)) return { ok: false, message: '저장할 시간표 자료가 없습니다.' }
    // 줄이 없으면 빈 표준 양식(보기 줄 몇 개)을 준다 — 읽지 못하는 모양의 학교가 직접 적어 불러오도록
    const blank = !rows.length
    const res = await dialog.showSaveDialog(mainWindow, {
      title: blank ? '빈 표준 양식 저장' : '시간표 표준 자료 저장',
      defaultPath: path.join(app.getPath('documents'), blank ? '시간표_표준양식.xlsx' : '시간표_표준자료.xlsx'),
      filters: [{ name: '엑셀', extensions: ['xlsx'] }]
    })
    if (res.canceled || !res.filePath) return { ok: false, message: '취소했습니다.' }
    fs.writeFileSync(res.filePath, await standardWorkbook(blank ? STD_EXAMPLE : rows))
    savedPaths.add(path.resolve(res.filePath))
    return { ok: true, message: `저장했습니다: ${res.filePath}`, path: res.filePath }
  })

  /** 물품 품의 목록 → 품목내역 엑셀 (3.9.5~) */
  ipcMain.handle('pumui:save', async (_e, lines: PumuiLine[]) => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    if (!Array.isArray(lines) || !lines.length) return { ok: false, message: '저장할 품목이 없습니다.' }
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    const target = await saveAs('품목내역 엑셀로 저장', `품목내역_${stamp}`, 'xlsx', '엑셀')
    if (!target) return { ok: false, message: '취소했습니다.' }
    try {
      writeOut(target, pumuiWorkbook(lines))
      return { ok: true, message: `저장했습니다: ${target}`, path: target }
    } catch (e) {
      const busy = (e as NodeJS.ErrnoException)?.code === 'EBUSY' || (e as NodeJS.ErrnoException)?.code === 'EPERM'
      return { ok: false, message: busy ? '같은 이름의 파일이 엑셀에 열려 있습니다. 닫고 다시 저장하거나 다른 이름으로 저장해 주세요.' : e instanceof Error ? e.message : String(e) }
    }
  })

  /** 화면에서 그린 그림(시간표 등)을 PNG 로 저장 */
  ipcMain.handle('image:savePng', async (_e, args: { name: string; dataUrl: string }) => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(args?.dataUrl ?? ''))
    if (!m) return { ok: false, message: '그림을 만들지 못했습니다.' }
    const safe = String(args.name ?? '그림').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '그림'
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '그림으로 저장',
      defaultPath: path.join(app.getPath('documents'), `${safe}.png`),
      filters: [{ name: 'PNG 그림', extensions: ['png'] }]
    })
    if (res.canceled || !res.filePath) return { ok: false, message: '취소했습니다.' }
    fs.writeFileSync(res.filePath, Buffer.from(m[1], 'base64'))
    savedPaths.add(path.resolve(res.filePath))
    return { ok: true, message: `저장했습니다: ${res.filePath}`, path: res.filePath }
  })
  /* ---------- 메신저 정리 · 폰에서 보내기 ---------- */
  ipcMain.handle('msg:mask', async (_e, text: string) => {
    // 보낼 때와 같은 글이 보이게 보조 탐지까지
    const t = String(text ?? '').slice(0, 20000)
    return maskMessages(t, (await findNames([t])).names).masked
  })
  ipcMain.handle('msg:extract', (_e, text: string, model?: ModelChoice) => extractMessages(String(text ?? ''), model))
  ipcMain.handle('inbox:list', () => inboxList())
  ipcMain.handle('inbox:remove', (_e, ids: string[]) => inboxRemove(Array.isArray(ids) ? ids.map(String) : []))
  ipcMain.handle('relay:info', () => relayInfo())
  ipcMain.handle('relay:newKey', () => relayNewKey())
  ipcMain.handle('relay:connect', (_e, url: string) => relayConnect(String(url ?? '')))
  ipcMain.handle('relay:disconnect', () => relayDisconnect())
  ipcMain.handle('relay:seenQr', () => relaySeenQr())
  ipcMain.handle('relay:pull', () => relayPull())
  // 구글 설문지 응답 시트 — 새 응답만 (3.7.1~)
  ipcMain.handle('relay:form', (_e, sheetUrl: string, after: number) => relayForm(String(sheetUrl ?? ''), Number(after) || 0))

  /* ---------- 날씨 (Open-Meteo · Nominatim) ---------- */
  ipcMain.handle('weather:at', (_e, lat: number, lon: number, force: boolean) => weatherAt(Number(lat), Number(lon), force === true))
  ipcMain.handle('weather:search', (_e, q: string) => searchPlaces(String(q ?? '')))
  ipcMain.handle('weather:schoolPlace', () => schoolPlace())

  /* ---------- 2022 개정 교육과정 성취기준 (3.8.0~) ---------- */
  ipcMain.handle('curriculum:subjects', () => curriculumSubjects())
  ipcMain.handle('curriculum:search', (_e, q: CurriculumQuery) => curriculumSearch(q ?? {}))
  ipcMain.handle('curriculum:get', (_e, keys: string[]) => curriculumGet(keys))
  ipcMain.handle('curriculum:check', (_e, text: string) => curriculumCheck(String(text ?? '')))
  ipcMain.handle('neis:test', () => testNeis())
  ipcMain.handle('neis:clearCache', () => clearNeisCache())

  /* ---------- 학교업무 도움자료 ---------- */
  ipcMain.handle('help:catalog', () => helpCatalog())
  ipcMain.handle('help:match', (_e, text: string, level: string) => helpMatch(String(text ?? ''), String(level ?? '')))
  ipcMain.handle('help:search', (_e, query: string, limit?: number) =>
    helpSearch(String(query ?? ''), typeof limit === 'number' ? limit : 15)
  )

  /* ---------- 백업 / 복구 ---------- */
  ipcMain.handle('data:info', () => db.dbInfo())
  // 자료 폴더 (3.7.1~)
  ipcMain.handle('data:location', () => {
    const dir = db.currentDataDir()
    return { dir, custom: dir !== defaultDir(), defaultDir: defaultDir(), synced: looksSynced(dir) }
  })
  ipcMain.handle('data:chooseLocation', async () => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    const pick = await dialog.showOpenDialog(mainWindow, { title: '자료를 둘 폴더 고르기 (USB · OneDrive 등)', properties: ['openDirectory', 'createDirectory'] })
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, message: '취소했습니다.' }
    const target = pick.filePaths[0]
    if (path.resolve(target) === path.resolve(db.currentDataDir())) return { ok: false, message: '지금 쓰는 폴더입니다.' }
    try {
      fs.writeFileSync(path.join(target, '.orbit-write-test'), 'x')
      fs.unlinkSync(path.join(target, '.orbit-write-test'))
    } catch {
      return { ok: false, message: '그 폴더에 쓸 수 없습니다. 다른 폴더를 골라 주세요.' }
    }
    const other = otherLock(target)
    if (other) return { ok: false, message: `'${other.pc}' 에서 그 폴더의 자료를 쓰는 중입니다. 그 PC 의 오르빗을 끈 뒤 다시 해 주세요.` }
    const there = path.join(target, DB_NAME)
    if (fs.existsSync(there)) {
      const r = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        title: '그 폴더에 자료가 이미 있습니다',
        message: '그 폴더에 오르빗 자료가 이미 있습니다. 어느 쪽을 쓸까요?',
        detail: '[그 폴더의 자료 쓰기] — 다른 PC 에서 옮겨 둔 자료로 엽니다. 이 PC 의 지금 자료는 백업 폴더에 남깁니다.\n[지금 자료로 덮어쓰기] — 그 폴더의 자료를 백업 폴더에 남기고, 이 PC 의 지금 자료로 바꿉니다.',
        buttons: ['그 폴더의 자료 쓰기', '지금 자료로 덮어쓰기', '취소'],
        defaultId: 0,
        cancelId: 2,
        noLink: true
      })
      if (r.response === 2) return { ok: false, message: '취소했습니다.' }
      if (r.response === 0) db.backupNow()
      else {
        db.backupFile(there, '덮어쓰기전')
        db.writeCopyTo(there)
      }
    } else {
      db.writeCopyTo(there)
    }
    const all = copyOriginals(target)
    writeLocation(target)
    setTimeout(relaunchForData, 300)
    return { ok: true, message: `자료 폴더를 바꿨습니다.${all ? '' : ' 공문 원본 파일 가운데 옮기지 못한 것이 있습니다(이 PC 에는 그대로 있습니다).'} 오르빗을 다시 시작합니다.` }
  })
  ipcMain.handle('data:resetLocation', async () => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    if (db.currentDataDir() === defaultDir()) return { ok: false, message: '이미 이 PC 의 기본 폴더를 씁니다.' }
    const r = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: '이 PC 의 기본 폴더로 되돌리기',
      message: '이 PC 의 기본 폴더로 되돌립니다. 어느 자료를 쓸까요?',
      detail: '[지금 자료를 이 PC 로 가져오기] — 지금 쓰는 자료를 이 PC 로 옮깁니다(이 PC 에 있던 예전 자료는 백업 폴더에).\n[이 PC 에 있던 자료로] — 이 PC 에 예전부터 있던 자료로 돌아갑니다. 지금 폴더의 자료는 그대로 둡니다.',
      buttons: ['지금 자료를 이 PC 로 가져오기', '이 PC 에 있던 자료로', '취소'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    })
    if (r.response === 2) return { ok: false, message: '취소했습니다.' }
    const local = path.join(defaultDir(), DB_NAME)
    if (r.response === 0) {
      if (fs.existsSync(local)) db.backupFile(local, '되돌리기전_이PC')
      db.writeCopyTo(local)
      copyOriginals(defaultDir())
    }
    writeLocation('')
    setTimeout(relaunchForData, 300)
    return { ok: true, message: '이 PC 의 기본 폴더로 되돌렸습니다. 오르빗을 다시 시작합니다.' }
  })
  // 백업 목록 · 지금 백업 · 되돌리기 (3.8.0~)
  ipcMain.handle('backup:list', () => db.listBackups())
  ipcMain.handle('backup:now', () => {
    try {
      const file = db.backupNow()
      backupChats('직접')
      return { ok: true, message: `지금 상태를 백업했습니다: ${path.basename(file)}` }
    } catch (e) {
      return { ok: false, message: `백업하지 못했습니다. (${e instanceof Error ? e.message : e})` }
    }
  })
  ipcMain.handle('backup:restore', async (_e, name: string) => {
    try {
      return await db.restoreBackup(String(name ?? ''))
    } catch (e) {
      logError('백업 되돌리기', e)
      return { ok: false, message: `되돌리지 못했습니다. (${e instanceof Error ? e.message : e})` }
    }
  })

  ipcMain.handle('data:export', async (_e, includePersonal = false) => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    const stamp = new Date().toISOString().slice(0, 10)
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '인수인계 파일 내보내기',
      defaultPath: `인수인계_${db.getSetting('job_title', '업무')}_${stamp}.db`,
      filters: [{ name: '인수인계 파일', extensions: ['db'] }]
    })
    if (res.canceled || !res.filePath) return { ok: false, message: '취소했습니다.' }
    try {
      await db.exportTo(res.filePath, includePersonal)
      return {
        ok: true,
        message: `저장했습니다${includePersonal ? '' : ' (기한·사안 정보는 빼고)'}: ${res.filePath}`,
        path: res.filePath
      }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })

  ipcMain.handle('data:import', async () => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '인수인계 파일 불러오기',
      properties: ['openFile'],
      filters: [{ name: '인수인계 파일', extensions: ['db'] }]
    })
    if (res.canceled || !res.filePaths[0]) return { ok: false, message: '취소했습니다.' }

    const confirm = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      buttons: ['업무를 이어받기', '내가 쓰던 자료 그대로', '취소'],
      defaultId: 2,
      cancelId: 2,
      noLink: true,
      title: '확인',
      message: '지금 들어 있는 자료를 모두 덮어씁니다.',
      detail:
        '현재 자료는 자동으로 백업 폴더에 보관됩니다. 계속할까요?\n\n' +
        '[업무를 이어받기] — 전임자에게 받은 파일. 완료 표시를 풀고, 단계의 지난 날짜는 참고로만 보여 줍니다.\n' +
        '[내가 쓰던 자료 그대로] — 내 자료를 다른 PC 로 옮기는 것. 완료 표시와 날짜를 그대로 둡니다.'
    })
    if (confirm.response !== 0 && confirm.response !== 1) return { ok: false, message: '취소했습니다.' }

    try {
      const counts = await db.importFrom(res.filePaths[0], confirm.response === 1)
      return {
        ok: true,
        message: `불러왔습니다. 업무 ${counts.tasks}건, 공지 ${counts.notices}건, 보관 문서 ${counts.documents}건.`
      }
    } catch {
      return { ok: false, message: '이 파일은 인수인계 파일이 아니거나 손상되었습니다.' }
    }
  })

  ipcMain.handle('data:clear', async () => {
    if (!mainWindow) return { ok: false, message: '창을 찾을 수 없습니다.' }
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      buttons: ['모두 삭제', '취소'],
      defaultId: 1,
      cancelId: 1,
      title: '확인',
      message: '등록된 업무와 공지를 모두 지웁니다.',
      detail: '지우기 직전 상태가 백업 폴더에 보관됩니다. 계속할까요?'
    })
    if (confirm.response !== 0) return { ok: false, message: '취소했습니다.' }
    db.clearAll()
    dropOriginals(db.dropOrphanFiles())
    return { ok: true, message: '모두 지웠습니다.' }
  })

  ipcMain.handle('data:openFolder', (_e, target: string) => shell.openPath(target))
  // 오류 기록 — 화면에서 난 오류를 logs/error.log 에, [오류 기록 폴더 열기]
  ipcMain.handle('log:error', (_e, p: { where?: string; message?: string; stack?: string }) => logRendererError(p ?? {}))
  ipcMain.handle('log:open', async () => {
    fs.mkdirSync(logDir(), { recursive: true })
    return shell.openPath(logDir())
  })
  ipcMain.handle('shell:open', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) return shell.openExternal(url)
    return Promise.resolve('')
  })
  // 화면 테마의 밝기를 창 제목 줄 · 스크롤바에도 맞춘다 (고른 값은 화면 쪽 localStorage 에 있다)
  ipcMain.handle('ui:nativeTheme', (_e, mode: string) => {
    nativeTheme.themeSource = mode === 'light' || mode === 'dark' ? mode : 'system'
  })
  // 설정 → 화면 테마 → 글자 크기. 보낸 창의 배율만 바꾼다(정해 둔 값만)
  ipcMain.handle('ui:zoom', (e, factor: number) => {
    const f = Number(factor)
    if (![0.9, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.5].includes(f)) return
    e.sender.setZoomFactor(f)
  })
  // file:// 로 띄운 창에서는 navigator.clipboard 가 막히므로 메인에서 처리한다.
  // Electron 44 부터 clipboard 는 Promise 를 돌려준다(W3C navigator.clipboard 와 같은 모양)
  ipcMain.handle('clipboard:read', async () => String((await clipboard.readText()) ?? '').slice(0, 20000))
  /** 서식이 있는 글(HTML)과 그냥 글을 함께 — 한글은 서식을, 업무관리시스템 칸은 글을 가져간다 */
  ipcMain.handle('clipboard:writeRich', async (_e, html: string, text: string) => {
    await clipboard.write([new ClipboardItem({ 'text/html': String(html ?? ''), 'text/plain': String(text ?? '') })])
  })
  /** 흐름도 그림 (3.9.12~) — 한글 · 메신저에 붙여 넣게 클립보드로, 또는 PNG 파일로 */
  ipcMain.handle('clipboard:writeImage', async (_e, png: Uint8Array) => {
    if (!(png instanceof Uint8Array) || !png.length) return false
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(png)], { type: 'image/png' }) })])
    return true
  })
  ipcMain.handle('image:save', async (_e, name: string, png: Uint8Array) => {
    if (!mainWindow || !(png instanceof Uint8Array) || !png.length) return { ok: false, message: '저장할 그림이 없습니다.' }
    const stem = String(name ?? '').replace(/[\\/:*?"<>|\n]/g, ' ').trim().slice(0, 80) || '흐름도'
    const res = await dialog.showSaveDialog(mainWindow, { title: '흐름도 그림 저장', defaultPath: `${stem}.png`, filters: [{ name: '그림 (PNG)', extensions: ['png'] }] })
    if (res.canceled || !res.filePath) return { ok: false, message: '취소했습니다.' }
    try {
      fs.writeFileSync(res.filePath, png)
      return { ok: true, message: `그림으로 저장했습니다: ${res.filePath}` }
    } catch (e) {
      return { ok: false, message: `저장하지 못했습니다. 파일이 열려 있으면 닫고 다시 해 주세요. (${e instanceof Error ? e.message : e})` }
    }
  })
  ipcMain.handle('clipboard:write', async (_e, text: string) => {
    await clipboard.writeText(String(text ?? ''))
  })
  ipcMain.handle('app:version', () => app.getVersion())
  // 의견 보내기 설문지에 미리 채울 윈도우 버전 (예: Windows 10.0.26200 — 22000 이상이면 윈도우 11)
  ipcMain.handle('app:os', () => `${os.type() === 'Windows_NT' ? 'Windows' : os.type()} ${os.release()}`)
  ipcMain.handle('update:check', () => checkForUpdate())
  ipcMain.handle('update:download', () => downloadUpdate())
  ipcMain.handle('update:install', () => {
    // 설치 프로그램이 실행되는 동안 트레이에 남아 있으면 교체가 막힌다.
    quitting = true
    destroyTray()
    installUpdate()
  })
}

// 트레이에 숨어 있는데 아이콘을 또 눌러 두 개가 뜨는 일을 막는다.
// 같은 자료 파일을 두 프로세스가 동시에 쓰면 저장이 서로를 덮어쓴다.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
}

installCrashHandlers(() => mainWindow)

app.whenReady().then(async () => {
  // 지난번에 갑자기 꺼져 남은 사진 · PDF 임시 복사본
  sweepSubFiles()
  Menu.setApplicationMenu(null)

  // 자료 폴더 (3.7.1~) — 정해 둔 폴더가 없으면 묻고, 다른 PC 가 쓰는 중이면 알린다
  const where = pickDataDir()
  if (!where) {
    app.quit()
    return
  }
  db.setDataDir(where)

  try {
    await db.openDb()
    takeLock(where)
  } catch (e) {
    // 조용히 죽으면 사용자가 원인을 알 수 없으니 창을 띄워 알려 준다.
    dialog.showErrorBox(
      '자료를 여는 중 문제가 생겼습니다',
      `${e instanceof Error ? e.message : String(e)}\n\n프로그램을 다시 설치하거나 담당자에게 이 메시지를 알려 주세요.`
    )
    app.quit()
    return
  }

  registerIpc()
  sweepOriginals()
  wireAutoUpdate(() => mainWindow)
  createWindow()
  watchCopies(() => mainWindow)

  // 자료를 열고 난 뒤에 알림·트레이·자동실행을 설정에 맞춘다.
  syncTray()
  // 기한 알림을 누르면 창을 띄우고 그 업무(또는 달력 · 절차 기한)를 연다
  setNotifyOpener((t) => {
    showWindow()
    send('notify:open', t)
  })
  applyLocalSettings()
  startCampus((s) => send('campus:changed', s), () => send('school:changed', null))
  startRelayWatch()

  // 날마다 자동 백업 — 켤 때 한 번, 켜 둔 채 날이 바뀌어도 되게 3시간마다 (오늘 것이 있으면 그냥 넘어간다)
  const backupTick = (): void => {
    try {
      db.dailyBackup()
    } catch (e) {
      logError('날마다 백업', e)
    }
    try {
      backupChats('날마다')
    } catch (e) {
      logError('대화 백업', e)
    }
  }
  setTimeout(backupTick, 15_000).unref?.()
  setInterval(backupTick, 3 * 60 * 60 * 1000).unref?.()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  quitting = true
  // 모아 둔 저장을 먼저 쓴다 (업데이트 설치로 끌 때도 이 길을 지난다)
  try {
    db.flushDb()
  } catch (e) {
    logError('끌 때 저장', e)
  }
  releaseLock()
  stopDeadlineWatch()
  stopRelayWatch()
  // OCR 로 Gemini 에 올려 둔 큰 파일이 있으면 지운다 (기다리지는 않는다 — 남아도 이틀 뒤 저절로 지워진다)
  void clearOcr()
  // 구독 프로그램을 멈추고, 보내려고 만든 사진 · PDF 임시 복사본을 지운다
  stopSubs()
  // 바꾸던 문서가 있으면 멈추고, 몰래 켠 한글 · 오피스를 끈다
  cancelConvert()
  clearPdfEdit()
  cleanupStudio()
  clearViews()
})

// before-quit 을 거치지 않고 끝나는 경우(트레이 · OS 종료)도 저장한다
app.on('will-quit', () => {
  try {
    db.flushDb()
  } catch (e) {
    logError('끌 때 저장', e)
  }
  releaseLock()
})

/**
 * 이번에 열 자료 폴더를 정한다. 끝내기를 고르면 ''.
 *  · 정해 둔 폴더가 없으면(USB 를 안 꽂음 · 동기화 전) [다시 찾기] · [이 PC 의 기본 자료로] · [끝내기]
 *  · 다른 PC 가 10분 안에 쓰고 있었으면 [다시 확인] · [그래도 열기] · [끝내기]
 */
function pickDataDir(): string {
  for (let tries = 0; tries < 20; tries++) {
    const loc = resolveLocation()
    if (loc.missing) {
      const r = dialog.showMessageBoxSync({
        type: 'warning',
        title: '자료 폴더를 찾을 수 없습니다',
        message: `정해 둔 자료 폴더를 찾을 수 없습니다.\n${loc.missing}`,
        detail: 'USB 를 꽂았는지, 클라우드 폴더가 동기화됐는지 보고 [다시 찾기]를 누르세요.\n[이 PC 의 기본 자료로 열기]는 이번에만 이 PC 에 있던 자료로 엽니다(정해 둔 폴더는 그대로 둡니다).',
        buttons: ['다시 찾기', '이 PC 의 기본 자료로 열기', '끝내기'],
        defaultId: 0,
        cancelId: 2,
        noLink: true
      })
      if (r === 0) continue
      if (r === 2) return ''
      return defaultDir()
    }
    const other = loc.custom ? otherLock(loc.dir) : null
    if (other) {
      const mins = Math.max(1, Math.round((Date.now() - other.at) / 60000))
      const r = dialog.showMessageBoxSync({
        type: 'warning',
        title: '다른 PC 에서 쓰는 중일 수 있습니다',
        message: `'${other.pc}' 에서 ${mins}분 전까지 이 자료를 쓰고 있었습니다.`,
        detail: '두 PC 에서 함께 열면 나중에 저장한 쪽이 앞의 내용을 덮어씁니다.\n그 PC 의 오르빗을 완전히 끄고(트레이의 [완전히 종료]) [다시 확인]을 누르세요. 그 PC 가 이미 꺼져 있다면 [그래도 열기].',
        buttons: ['다시 확인', '그래도 열기', '끝내기'],
        defaultId: 0,
        cancelId: 2,
        noLink: true
      })
      if (r === 0) continue
      if (r === 2) return ''
    }
    return loc.dir
  }
  return ''
}

/** 자료 폴더를 바꾼 뒤 — 저장 · 잠금 정리 후 다시 시작 */
function relaunchForData(): void {
  try {
    db.flushDb()
  } catch (e) {
    logError('다시 시작 전 저장', e)
  }
  releaseLock()
  quitting = true
  app.relaunch()
  app.exit(0)
}

app.on('window-all-closed', () => {
  if (process.platform === 'darwin') return
  // 트레이에 남기기가 켜져 있으면 창이 없어도 계속 살아 있는다.
  if (loadLocalSettings().keep_in_tray && !quitting) return
  app.quit()
})
