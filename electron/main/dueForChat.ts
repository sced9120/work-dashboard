import { daysLeft, pendingSteps } from '../../shared/work'
import { scrubPersonal } from './anonymize'
import * as db from './db'

const MAX_STEPS = 40
const MAX_TASKS = 60

/**
 * 할 일 · 기한을 묻는 질문에 함께 실을 '업무 단계 · 마감' (3.9.8~).
 * 질문과 낱말이 맞지 않는 업무까지 훑어 싣는 것이라, 이름 · 연락처 · 학번은 가린다.
 * 절차 기한은 학생 이름이 섞이기 쉬워 싣지 않고, 그 화면에서 보라고 알리기만 한다.
 */
export function dueForChat(today: string): { source: { label: string; text: string; room: number }; detail: string } | null {
  const clean = (s: string): string => scrubPersonal(s).text.replace(/\s+/g, ' ')
  const steps = pendingSteps(db.datedSteps(), today)
  const tasks = db.listTasks().filter((t) => t.is_completed !== 1 && t.title)
  if (!steps.length && !tasks.length) return null
  const left = (due: string): string => {
    const n = daysLeft(due, today)
    return n === 0 ? '오늘' : n > 0 ? `D-${n}` : `${-n}일 지남`
  }
  const text = [
    `오늘 ${today}. 담당자가 업무마다 적어 둔 단계 가운데 아직 안 끝났고 날짜가 있는 것입니다.`,
    ...(steps.length
      ? steps.slice(0, MAX_STEPS).map((s) => `- ${s.due_date} (${left(s.due_date)}) ${clean(s.title)} — 업무번호 ${s.task_id} 「${clean(s.task_title)}」`)
      : ['- (날짜가 적힌 단계가 없습니다)']),
    ...(steps.length > MAX_STEPS ? [`- 그 밖에 ${steps.length - MAX_STEPS}건`] : []),
    '',
    '하는 중인 업무:',
    ...tasks.slice(0, MAX_TASKS).map((t) => `- 업무번호 ${t.id} 「${clean(t.title)}」`),
    '',
    '통보 · 통지 같은 절차 기한은 학생 정보가 섞일 수 있어 여기 싣지 않았습니다. [기한] 화면에서 직접 확인하라고 알려 주세요.'
  ].join('\n')
  return { source: { label: '업무 단계 · 마감', text, room: 6000 }, detail: `다가오는 단계 ${steps.length}건` }
}
