/**
 * 구독 연결 안내 팝업의 단계와 글 (3.9.15~). 화면은 src/components/SubGuide.tsx.
 * 공식 문서(antigravity.google/docs · github.com/openai/codex · code.claude.com/docs)에서 확인한 것만 적는다.
 * 설치 명령은 보여 주고 복사해 줄 뿐, 오르빗이 대신 실행하지 않는다.
 */
import type { SubProvider, SubStatus } from './subscription'
import { SUB_INFO } from './subscription'
import type { LocalSettings } from './types'

export type GuideStep = 'ready' | 'install' | 'check' | 'login' | 'on' | 'done'

export const GUIDE_LABEL: Record<GuideStep, string> = { ready: '준비', install: '설치', check: '설치 확인', login: '로그인', on: '켜기', done: '마침' }

/** Gemini 는 설치 확인을 따로 한 단계로. 나머지는 설치 단계에서 함께 확인한다 */
export const guideSteps = (p: SubProvider): GuideStep[] => (p === 'gemini' ? ['ready', 'install', 'check', 'login', 'on', 'done'] : ['ready', 'install', 'login', 'on', 'done'])

type Seen = Pick<SubStatus, 'installed' | 'loggedIn'> | null | undefined

/** 지금 상태에 맞는 첫 단계. on = 저장된 설정에서 이 구독을 쓰고 있는가 */
export function startStep(s: Seen, on: boolean): GuideStep {
  if (!s?.installed) return 'ready'
  if (s.loggedIn !== true) return 'login'
  return on ? 'done' : 'on'
}

/** 확인란을 켰을 때 팝업을 저절로 열까 — 상태를 알 수 없으면(null) 열지 않는다 */
export const needsGuide = (s: Seen): boolean => !!s && (!s.installed || s.loggedIn === false)

/** 이 단계에서 [다음] 으로 갈 수 없는 까닭. 갈 수 있으면 빈 글 */
export function stepBlock(p: SubProvider, step: GuideStep, s: Seen, on: boolean): string {
  const cli = SUB_INFO[p].cli
  if ((step === 'check' || (step === 'install' && p !== 'gemini')) && !s?.installed) return `${cli} 가 아직 보이지 않습니다. 설치를 마친 뒤 [설치됐는지 확인] 을 눌러 주세요.`
  if (step === 'login' && !s?.installed) return `${cli} 를 먼저 설치해 주세요.`
  if (step === 'login' && s?.loggedIn === false) return '로그인을 마친 뒤 [로그인됐는지 확인] 을 눌러 주세요.'
  if (step === 'on' && !on) return '[저장하고 연결 확인] 을 눌러 주세요.'
  return ''
}

/** 이 서비스에 쓸 계정 · 구독 */
export const GUIDE_READY: Record<SubProvider, string[]> = {
  gemini: [
    '개인 Google 계정(@gmail.com)과 그 계정의 Google AI Pro 또는 Ultra 구독을 준비합니다. 무료 계정도 로그인은 되지만 한도가 작고 쓸 수 있는 모델이 적습니다.',
    'API 키는 필요 없습니다.'
  ],
  openai: ['ChatGPT Plus · Pro · Business 같은 구독을 쓰는 계정을 준비합니다.', 'API 키는 필요 없습니다. Node.js 를 따로 설치하지 않아도 됩니다.'],
  claude: ['Claude Pro · Max · Team 같은 유료 구독을 쓰는 계정을 준비합니다. 무료 Claude 계정으로는 쓸 수 없습니다.', 'API 키는 필요 없습니다. Node.js 를 따로 설치하지 않아도 됩니다.']
}
export const GEMINI_SCHOOL_NOTE = '학교 · 교육청에서 받은 구글 계정(초중고 Workspace for Education)으로는 쓸 수 없습니다. 반드시 개인 계정으로 로그인해 주세요.'
export const GEMINI_SCHOOL_URL = 'https://antigravity.google/docs/workspace'

export interface GuideTrouble {
  q: string
  a: string[]
  /** 먼저 보일 단계 */
  at: GuideStep[]
}

