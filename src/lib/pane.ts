import { createContext, useContext } from 'react'

/**
 * 작업 탭으로 뒤에 살려 둔 화면이 지금 눈에 보이는가 (3.9.0~).
 * 안 보일 때는 전역 글쇠(되돌리기 등)를 받지 않게 화면이 이 값을 본다.
 */
export const PaneActive = createContext(true)
export const usePaneActive = (): boolean => useContext(PaneActive)
