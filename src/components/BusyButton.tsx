import { useRef, useState, type ButtonHTMLAttributes } from 'react'

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  /** 저장 · 보내기처럼 끝을 기다려야 하는 일 */
  onRun: () => unknown
}

/**
 * 누른 일이 끝날 때까지 잠기는 단추 (3.9.11~) — 두 번 눌러 두 번 저장되는 것을 막고, 오래 걸리면 도는 표시를 보인다.
 * 글자는 그대로 두고 표시만 겹치므로 단추 크기가 바뀌지 않는다.
 */
export default function BusyButton({ onRun, disabled, className = '', children, ...rest }: Props): JSX.Element {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = async (): Promise<void> => {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await onRun()
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return (
    <button {...rest} className={`${className}${busy ? ' is-busy' : ''}`} disabled={disabled} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={() => void run()}>
      {children}
    </button>
  )
}
