/**
 * Claude 모델 이름으로 가르는 것.
 *
 * Opus 4.7 이후와 5 세대(Fable · Mythos · Opus · Sonnet · Haiku)는 temperature 를 받지 않는다 — 보내면 400 으로 거절한다.
 */
export function claudeTakesTemperature(model: string): boolean {
  const m = /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(model.toLowerCase())
  if (!m) return true
  if (m[1] === 'fable' || m[1] === 'mythos') return false
  const major = Number(m[2])
  return major < 5 && !(major === 4 && m[1] === 'opus' && Number(m[3] ?? 0) >= 7)
}
