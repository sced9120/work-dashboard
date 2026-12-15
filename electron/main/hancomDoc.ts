/**
 * 문서 작업실이 이 PC 의 한글(한컴오피스)을 부리는 곳 — 윈도우 PowerShell 로 COM 을 쓴다(convertOffice.ts 와 같은 방식).
 *
 *  - toHwpx : 서식 파일(.hwp/.hwpx)을 .hwpx 로 다시 저장한다(잘라 붙이기 전에 모양을 맞춘다)
 *  - finish : 짠 문서를 열어 끝에 서식들을 붙이고, 고른 꼴(HWP · HWPX · PDF)로 저장한다
 *             (mainFormat: 짠 문서의 꼴 — 양식이 .hwp 면 'HWP', 없으면 'HWPX')
 *
 * 파일 길은 명령줄이 아니라 JSON 으로 넘기고, 임시 폴더의 번호 이름 사본만 연다.
 * 선생님이 열어 둔 한글에 붙으면 건드리지 않고 그만둔다(BUSY). 3분 동안 소식이 없으면 이번에 켠 한글만 끈다.
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** PowerShell 5.1 이 BOM 없는 파일을 읽으므로 아스키 글자만 쓴다 */
export const HANCOM_SCRIPT = `param([string]$Job)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$j = Get-Content -LiteralPath $Job -Encoding UTF8 -Raw | ConvertFrom-Json
function Say($s) { [Console]::Out.WriteLine($s); [Console]::Out.Flush() }
$before = @(Get-Process -Name 'Hwp' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$app = $null
try { $app = New-Object -ComObject 'HWPFrame.HwpObject' } catch { Say 'NOAPP'; exit 0 }
Start-Sleep -Milliseconds 300
$own = @(Get-Process -Name 'Hwp' -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object { $_.Id })
if ($own.Count -eq 0 -and $before.Count -gt 0) { Say 'BUSY'; exit 0 }
foreach ($p in $own) { Say "PID $p" }
try {
  try { [void]$app.RegisterModule('FilePathCheckDLL', 'FilePathCheckerModule') } catch {}
  try { [void]$app.SetMessageBoxMode(0x00020000 -bor 0x00000010 -bor 0x00002000) } catch {}
  if ($j.op -eq 'tohwpx') {
    foreach ($it in $j.items) {
      Say "START $($it.id)"
      try {
        if (-not $app.Open($it.input, '', 'forceopen:true')) { throw 'open failed' }
        if (-not $app.SaveAs($it.output, 'HWPX', '')) { throw 'save failed' }
        Say "OK $($it.id)"
      } catch {
        Say ("FAIL $($it.id) " + ($_.Exception.Message -replace '[\\r\\n]+', ' '))
      } finally {
        try { [void]$app.Clear(1) } catch {}
      }
    }
  } else {
    Say 'START main'
    try {
      $fmt = 'HWPX'
      if ($j.mainFormat) { $fmt = $j.mainFormat }
      if (-not $app.Open($j.main, $fmt, 'forceopen:true')) { throw 'open failed' }
      foreach ($f in $j.forms) {
        [void]$app.MovePos(3, 0, 0)
        $act = $app.CreateAction('InsertFile')
        $set = $act.CreateSet()
        [void]$act.GetDefault($set)
        $set.SetItem('FileName', $f.path)
        $set.SetItem('KeepSection', 1)
        $set.SetItem('KeepCharshape', 1)
        $set.SetItem('KeepParashape', 1)
        $set.SetItem('KeepStyle', 1)
        if ($act.Execute($set)) { Say "FORM_OK $($f.id)" } else { Say "FORM_FAIL $($f.id)" }
      }
      Say "PAGES $($app.PageCount)"
      foreach ($o in $j.outputs) {
        if ($app.SaveAs($o.path, $o.format, '')) { Say "SAVED $($o.id)" } else { Say "SAVEFAIL $($o.id)" }
      }
      Say 'OK main'
    } catch {
      Say ("FAIL main " + ($_.Exception.Message -replace '[\\r\\n]+', ' '))
    }
  }
} finally {
  try { [void]$app.Clear(1) } catch {}
  try { $app.Quit() } catch {}
  try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app) } catch {}
  Say 'END'
}
`

