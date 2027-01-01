import { useEffect, useState } from 'react'
import type { Provider } from '../../shared/types'
import { SUB_CLAUDE_MODELS, SUB_GEMINI_MODELS } from '../../shared/subscription'

/** 설정에서 저장했다는 알림 — 열어 둔 화면의 모델 고르개가 다시 읽는다 */
export const LOCAL_SAVED = 'wd:local-saved'

/** Gemini 구독에서 고를 수 있는 모델. 먼저 내장 목록을 보이고, agy 에게 물은 답이 오면 바꾼다 */
export function useGeminiSubModels(on: boolean): string[] {
  const [list, setList] = useState<string[]>([...SUB_GEMINI_MODELS])
  useEffect(() => {
    if (!on) return
    let live = true
    window.api.sub
      .models('gemini')
      .then((l) => live && l.length > 0 && setList(l))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [on])
  return list
}

/** 구독을 켠 서비스의 모델 목록. Codex(OpenAI)는 목록을 알 수 없어 null — 지금 목록을 그대로 쓴다 */
export function subListOf(p: Provider, gemini: string[]): string[] | null {
  return p === 'gemini' ? gemini : p === 'claude' ? [...SUB_CLAUDE_MODELS] : null
}
