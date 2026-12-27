import { useEffect, useState } from 'react'
import type { NeisLink } from '../../shared/campusSchool'

/** 어느 학교에, 어디로(학교 서버 · 내 인증키) 이어져 있는지. 아직 모르면 undefined */
export function useNeisLink(): NeisLink | undefined {
  const [link, setLink] = useState<NeisLink>()
  useEffect(() => {
    let alive = true
    const load = (): void => void window.api.neis.link().then((v) => alive && setLink(v))
    load()
    const off = window.api.neis.onSchool(load)
    return () => {
      alive = false
      off()
    }
  }, [])
  return link
}
