import { MY_CLASS_KEY, TT_ME_KEY } from '../../shared/timetable'
import type { TimetableState } from '../lib/timetable'
import { useToast } from '../lib/toast'

/** 불러온 학교 시간표에서 내 이름 고르기 — [시간표] 와 처음 설정이 함께 쓴다 */
export default function MyNameSelect({ T }: { T: TimetableState }): JSX.Element | null {
  const toast = useToast()
  if (!T.tt) return null
  const pick = async (name: string): Promise<void> => {
    // 담임 칸이 있는 시간표면 우리 반도 채운다 (이미 정해 둔 것은 그대로)
    const home = name ? T.tt?.homerooms?.[name] : ''
    if (home && !T.myClass) {
      await window.api.setting.set(MY_CLASS_KEY, home)
      toast(`담임 반 ${home} 을(를) 우리 반으로 정했습니다.`, 'ok')
    }
    await T.save(TT_ME_KEY, name)
  }
  return (
    <div className="row">
      <select value={T.me} onChange={(e) => void pick(e.target.value)} style={{ width: 'auto', minWidth: 160 }} aria-label="시간표에서 내 이름">
        <option value="">— 제 이름을 고르세요 —</option>
        {T.tt.teachers.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <span className="muted small">불러온 시간표에서 이 이름의 수업을 모읍니다. 이름 · 시간표는 이 PC 에만 두고 인수인계 파일에는 넣지 않습니다.</span>
    </div>
  )
}
