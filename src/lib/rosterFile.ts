/** 업무분장표 파일을 골라 글을 뽑는다 — [설정] 과 처음 설정이 함께 쓴다. 고르지 않았거나 읽지 못했으면 빈 글 */
export async function pickRosterText(toast: (message: string, kind?: 'ok' | 'err') => void, onReading: (on: boolean) => void): Promise<string> {
  const picked = await window.api.files.pick()
  if (!picked.length) return ''
  onReading(true)
  try {
    const parts: string[] = []
    for (const p of picked) {
      const doc = await window.api.files.extract(p.path)
      if (doc.error) toast(`${p.name}: ${doc.error}`, 'err')
      else if (doc.text.trim()) parts.push(doc.text)
    }
    if (parts.length) toast(`${parts.length}개 문서에서 읽어 왔습니다.`, 'ok')
    return parts.join('\n\n')
  } finally {
    onReading(false)
  }
}