export function guideTroubles(p: SubProvider): GuideTrouble[] {
  const info = SUB_INFO[p]
  return [
    {
      q: '학교 PC 에서 설치나 접속이 막혀요',
      at: ['install', 'check'],
      a: [
        '빨간 글이 나오거나 안내 페이지가 열리지 않으면 학교 망이나 보안 프로그램이 막은 것일 수 있습니다.',
        '학교 전산 담당 선생님에게 이 프로그램을 설치해도 되는지 물어봐 주세요. 막아 둔 것을 피해 가는 방법은 안내하지 않습니다.',
        '설치할 수 없으면 [설정 → AI 연결] 에서 API 키로 쓸 수 있습니다.'
      ]
    },
    {
      q: '설치했는데 찾지 못한다고 해요',
      at: ['check'],
      a: ['검은(파란) 창의 글이 다 끝났는지 봐 주세요. 받는 중이면 조금 기다립니다.', '지금 윈도우에 로그인한 사용자로 설치해야 합니다. 다른 사용자로 설치한 것은 보이지 않습니다.']
    },
    {
      q: '로그인 창이 안 열려요',
      at: ['login'],
      a: [
        '브라우저가 다른 창 뒤에 있을 수 있습니다. 작업 표시줄을 봐 주세요.',
        '검은 창에 https:// 로 시작하는 긴 주소가 나와 있으면, 그 주소를 복사해 브라우저 주소 칸에 붙여 넣으세요. 검은 창은 닫지 않습니다.'
      ]
    },
    {
      q: '로그인했는데 "로그인 필요" 로 나와요',
      at: ['login'],
      a: [
        '브라우저에서 마침 화면까지 갔는지 보고, 몇 초 뒤 [로그인됐는지 확인] 을 다시 눌러 주세요.',
        ...(p === 'gemini' ? ['학교 계정으로 로그인하지 않았는지 봐 주세요. 학교 계정은 쓸 수 없습니다.'] : ['구독을 쓰는 그 계정으로 로그인했는지 봐 주세요.']),
        '그래도 같으면 [로그인] 을 눌러 처음부터 다시 해 주세요.',
        `학교 망이 ${info.cli} 의 접속을 막아도 이렇게 보일 수 있습니다.`
      ]
    },
    {
      q: '한도를 넘었다고 나와요',
      at: ['on', 'done'],
      a: [
        p === 'gemini'
          ? '구독 한도는 5시간마다 다시 차고, 그와 따로 일주일 한도가 있습니다. 무료 계정은 일주일 한도만 있습니다.'
          : `구독의 사용 한도에 걸린 것입니다. ${info.cli} 를 다른 곳에서 쓴 것도 함께 셉니다.`,
        '한도가 풀릴 때까지 기다리거나, 모델 고르개에서 다른 서비스를 골라 주세요.'
      ]
    }
  ]
}

/* ---------- 저장 ---------- */

/** 팝업에서 바뀐 것만. sub_login 도 이 서비스 것만 담는다 */
export type SubSaved = Partial<Pick<LocalSettings, 'sub_login' | 'sub_use_model' | 'provider'>>

/** saved = 지금 저장되어 있는 값 */
export function guidePatch(saved: LocalSettings, p: SubProvider, pick: { use: boolean; pass: boolean; main: boolean }): SubSaved {
  return {
    sub_login: { [p]: pick.use },
    ...(pick.pass !== !!saved.sub_use_model ? { sub_use_model: pick.pass } : {}),
    ...(pick.use && pick.main && saved.provider !== p ? { provider: p } : {})
  }
}

/** 바뀐 칸만 얹는다 — 설정 화면에서 아직 저장하지 않은 다른 구독 · 다른 칸은 그대로 */
export const mergeSaved = (local: LocalSettings, patch: SubSaved): LocalSettings => ({ ...local, ...patch, sub_login: { ...(local.sub_login ?? {}), ...(patch.sub_login ?? {}) } })

/** 지금 단계와 맞는 것을 앞으로 */
export const troublesAt = (p: SubProvider, step: GuideStep): GuideTrouble[] => [...guideTroubles(p)].sort((a, b) => Number(b.at.includes(step)) - Number(a.at.includes(step)))
