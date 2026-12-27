import { useEffect, useState } from 'react'
import type { CampusState } from '../../shared/campus'
import { EMPTY_VIEW } from '../../shared/campus'

const OFF: CampusState = { ...EMPTY_VIEW, tt: null, connected: false, server: '', at: 0, error: '' }

/** 학교 서버(캠퍼스뷰)에서 받은 것 — 1분마다 새로 온다. 연결하지 않았으면 connected 가 false */
export function useCampus(): CampusState {
  const [s, setS] = useState<CampusState>(OFF)
  useEffect(() => {
    let alive = true
    let pushed = false
    const off = window.api.campus.onChanged((v) => {
      pushed = true
      setS(v)
    })
    void window.api.campus.state().then((v) => alive && !pushed && setS(v))
    return () => {
      alive = false
      off()
    }
  }, [])
  return s
}

/** '오전 9:05' 처럼 — 마지막으로 받은 때 */
export const campusAt = (at: number): string => (at ? new Date(at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '아직 없음')