const IDLE_LIMIT = 3 * 60 * 1000

const powershell = (): string => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

export type HancomEnd = 'done' | 'noapp' | 'busy' | 'stuck' | 'died' | 'notwin'

export interface HancomRun {
  end: HancomEnd
  /** 스크립트가 알린 줄(PID 제외) */
  lines: string[]
}

/** 끝난 까닭을 쉬운 말로. 문제없으면 빈 글 */
export function hancomProblem(end: HancomEnd): string {
  switch (end) {
    case 'done':
      return ''
    case 'notwin':
      return '한글 문서 마무리는 윈도우에서만 됩니다.'
    case 'noapp':
      return '이 PC 에서 한글(한컴오피스)을 부를 수 없습니다. 한글이 깔려 있는지 확인해 주세요.'
    case 'busy':
      return '열려 있는 한글 창을 모두 닫고 다시 해 주세요. (열어 둔 문서는 건드리지 않습니다)'
    case 'stuck':
      return '한글이 3분 동안 답하지 않았습니다. [접근 허용] 창이 떠 있었다면 허용한 뒤 다시 해 주세요.'
    default:
      return '한글을 부리지 못했습니다. 보안 프로그램이 PowerShell 을 막았는지 확인해 주세요.'
  }
}

/** job 을 JSON 파일로 써서 스크립트를 한 번 돌린다 */
export function runHancom(workDir: string, job: Record<string, unknown>, signal?: AbortSignal): Promise<HancomRun> {
  if (process.platform !== 'win32') return Promise.resolve({ end: 'notwin', lines: [] })
  // 시험에서는 진짜 한글을 켜지 않는다
  if (process.env.ORBIT_NO_HANCOM) return Promise.resolve({ end: 'noapp', lines: [] })
  const script = path.join(workDir, 'hancom.ps1')
  fs.writeFileSync(script, HANCOM_SCRIPT, 'ascii')
  const jobFile = path.join(workDir, `job-${Date.now()}.json`)
  fs.writeFileSync(jobFile, JSON.stringify(job), 'utf8')
  return new Promise((resolve) => {
    const child = spawn(powershell(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Job', jobFile], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const own: number[] = []
    const lines: string[] = []
    let end: HancomEnd | null = null
    let buffer = ''
    let settled = false
    let timer: NodeJS.Timeout | null = null
    const killOwn = (): void => {
      for (const pid of own) {
        try {
          process.kill(pid)
        } catch {
          // 이미 끝났다
        }
      }
    }
    const stop = (why: HancomEnd): void => {
      end = why
      child.kill()
      killOwn()
    }
    const arm = (): void => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => stop('stuck'), IDLE_LIMIT)
    }
    const onAbort = (): void => stop('died')
    const finish = (): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      try {
        fs.rmSync(jobFile, { force: true })
      } catch {
        // 임시 파일 — 못 지워도 그만
      }
      resolve({ end: end ?? 'died', lines })
    }
    const line = (s: string): void => {
      const [word, rest = ''] = s.split(' ', 2)
      if (word === 'PID') own.push(Number(rest))
      else if (word === 'NOAPP') end = 'noapp'
      else if (word === 'BUSY') end = 'busy'
      else if (word === 'END') end = end ?? 'done'
      else lines.push(s)
    }
    child.stdout.on('data', (d: Buffer) => {
      arm()
      buffer += d.toString('utf8')
      let i: number
      while ((i = buffer.indexOf('\n')) >= 0) {
        const s = buffer.slice(0, i).trim()
        buffer = buffer.slice(i + 1)
        if (s) line(s)
      }
    })
    child.stderr.on('data', () => undefined)
    child.on('error', finish)
    child.on('close', finish)
    signal?.addEventListener('abort', onAbort)
    arm()
  })
}

/** 결과 줄에서 이름표가 붙은 줄 찾기 — 'OK main', 'SAVED pdf' … */
export const said = (run: HancomRun, word: string, id: string): boolean => run.lines.some((l) => l === `${word} ${id}` || l.startsWith(`${word} ${id} `))
