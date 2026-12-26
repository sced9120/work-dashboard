import type { PageId } from '../App'
import type { IconName } from '../components/Icon'
import type { NavPrefs } from './nav'
import { isShown } from './nav'

/**
 * [만들기] 묶음 — 새 화면의 팝업과 [만들기] 화면(pages/MakeHub)이 함께 쓴다.
 * 여기 있는 화면의 '상위' 는 [만들기] 화면이다(lib/navTree.ts).
 */
export interface MakeItem {
  page: PageId
  icon: IconName
  label: string
  desc: string
}

export interface MakeGroup {
  title: string
  items: MakeItem[]
}

export const MAKE: MakeGroup[] = [
  {
    title: '문서',
    items: [
      { page: '학습', icon: 'inbox', label: '문서로 업무 만들기', desc: '공문 · 기안문을 올리면 단계 · 날짜까지' },
      { page: '위원회', icon: 'doc', label: '학교 문서 만들기', desc: '제목 · 양식 · 내용만 적으면 AI가 한글 문서로 · 서식 붙임까지' },
      { page: '발표', icon: 'screen', label: '발표자료 만들기', desc: '연수 · 협의회 슬라이드' },
      { page: '진도계획', icon: 'bars', label: '교과진도 계획', desc: '반별로 어디까지 나갔는지 · 진도표 · 평가 계획' },
      { page: '품의', icon: 'box', label: '물품 품의 목록', desc: '쇼핑몰 장바구니를 붙여 넣어 품목내역 엑셀로' },
      { page: '성취기준', icon: 'book', label: '성취기준 찾기', desc: '2022 개정 초 · 중 · 고 성취기준' }
    ]
  },
  {
    title: '파일 도구',
    items: [
      { page: 'OCR', icon: 'scan', label: '문서 스캔 · 정리', desc: '스캔 · 사진 속 표를 엑셀로' },
      { page: '변환', icon: 'file', label: 'PDF 변환', desc: '한글 · 오피스 · 사진을 한꺼번에 PDF 로' },
      { page: 'PDF편집', icon: 'edit', label: 'PDF 편집', desc: '합치기 · 쪽 정리 · 글 · 서명 · 가리기' },
      { page: '도구', icon: 'grid', label: '도구 모음', desc: '학교에서 자주 쓰는 사이트 · 도구' }
    ]
  },
  {
    title: '기록',
    items: [
      { page: '메신저', icon: 'chat', label: '메신저 정리', desc: '메신저 · 카톡 글에서 할 일 · 출결 뽑기' },
      { page: '메모장', icon: 'note', label: '자유 메모장', desc: '메모 적기 · 말로 부탁해 흐름도 그리기' },
      { page: '일지', icon: 'pen', label: '업무 일지', desc: '한 일 · 한 줄 기록' },
      { page: '담임', icon: 'class', label: '담임', desc: '학생 명단 · 상담 기록 · 출결 · 학생부 분석' }
    ]
  }
]

/** 지금 보일 묶음 — 끈 메뉴는 빼고, 담임은 위 탭에서 꺼 둔 사람에게만 나온다 */
export function makeGroups(p: NavPrefs): MakeGroup[] {
  return MAKE.map((g) => ({ title: g.title, items: g.items.filter((m) => (m.page === '담임' ? !isShown(p, '담임') : isShown(p, m.page))) })).filter((g) => g.items.length > 0)
}

export const makeItemOf = (page: PageId): MakeItem | undefined => MAKE.flatMap((g) => g.items).find((m) => m.page === page)
