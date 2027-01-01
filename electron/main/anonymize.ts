/**
 * 학교 문서에는 학생·보호자·교사의 개인정보가 들어간다.
 * AI에 보내기 전에 이름·연락처 따위를 가명으로 바꾸고,
 * 돌아온 결과에서 다시 실명으로 되돌린다.
 *
 * 치환표는 이 PC 메모리에만 있고 어디에도 저장·전송되지 않는다.
 *
 * 두 가지 방식이 있다.
 *  - 가명 바꾸기(maskText)   — '학생A' 로 바꿔 보내고 결과에서 되돌린다.
 *                              누가 누구인지 구분해야 하는 글에 쓴다.
 *  - 싹 가리기(scrubPersonal) — 모두 ○○○ 으로 지운다. 되돌리지 않는다.
 *                              형식만 보려는 예시나, 학습용으로 넘길 원문에 쓴다.
 */

import type { AliasPair, ScrubResult } from '../../shared/types'

/** 사람이 실수로 지우지 못한 번호류를 기계적으로 가린다. */
const AUTO_RULES: { label: string; re: RegExp; to: string }[] = [
  { label: '주민등록번호', re: /\d{6}\s*[-–—]\s*\d{7}/g, to: '(주민등록번호 삭제)' },
  {
    label: '휴대전화',
    re: /01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/g,
    to: '(연락처 삭제)'
  },
  {
    label: '일반전화',
    re: /0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}/g,
    to: '(연락처 삭제)'
  },
  { label: '이메일', re: /[\w.+-]+@[\w-]+\.[\w.]+/g, to: '(이메일 삭제)' },
  // "2학년 3반 15번" 에서 반·번호는 식별성이 높아 지운다. 학년은 남긴다.
  {
    label: '반·번호',
    re: /(\d\s*학년)\s*\d+\s*반\s*(?:\d+\s*번)?/g,
    to: '$1 ○반'
  }
]

/**
 * 이름 바로 뒤에 붙는 말. 띄어쓰기 없이 붙여 쓰기도 한다. ("홍길동학생")
 */
const TIGHT_MARKERS = ['학생', '군', '양', '씨']

/**
 * 이름 앞뒤에 오는 직위·관계.
 *
 * 이런 말은 다른 말과 붙어 한 낱말을 이루는 일이 잦다 —
 * "생활안전부장", "학생생활교육위원회" 처럼. 그래서 붙여 쓴 것은 이름으로
 * 보지 않고, **띄어쓰기나 쌍점이 있을 때만** 앞뒤를 이름으로 본다.
 * 그러지 않으면 "생활안전" 이 이름으로 잡혀 부서명이 지워진다.
 */
const ROLE_MARKERS = [
  '선생님',
  '교사',
  '교장',
  '교감',
  '부장',
  '담임',
  '위원장',
  '위원',
  '어머니',
  '아버지',
  '보호자',
  '학부모',
  '신고자',
  '목격자',
  '상담사',
  '장학사',
  '연구사',
  '주무관'
]

/** 서식의 칸 이름. "성명: 홍길동" 처럼 뒤에 이름이 온다. */
const NAME_LABELS = [
  '성명',
  '이름',
  '작성자',
  '담당자',
  '신청인',
  '진술인',
  '확인자',
  '기록자',
  '대상자',
  '작성',
  '기안자'
]

/**
 * 두 글자 성. 이름이 네 글자가 되는 것은 이때뿐이다.
 */
const DOUBLE_SURNAMES = ['남궁', '선우', '황보', '독고', '제갈', '사공', '서문', '을지']

/**
 * 이름 자리에 올 수 있는 토막.
 *
 * 길이를 세 글자로 묶어 둔다. 예전에는 네 글자까지 잡았는데,
 * "인성부장 김택동입니다" 에서 '김택동입' 처럼 조사까지 삼켜 버렸다.
 * 네 글자는 두 글자 성일 때뿐이므로 그때만 따로 허락한다.
 */
const NAME = `(?:(?:${DOUBLE_SURNAMES.join('|')})[가-힣]{1,2}|[가-힣]{2,3})`

/**
 * 표지 뒤에 붙는 조사. "학생이", "학생은", "학생에게" 처럼 붙여 쓴다.
 *
 * 예전에는 표지 뒤에 한글이 오면 무조건 이름이 아닌 것으로 보았다.
 * 그런데 우리말은 조사가 붙는 말이라, 그러면 "이동현 학생이" 처럼
 * 가장 흔한 꼴을 통째로 놓친다. 조사만 허락하고
 * "학생회"·"학생부" 처럼 낱말이 이어지는 것은 그대로 막는다.
 */
const AFTER =
  '(?:님)?(?:들)?(?:께서|에게|으로|입니다|이며|이라|이고|은|는|이|가|을|를|의|에|와|과|도|만|로|께|임)?(?![가-힣])'

/** 이름 뒤에 바로 붙는 서술격조사. "김택동입니다" */
const COPULA = '(?=입니다|이며|이고|이라|임)'

/** "이정숙 님", "홍길동님" 처럼 뒤에 높임말만 오는 것도 이름의 끝이다. */
const HONORIFIC = '(?=[ \\t]*님)'

/**
 * 서식의 칸에 적힌 값은 이름 하나로 끝난다.
 *
 * 대본은 "■ 인성부장 : 반갑습니다…" 처럼 쌍점 뒤에 대사가 이어지는데,
 * 이것이 "보호자: 홍판서" 와 생김새가 같다. 뒤에 말이 이어지면
 * 이름이 아닌 것으로 본다. 이 조건이 없으면 대본의 대사가 통째로 지워진다.
 */
const VALUE_END = '(?=[ \\t]*(?:$|[,、·/|()\\[\\]]|☎|\\d{2,4}-\\d)|[ \\t]{2,})'

/**
 * 우리나라에서 흔한 성(姓).
 *
 * 표지 뒤에 오는 두세 글자를 다 이름으로 보면 "위원: 재발 방지…" 의
 * '재발' 까지 이름이 된다. 첫 글자가 성이 아니면 이름으로 보지 않는 것만으로
 * 헛짚기가 크게 줄어든다.
 */
const SURNAMES = new Set(
  ('김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구' +
    '나민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁' +
    '국어은편용예봉사부가복태계').split('')
)

/** 사람 이름처럼 생겼지만 이름이 아닌 말 */
const NOT_NAMES = new Set([
  // 사람 정보의 칸 이름 (3.9.15~) — '보호자 연락처' 의 '연락처' 는 연 씨가 아니다
  ...'연락 연락처 연락망 주소 주소지 전화 전화번 성명 성별 이메일 계좌 계좌번 인적 현주소 주민 소속 직위 직책 나이 연령 국적 반번호'.split(' '),
  // '인원 학생', '신청서 학생' 처럼 학생 · 교사 앞에 오는 말
  ...'인원 도장 민원 안내문 이동 임명 여부 신청서 설문 전입 전출 정보 상태 주장 반응 사진 하교 등교 강사 한명 전원 공지 원서 우대 선발 배정 배치 장학금 수상 이력 경력 남학생 고충 제보 문의 표창 석식 변경 명의 유무 정원 경비 방과후 위치 요구 번호 전화번호 생년월일 계좌번호 동의서'.split(' '),
  // 성으로 시작해 이름처럼 보이는 흔한 낱말
  '오늘',
  '나이스',
  '방지',
  '정리',
  '조사',
  '강화',
  '지도',
  '신청',
  '안내',
  '조치',
  '고지',
  '오전',
  '오후',
  '서명',
  '성적',
  '임시',
  '최근',
  '표준',
  '명단',
  '지원',
  '구성',
  '주의',
  '배부',
  '문서',
  '남녀',
  '전체',
  '노력',
  '우수',
  '유의',
  '제출',
  '기타',
  '연수',
  '예방',
  '재발',
  '선정',
  '이상',
  '이하',
  '이후',
  '이전',
  '해당',
  '고등',
  '중학',
  '초등',
  '학생',
  '보호자',
  '학부모',
  '담임',
  '교사',
  '위원',
  '위원장',
  '교장',
  '장학사',
  '연구사',
  '주무관',
  '교감',
  '부장',
  '선생',
  '해당',
  '대상',
  '본인',
  '피해',
  '가해',
  '관련',
  '이상',
  '아래',
  '위와',
  '다음',
  '성명',
  '이름',
  '작성',
  '담당',
  '학년',
  '전체',
  '기타',
  '없음',
  '동일',
  '상기',
  '명부',
  '참석',
  '불참',
  '기록',
  '회의',
  '안건',
  '의결',
  '심의',
  '보고',
  '확인',
  '결과',
  '내용',
  '장소',
  '일시',
  '비고',
  '구분',
  '연번',
  '소속',
  '직위',
  '직급',
  // 회의 대본·진행 절차에 흔히 나오는 말
  '선도',
  '진행',
  '절차',
  '진술',
  '개요',
  '개회',
  '폐회',
  '사안',
  '차례',
  '인사',
  '성원',
  '질의',
  '응답',
  '통보',
  '입장',
  '퇴장',
  '발언',
  '동의',
  '의사',
  '규정',
  '조항',
  '징계',
  '금품',
  '흡연',
  '폭행',
  '폭언',
  '욕설',
  '적발',
  '누계',
  '결석',
  '지각',
  '조퇴',
  '미인',
  '본교',
  '우리',
  '이제',
  '먼저',
  '이것',
  '지금',
  '수고',
  '교육',
  '교무',
  '상담',
  '생활',
  '안전',
  '인성',
  '학교',
  '교실',
  '사건',
  '사항',
  '전달',
  '설명',
  '논의',
  '심사',
  '서면',
  '비밀',
  '유지',
  '의무',
  '변화',
  '갈등',
  '의견',
  '표결',
  '찬성',
  '반대',
  '기권',
  '불복',
  '신고',
  '목격',
  '최후',
  '경위',
  '조사서',
  '현황',
  '추천',
  '방문'
])

/** 이름이라면 이렇게 끝나지 않는다. 부서·기구 이름을 걸러 낸다. */
const NOT_NAME_TAIL = /[회실팀청과별]$/

/** 쉼표 목록에서 이름이 아닌 것: 땅이름·기관·장소 꼴("김해시, 양산시", "본관, 별관") */
const LIST_NOT_NAME_TAIL = /[시군구읍면리도관소부층반]$/

/**
 * 직위나 칸 이름으로 끝나면 이름이 아니다.
 * "교감선생님 / 위원 김미영" 에서 '선생님' 이 이름으로 잡히는 것을 막는다.
 */
const ROLE_TAIL = new RegExp('(?:' + [...ROLE_MARKERS, ...NAME_LABELS].join('|') + ')$')

/**
 * "이상인 학생" 의 '이상인' 처럼, 흔한 말에 어미가 붙어 이름꼴이 된 것.
 * 앞 두 글자가 이름이 아닌 말이고 끝이 어미면 이름으로 보지 않는다.
 * '이상현' 같은 진짜 이름은 끝 글자가 어미가 아니므로 그대로 남는다.
 */
const ENDING = /[은는인한된할이가의도만과와로]$/
function looksLikeWord(name: string): boolean {
  return name.length === 3 && NOT_NAMES.has(name.slice(0, 2)) && ENDING.test(name)
}

/**
 * 움직씨·그림씨의 이음꼴·매김꼴 — "공부하므로 교사", "참여하는 학생" 에서 '하므로', '여하는' 이 이름으로 잡히던 것.
 *
 * 직위가 뒤에 오는 규칙(3)은 앞 경계를 보지 않아 낱말 끝 두세 글자가 잘려 나온다. 성 '하' · '여' 따위로 시작하면
 * 성 검사도 지나친다. 그래서 줄기(하 · 되 · 해 · 있 …) 다음에 씨끝이 오는 꼴이면 이름으로 보지 않는다.
 * 줄기 앞에는 한 글자가 더 붙을 수 있다('여하는', '위하여').
 *
 * 씨끝 하나하나가 진짜 이름의 끝과 겹치지 않게 골랐다 — '하은' · '하준' · '이하늘' · '정하영' · '하서' 는 그대로 이름이다.
 * 그래서 '하' 뒤의 '서' · '지' · '도' 처럼 이름에도 쓰이는 한 글자 끝은 넣지 않았다.
 */
const VERB_FORMS = [
  // 하다 · 되다 · 시키다 · 드리다 — '하므로', '하여', '하며', '하고', '하는', '하기', '하도록', '되므로' …
  new RegExp('^[가-힣]?(?:하|되|시키|드리)(?:므로써?|여(?:서|야|도)?|어(?:서|야|도)?|며|면서?|고자?|는데?|기(?:에|로|도)?|도록|지만|니까|게|던|든지?|려고|려면|러)$'),
  // 해 · 돼 (하여 · 되어 줄임) — '해야', '해서', '해도'
  new RegExp('^[가-힣]?(?:해|돼)(?:서는?|야만?|도|요)$'),
  // 받침 있는 줄기 — '있으며', '없는', '않고', '같은', '받아' (이름에 쓰이지 않는 줄기라 넉넉히)
  new RegExp('^[가-힣]?(?:있|없|않|같|받)(?:으(?:므로|며|면|니까?|나)|어(?:서|야|도)?|아(?:서|야|도)?|고|는데?|기|게|지만?|던|도록|다|음|은)$'),
  // 잡음씨 '이다' · '아니다' — 낱말 전체일 때만 ('이고은' 같은 이름을 건드리지 않게 앞 글자는 붙이지 않는다)
  /^이(?:므로|며|고|면|기|던|지만|니까|라서|라고|라면|어서|어야|었)$/,
  /^아니(?:므로|며|고|면|라|지만)$/
]

/** 이음말로만 쓰이는 낱말 — 성으로 시작해 이름처럼 보인다('함께', '위한', '인해') */
const LINK_WORDS = new Set(['하시고', '하시어', '하시면', '함께', '위한', '위해', '위하여', '인한', '인해', '인하여', '대한', '대해', '관한', '관해', '의한', '의해', '통한', '통해', '하지만', '하므로', '그러므로', '따라서', '그리고', '그러나', '그래서', '또한', '모두', '모든'])

/** 사람 이름에는 쓰이지 않는 글자 — 때매김 씨끝('했', '됐', '겠', '였')이나 '-므로' · '-습니다' 의 한 토막 */
const NEVER_IN_NAME = /[했됐겠였므습셨렸]/

function looksLikeVerb(name: string): boolean {
  return LINK_WORDS.has(name) || NEVER_IN_NAME.test(name.slice(1)) || VERB_FORMS.some((re) => re.test(name))
}

/** 성이 맞는지 따져 본다. 두 글자 성이면 그것으로 갈음한다. */
function looksLikeSurname(name: string): boolean {
  return SURNAMES.has(name[0]) || DOUBLE_SURNAMES.some((s) => name.startsWith(s))
}

/**
 * 글에서 사람 이름으로 보이는 것을 추려 낸다.
 * 확실하지 않으므로 화면에서 사람이 확인하도록 후보만 돌려준다.
 */
export function findNameCandidates(text: string): string[] {
  const tight = TIGHT_MARKERS.join('|')
  const role = ROLE_MARKERS.join('|')
  const all = [...TIGHT_MARKERS, ...ROLE_MARKERS, ...NAME_LABELS].join('|')

  /** 자리가 분명해서 성을 따지지 않아도 되는 것 */
  const sure = new Set<string>()
  /** 성이 맞는지 따져 봐야 하는 것 */
  const maybe = new Set<string>()

  const scan = (re: RegExp, into: Set<string>): void => {
    for (const m of text.matchAll(re)) if (m[1]) into.add(m[1])
  }

  // 1) "1727 홍길동 학생" — 학번이 앞에 붙으면 자리가 분명하다.
  //    귀화 학생처럼 우리 성이 아닌 이름도 여기서 잡힌다.
  scan(new RegExp(`(?:^|[\\s.)])\\d{4,5}\\s+(${NAME})\\s*(?:${tight})${AFTER}`, 'gm'), sure)

  // 2) "홍길동 학생", "김철수군" — 붙여 써도 된다.
  //    앞에 경계를 두어 "일반학생회" 같은 데서 잘려 나오지 않게 한다.
  scan(new RegExp(`(?:^|[\\s,·:：(\\[/])(${NAME})\\s*(?:${tight})${AFTER}`, 'gm'), maybe)

  // 3) "박정민 위원장" — 직위가 뒤에 올 때는 반드시 띄어 쓴 것만
  scan(new RegExp(`(${NAME})\\s+(?:${role})${AFTER}`, 'g'), maybe)

  // "위원 김미영 교무지원부장" — 앞뒤가 모두 직위면 가운데는 이름이다.
  const between = `(?=[ \\t]+[가-힣]{0,4}(?:${role})${AFTER})`

  // 4) "인성부장 김택동입니다", "위원장 홍길동" — 표지가 앞에 올 때.
  //    뒤에 말이 이어지면 이름이 아니라 대사다.
  scan(
    new RegExp(
      `(?:${all})\\s+(${NAME})(?:${COPULA}|${HONORIFIC}|${between}|${VALUE_END})`,
      'gm'
    ),
    maybe
  )

  // 5) "보호자: 홍판서", "성명: 김영수" — 쌍점으로 이어진 칸
  scan(new RegExp(`(?:${all})\\s*[:：]\\s*(${NAME})${VALUE_END}`, 'gm'), maybe)

  // 6) "홍길동 (인)" 처럼 서명란에 적힌 경우
  scan(new RegExp(`(${NAME})\\s*\\(\\s*(?:인|서명)\\s*\\)`, 'g'), maybe)

  // 7) "2학년 3반 15번 홍길동" — 명부나 표에서 학번 뒤에 이름만 오는 경우
  scan(new RegExp(`(?:\\d+\\s*[반번])\\s+(${NAME})(?:${COPULA}|${VALUE_END})`, 'gm'), maybe)

  const usable = (n: string): boolean =>
    !NOT_NAMES.has(n) &&
    !NOT_NAME_TAIL.test(n) &&
    !ROLE_TAIL.test(n) &&
    !looksLikeWord(n) &&
    !looksLikeVerb(n) &&
    !n.includes('○') &&
    !n.includes('*')

  // 8) "정문 3명(홍길동, 김철수, 이영희)" — 쉼표로 늘어놓은 세 글자 이름.
  //    표지가 없으니 하나라도 이름 같지 않으면(성이 아니거나 땅·기관 이름 꼴) 목록 전체를 버린다.
  const listed: string[] = []
  for (const m of text.matchAll(/(?:^|[\s(（:：])([가-힣]{3}(?:\s*[,，·、]\s*[가-힣]{3})+)(?=$|[\s)）.,])/gm)) {
    const names = m[1].split(/\s*[,，·、]\s*/)
    if (names.every((n) => usable(n) && looksLikeSurname(n) && !LIST_NOT_NAME_TAIL.test(n))) listed.push(...names)
  }

  return [
    ...new Set([
      ...[...sure].filter(usable),
      ...[...maybe].filter((n) => usable(n) && looksLikeSurname(n)),
      ...listed
    ])
  ]
}

/**
 * 학번처럼 사람을 곧바로 가리키는 번호를 찾는다.
 *
 * 이름을 가려도 학번이 남으면 명부 한 장으로 누구인지 알 수 있다.
 * 이름과 함께 가명으로 바꿔 보내고, 돌아온 결과에서 되돌린다.
 */
export function findIdNumbers(text: string): string[] {
  const found = new Set<string>()
  const tight = TIGHT_MARKERS.join('|')

  // "3616 이동현 학생" — 이름 앞에 붙은 번호
  const front = new RegExp(`(?:^|[\\s.)])(\\d{4,5})\\s+${NAME}\\s*(?:${tight})${AFTER}`, 'gm')
  for (const m of text.matchAll(front)) found.add(m[1])

  // "학번: 30612"
  for (const m of text.matchAll(/학번\s*[:：]?\s*(\d{4,10})/g)) found.add(m[1])

  return [...found]
}

/* ---------- 싹 가리기 ---------- */

/**
 * 번호·주소 따위를 규칙으로 가린다.
 *
 * 되돌릴 수 없게 아예 ○ 로 덮는다. 형식만 보려는 예시나, 학습용으로
 * AI에 넘길 원문처럼 "누가 누구인지" 가 필요 없는 글에 쓰기 위한 것이다.
 *
 * 헷갈릴 여지가 있는 것(계좌번호·생년월일·주소)은 앞에 칸 이름이 붙어
 * 있을 때만 가린다. 그러지 않으면 공문에 흔한 날짜·금액까지 지워 버린다.
 */
const SCRUB_RULES: { label: string; re: RegExp; to: string }[] = [
  { label: '주민등록번호', re: /\d{6}\s*[-–—]\s*\d{7}/g, to: '○○○○○○-○○○○○○○' },
  { label: '연락처', re: /01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}/g, to: '○○○-○○○○-○○○○' },
  { label: '연락처', re: /0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}/g, to: '○○-○○○-○○○○' },
  { label: '이메일', re: /[\w.+-]+@[\w-]+\.[\w.]+/g, to: '○○○@○○○' },
  // 학년까지 지우면 무슨 문서인지 알 수 없어진다. 반·번호만 가린다.
  { label: '반·번호', re: /(\d\s*학년)\s*\d+\s*반\s*\d+\s*번/g, to: '$1 ○반 ○번' },
  { label: '반·번호', re: /(\d\s*학년)\s*\d+\s*반/g, to: '$1 ○반' },
  { label: '반·번호', re: /(?<![\d가-힣])\d{1,2}\s*반\s*\d{1,2}\s*번/g, to: '○반 ○번' },
  { label: '학번', re: /(학번)(\s*[:：]?\s*)\d{4,10}/g, to: '$1$2○○○○○' },
  // 이름을 가려도 학번이 남으면 명부 한 장으로 누구인지 알 수 있다.
  // "3616 ○○○ 학생" 처럼 이름 앞에 붙은 번호는 함께 가린다.
  {
    label: '학번',
    re: /(?<![\d\-.])\d{4,5}(?=\s+[가-힣○]{2,4}\s*(?:학생|군|양))/g,
    to: '○○○○'
  },
  {
    label: '생년월일',
    re: /(생년월일|생일)(\s*[:：]?\s*)\d{2,4}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*일?\.?/g,
    to: '$1$2○○○○. ○○. ○○.'
  },
  { label: '주소', re: /\d+\s*동\s*\d+\s*호/g, to: '○○동 ○○호' },
  // 이미 가려 둔 줄("주소: ○○○")을 다시 가리지 않도록, 뒤가 ○ 뿐이면 건너뛴다.
  {
    label: '주소',
    re: /(주소|거주지)(\s*[:：]\s*)(?![○\s]*(?:\n|$))[^\n]{4,60}/g,
    to: '$1$2○○○'
  },
  {
    label: '계좌번호',
    re: /(계좌\s*번?호?|예금주)(\s*[:：]?\s*)[가-힣]*\s*\d{2,6}[-\s]\d{2,6}[-\s]\d{1,8}/g,
    to: '$1$2○○○'
  }
]

export function scrubPersonal(text: string): ScrubResult {
  let out = text
  const count = new Map<string, number>()
  const bump = (label: string, n: number): void => {
    if (n > 0) count.set(label, (count.get(label) ?? 0) + n)
  }

  // 이름을 먼저 가린다. 번호를 ○ 로 덮은 뒤에는 "2학년 3반 홍길동" 같은
  // 실마리가 사라져 이름을 찾기 어려워지기 때문이다.
  const names = findNameCandidates(out)
  // 긴 이름부터 바꿔야 '김철' 이 '김철수' 를 깨뜨리지 않는다.
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(nameRe(name), 'g')
    bump('이름', (out.match(re) ?? []).length)
    out = out.replace(re, '○○○')
  }

  for (const rule of SCRUB_RULES) {
    bump(rule.label, (out.match(rule.re) ?? []).length)
    out = out.replace(rule.re, rule.to)
  }

  const order = ['이름', '주민등록번호', '연락처', '이메일', '반·번호', '학번', '생년월일', '주소', '계좌번호']
  const hits = [...count.entries()]
    .map(([label, n]) => ({ label, n }))
    .sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))

  return { text: out, hits }
}

/** 1 → A, 26 → Z, 27 → AA … (예전에는 27명째부터 글자가 깨졌다) */
const letters = (n: number): string => (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26))

/** 이름 목록에 역할별 가명을 붙인다. 같은 역할끼리 A, B, C… Z, AA … */
export function buildAliases(entries: { name: string; role: string }[]): AliasPair[] {
  const seq = new Map<string, number>()
  const out: AliasPair[] = []

  for (const e of entries) {
    const name = e.name.trim()
    if (!name) continue
    if (out.some((p) => p.real === name)) continue

    const role = e.role.trim() || '관계자'
    const n = (seq.get(role) ?? 0) + 1
    seq.set(role, n)
    out.push({ real: name, alias: `${role}${letters(n)}` })
  }
  return out
}

/**
 * 이름을 낱말 첫머리에서만 바꾸도록 묶는다.
 *
 * 뒤는 묶지 않는다. "김택동입니다" 처럼 조사가 붙어도 바꿔야 하기 때문이다.
 * 앞을 묶지 않으면 잘못 잡힌 두 글자가 "학생선도위원회" 한가운데를 파먹는다.
 */
function nameRe(name: string): string {
  // 학번 같은 번호는 더 긴 번호의 한 토막일 때 건드리면 안 된다.
  if (/^\d+$/.test(name)) return '(?<!\\d)' + escapeRe(name) + '(?!\\d)'
  return '(?<![가-힣])' + escapeRe(name)
}

/** 정규식에 쓰일 수 있는 글자를 막아 준다. */
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 실명 → 가명. 긴 이름부터 바꿔야 "김철" 이 "김철수" 를 깨뜨리지 않는다.
 * 번호류는 규칙으로 함께 지운다.
 */
export function maskText(text: string, pairs: AliasPair[]): string {
  let out = text

  const ordered = [...pairs].sort((a, b) => b.real.length - a.real.length)
  for (const p of ordered) {
    if (!p.real) continue
    out = out.replace(new RegExp(nameRe(p.real), 'g'), p.alias)
  }

  for (const rule of AUTO_RULES) out = out.replace(rule.re, rule.to)
  return out
}

/** 가명 → 실명. 화면에 보여 줄 때만 되돌린다. */
export function unmaskText(text: string, pairs: AliasPair[]): string {
  const back = new Map<string, string>()
  for (const p of pairs) if (p.alias && !back.has(p.alias)) back.set(p.alias, p.real)
  return restore(text, back)
}

/**
 * 가린 뒤에도 실명이 남아 있는지 되짚어 본다.
 * 하나라도 남으면 화면에서 경고를 띄운다.
 */
export function leakCheck(masked: string, pairs: AliasPair[]): string[] {
  return pairs.filter((p) => p.real && masked.includes(p.real)).map((p) => p.real)
}

/**
 * 가린 뒤에도 남은 실명을 낱말 경계와 상관없이 모두 가명으로 바꾼다.
 *
 * maskText 는 낱말 첫머리에서만 바꾸므로, 이름으로 잡힌 말이 낱말 속에 들어 있으면
 * ('하므로' 를 이름으로 잡았는데 글에는 '공부하므로') 그대로 남아 leakCheck 에 걸린다.
 * 예전에는 그때 아예 보내지 않았지만, 이제는 이것으로 마저 가리고 보낸다 — 실명은 AI 로 가지 않고,
 * 돌아온 답은 unmaskText 가 가명을 실명으로 되돌리므로 '공부하므로' 도 제자리로 돌아온다.
 * forced 는 이렇게 억지로 가린 말 — 화면에서 "이름으로 보고 가린 말" 로 알린다.
 */
export function forceMask(text: string, pairs: AliasPair[]): { text: string; forced: string[] } {
  const forced = leakCheck(text, pairs)
  if (!forced.length) return { text, forced }
  let out = text
  const left = new Set(forced)
  for (const p of [...pairs].sort((a, b) => b.real.length - a.real.length)) {
    if (!p.real || !left.has(p.real)) continue
    out = out.split(p.real).join(p.alias)
  }
  return { text: out, forced }
}

/** 가명으로 바꾸고, 그래도 남은 실명은 forceMask 로 마저 가린다. 억지로 가린 말은 forced 에 모은다. */
export function maskStrict(text: string, pairs: AliasPair[], forced?: Set<string>): string {
  const r = forceMask(maskText(text, pairs), pairs)
  if (forced) r.forced.forEach((n) => forced.add(n))
  return r.text
}

/* ---------- 공통 가명처리 (3.9.15~) ---------- */

/**
 * 모든 글 경로가 함께 쓰는 되돌릴 수 있는 가명처리.
 *
 *  - 찾는 차례: 앱의 명단(roster) · 사용자가 더한 말(more) → 번호 · 주소 규칙 → 이름 규칙 → 보조 탐지(addFound)
 *  - 같은 값은 늘 같은 가명('학생1', '연락처1'). 대응표는 이 객체 안(메모리)에만 있다
 *  - 글에 본디 '학생1' 이 있으면 그 번호는 쓰지 않는다. 이미 쓴 번호면 그 말도 다른 가명으로 바꿔 되돌릴 때 섞이지 않게 한다
 *  - 주민등록번호는 확실할 때만 지운다(되돌리지 않는다). 그래 보이기만 하면 되돌릴 수 있는 '번호1' 로
 */

export type VeilKind = '이름' | '번호' | '학번' | '연락처' | '이메일' | '주소' | '계좌' | '생일' | '더한 말' | '그대로'

export interface VeilEntry extends AliasPair {
  kind: VeilKind
  /** 명단 · 더한 말 · 미리 정한 가명 — 낱말 속에 들어 있어도 가린다 */
  force: boolean
  /** 성을 뺀 이름('지우') — 사람을 부르는 말이 뒤에 올 때만 */
  given?: 'strong' | 'weak'
}

export interface VeilOptions {
  /** 앱의 명단 — 이름과 가명의 머리말 */
  roster?: { name: string; role: string }[]
  /** 더 가릴 말 */
  more?: string[]
  /** 가리지 않을 말 */
  keep?: string[]
  /** 미리 정한 가명 (문서 만들기의 '학생A' · 메신저의 '학생7') */
  base?: AliasPair[]
  /** 이름을 규칙으로 찾을지 (기본 찾는다). 끄면 명단 · 더한 말 · 번호만 */
  names?: boolean
  /** 낱말 속에 든 명단 이름까지 바꿀지 (기본 바꾼다). 끄면 남은 이름은 leaks 로 알린다 */
  force?: boolean
}

/** 탭 · 줄바꿈 너머는 다른 칸이다 — 잇지 않는다 */
const RRN = /(?<!\d)(\d{6})( ?)[-–—] ?([1-8])\d{6}(?!\d)/g
const RRN_GONE = '(주민등록번호 삭제)'
/** 뒤에 세는 말이 오면 번호가 아니라 수다 ('1500000원') */
const NOT_UNIT = '(?![ \\t]?(?:천|만|억)?(?:원|개|명|건|부|회|점|매|권|장|대|톤|kg|g|%)(?![가-힣]{2}))'
/** '주민등록번호: 010506 4123456' — 표지 바로 뒤의 것만 지운다. 표지와 번호 사이에는 괄호 설명 · 이름 하나까지 */
const RRN_LABELLED = new RegExp(
  '((?:주민(?:[ \\t]?등록)?|외국인[ \\t]?등록)[ \\t]?번호(?:[ \\t]*\\([^()\\n]{0,12}\\))?[^\\d가-힣A-Za-z]{0,6}(?:(?:은|는)[ \\t]|[가-힣]{2,4}[ \\t:]+)?[ \\t"(]{0,3})\\d{6} {0,2}[1-8]\\d{6}(?![\\d]|-\\d)' + NOT_UNIT,
  'g'
)
const RRN_HEAD = /^["* \t]*(?:주민(?:\s?등록)?|외국인\s?등록)\s?번호["* \t]*(?:\([^()]*\))?["* \t]*$/
/** 붙여 적은 열세 자리 — 앞이 날짜이고 일곱째가 1~8 이면 주민등록번호일 수 있다 */
const RRN_BARE = new RegExp('(?<![\\d-])\\d{6}[1-8]\\d{6}(?![\\d]|-\\d)' + NOT_UNIT, 'g')
/** 같은 줄 앞쪽에 이 말이 있으면 계좌 */
const ACCOUNT_BEFORE = /(?:계좌|입금|예금주|은행|농협|수협|신협|금고|우체국|뱅크)[^\n\d]{0,30}$/
/** 이 말 뒤의 열세 자리는 물건 · 문서의 번호다 */
const NOT_RRN_BEFORE = /(?:(?:문서|접수|관리|물품|사업자|법인|승인|주문|송장|생산|품목|자산|도서|시리얼)\s*(?:등록\s*)?번호|바코드|ISBN)[^\n\d]{0,10}$/

/** 앞 여섯 자리가 진짜 태어난 날일 수 있나. code 는 일곱째 숫자(성별 · 세기) */
function bornOn(six: string, code: string): boolean {
  const mo = Number(six.slice(2, 4)) - 1
  const day = new Date(('3478'.includes(code) ? 2000 : 1900) + Number(six.slice(0, 2)), mo, Number(six.slice(4)))
  return day.getMonth() === mo && day.getDate() === Number(six.slice(4)) && day.getTime() <= Date.now()
}

/** 표에서 '주민등록번호' 칸 아래의 것 — 다른 칸은 건드리지 않는다 */
function dropRrnCells(text: string): string {
  let sep = ''
  let at = -1
  return text
    .split('\n')
    .map((line) => {
      const s = line.includes('\t') ? '\t' : line.includes('|') ? '|' : ','
      const head = line.split(s).findIndex((c) => RRN_HEAD.test(c.replace(/\r$/, '')))
      if (head >= 0) {
        sep = s
        at = head
        return line
      }
      if (at < 0) return line
      const cells = line.split(sep)
      if (!line.trim() || cells.length <= at) {
        at = -1
        return line
      }
      cells[at] = cells[at].replace(/^(["* \t]*)\d{6} ?[1-8]\d{6}(?=["* \t\r]*$)/, `$1${RRN_GONE}`)
      return cells.join(sep)
    })
    .join('\n')
}

/** 확실한 주민등록번호만 지운다 — 붙임표로 적은 것 · 표지 바로 뒤 · 그 이름의 칸 */
function dropRrn(text: string): string {
  let out = text.replace(RRN, (m: string, six: string, gap: string, code: string, at: number) => {
    // 띄어 쓴 줄표는 다른 숫자 둘일 수도 있다
    if (gap && (!bornOn(six, code) || /^[ \t]?(?:천|만|억)?(?:원|개|명|건)/.test(text.slice(at + m.length)))) return m
    return RRN_GONE
  })
  if (/주민|외국인/.test(out)) out = dropRrnCells(out.replace(RRN_LABELLED, `$1${RRN_GONE}`))
  return out
}

/** 이름으로 흔한 두 글자 — 표지가 없어도 '성 + 이것' 이면 이름으로 본다 */
const GIVEN_NAMES = new Set(
  (
    '민준 서준 예준 도윤 시우 주원 하준 지호 지후 준서 준우 현우 도현 지훈 건우 우진 선우 서진 민재 현준 연우 유준 정우 승우 승현 시윤 준혁 은우 지환 승민 지우 유찬 윤우 민성 준영 시후 진우 지원 수현 재윤 시현 동현 수호 태윤 민규 재원 한결 민우 재민 은찬 윤호 시원 민찬 지안 시온 성민 준호 승준 성현 이안 현서 재현 하율 지한 우빈 태민 지성 예성 민호 태현 지율 민혁 서우 성준 은호 규민 정민 준수 지민 윤재 도훈 민기 태훈 재훈 동혁 상현 영호 영수 영철 정훈 성훈 상훈 종수 태호 기현 병철 동욱 재욱 경수 현수 성호 진호 창민 광수 영민 상우 상민 용준 종현 기훈 대현 ' +
    '서연 서윤 민서 서현 하은 하윤 윤서 지유 채원 지윤 은서 수아 다은 예은 수빈 소율 예린 지아 소윤 예원 지현 채은 유진 시은 채윤 윤아 유나 가은 서영 민지 예진 수민 수연 연서 예나 예서 주아 하린 나은 시아 아린 다인 연우 서아 아윤 다연 하연 서은 유빈 수진 지수 은지 혜원 혜진 은영 은주 미경 미영 미숙 영희 영숙 정희 경희 명희 순희 정숙 은정 은경 현주 현정 현숙 민정 민경 민영 윤정 윤경 선영 선미 선희 지영 지혜 지은 지선 지연 소영 소연 소희 수정 수경 희정 희진 혜영 혜정 혜경 보라 보람 아름 다영 다혜 가영 가연 나영 나연 나래 유정 유미 주희 주연 주영 경미 경아 정아 정은 정연 정현 정인 세영 세진 세라 재은 재희 승희 승연 승아 태희 효진 효정 효주 진희 진아 진주 인영 인혜 미진 미선 미정 미란 영미 영주 영란 은혜 은희 성희 성은 상희 상미 채연 채린 태연 아영 아현 도연 도희 규리 가람 하늘 한별 슬기 은비 예지 예슬 윤지 윤희 소정 소현 해인 해진 라희 리나 유리 연주 연희 세은 세희 시연 시영 하영 하진 하나 태양 지형 준형 진영 진욱 진혁 민석 민수 민철 철수 길동 기영 기철 동민 동훈 동건 동우 정호 정수 정식 종민 종훈 창훈 창현 용수 용호 원준 원석 원영 인호 인수 재석 재영 재호 재우 태영 태준 태우 한솔 형준 형석 호준 호진 홍기 희수 희재 찬우 찬호 찬영 승호 승훈 승환 시헌 시훈 윤성 윤석 은성 은준 이준 이현 도영 도경 도훈 대호 대성 대훈 덕수 만수 명수 명호 문수 병수 병호 봉수 상철 상호 상진 석진 석현 성수 성진 성우 세훈 세현 수영 순자 영자 정자 미자 춘자 옥순 말순 광호 광현 국현 권우 근우 근영 남희'
  ).split(' ')
)

/** 이름 꼴이지만 글에 흔한 말 — 성을 뺀 이름으로는 아주 뚜렷할 때만 본다 */
const WORDY_GIVEN = new Set(
  '수정 지원 유지 정보 시기 사실 예정 진행 하나 현재 주의 기대 은혜 지혜 보람 사랑 미래 가을 나라 우리 소리 정원 주연 민주 자유 인성 예지 성실 선정 조정 수상 이상 지수 유정 진주 경주 상호 기간 지우 하늘 주원 지도 정리 고민 이유 정도 대상 연수 공지 주제 시원 아름 한결 보라 연주 주관 진로 안전 태양 나래 유리 이안 지안 시각 사이 가나 아영 이현 장수 경기 전수 가영 재원 민원 세라 수영 도영 원영'.split(
    ' '
  )
)

/** 이름 자리에 쓰이는 글자 — '성 + 두 글자' 를 이름 꼴로 볼지 */
const NAME_SYL = new Set(
  '가강건경계고관광교구국권규근기길나남노누다단담대덕도동두라란람래련령로록루류륜률름리린림마만맑명모무문미민바반별병보복본봉빈빛사산상서석선설섭성세소솔송수숙순슬승시식신아안애양언여연열영예오옥온완용우욱운웅원월유윤율은을음의이익인일임자재전정제조종주준중지진차찬창채천철초춘충치태택평표필하학한해향헌혁현형혜호홍화환효후훈휘흠희흥늘솜결별봄샘'.split(
    ''
  )
)

/** 이름 뒤에 오면 사람이 거의 틀림없는 말 */
const PERSON_TAIL = '(?=에게|한테|께서|이랑(?![가-힣])|님(?![가-힣])|[ \\t]*(?:엄마|아빠|어머니|아버지|할머니|할아버지|어머님|아버님|학부모|보호자|쌤|샘(?![가-힣])))'
const JOSA_END = '(?=(?:은|는|이|가|을|를|과|와|의|도|만|랑)?(?:[^가-힣]|$))'

const surnameOf = (n: string): number => (DOUBLE_SURNAMES.some((s) => n.startsWith(s)) ? 2 : SURNAMES.has(n[0]) ? 1 : 0)

/** 이름 자리에 올 수 있는 세 글자(두 글자 성이면 네 글자)인가 */
function nameShaped(n: string): boolean {
  const k = surnameOf(n)
  const given = n.slice(k)
  return k > 0 && given.length === 2 && [...given].every((c) => NAME_SYL.has(c)) && !NOT_NAMES.has(n) && !NOT_NAMES.has(n.slice(0, 2)) && !NOT_NAMES.has(n.slice(1)) && !NOT_NAME_TAIL.test(n) && !ROLE_TAIL.test(n) && !looksLikeVerb(n)
}

/** 칸 이름 — 아래 · 옆 칸이 사람 이름 */
const NAME_HEAD = /^(?:성명|이름|학생명|학생이름|학생성명|보호자명|보호자성명|담당자|담당교사|교사명|지도교사|예금주|신청인|강사명|성함)$/
const ID_HEAD = /^(?:학번|학생번호)$/
const PHONE_LIKE = /^[\d\s().+-]{8,}$/

/** 표에서 '성명' · '학번' 칸 아래에 적힌 값 (탭 · | · 쉼표, 또는 칸 이름만 늘어놓은 줄) */
function tableCells(text: string): { names: string[]; ids: string[] } {
  const names: string[] = []
  const ids: string[] = []
  const cellsOf = (line: string, sep: string): string[] => {
    const t = sep === '|' ? line.trim().replace(/^\||\|$/g, '') : line
    return t.split(sep === ' ' ? /\s+/ : sep).map((c) => c.replace(/\*\*/g, '').trim())
  }
  let sep = ''
  let nameAt: number[] = []
  let idAt: number[] = []
  let width = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      sep = ''
      continue
    }
    const s = line.includes('\t') ? '\t' : line.includes('|') ? '|' : line.includes(',') ? ',' : ' '
    const head = cellsOf(line, s).map((c) => c.replace(/\s/g, ''))
    const n = head.flatMap((c, i) => (NAME_HEAD.test(c) ? [i] : []))
    const d = head.flatMap((c, i) => (ID_HEAD.test(c) ? [i] : []))
    // 칸 이름이 둘 이상 늘어선 줄만 머리줄로 본다 ("성명 홍길동" 한 줄은 아니다)
    if ((n.length || d.length) && head.length >= 2 && head.every((c) => c.length <= 8 && !/\d{3}/.test(c)) && (s !== ' ' || n.length + d.length >= 2)) {
      sep = s
      nameAt = n
      idAt = d
      width = head.length
      continue
    }
    if (!sep || (sep !== ' ' && s !== sep)) {
      sep = ''
      continue
    }
    const row = cellsOf(line, sep)
    if (sep !== ' ' && row.length < Math.min(width, 2)) continue
    for (const i of nameAt) {
      const v = row[i] ?? ''
      if (/^[가-힣]{2,10}$/.test(v) || /^[A-Z][a-zA-Z'’-]+(?: [A-Z][a-zA-Z'’-]+){0,3}$/.test(v)) names.push(v)
    }
    for (const i of idAt) if (/^\d{4,10}$/.test(row[i] ?? '')) ids.push(row[i])
  }
  return { names, ids }
}

/** 시간표의 교사 칸처럼 이름이 아닌 말도 섞이는 곳에서 이름 꼴인 것만 고른다 */
export const isNameLike = (n: string): boolean => /^[가-힣]{2,4}$/.test(n) && surnameOf(n) > 0 && !notName(n) && !/^(?:강사|미정|공강|시간강사|원어민|전담|전체|기간제|순회|보결|지원)$/.test(n)

const notName = (n: string): boolean => NOT_NAMES.has(n) || NOT_NAME_TAIL.test(n) || ROLE_TAIL.test(n) || looksLikeVerb(n) || /[○*]/.test(n)

/** '○○○ 외 2명' 의 ○○○ 이 사람 이름인가 — '가나고' · '강남구' · '임원단' · '지역민' 은 곳이나 무리다 */
function namedBeforeOthers(n: string): boolean {
  const k = surnameOf(n)
  const given = n.slice(k)
  if (!k || notName(n) || NOT_NAMES.has(n.slice(0, 2))) return false
  if (GIVEN_NAMES.has(given)) return true
  if (REAL_REGION.has(n) || REAL_REGION.has(`${n.slice(0, 2)}시`) || REAL_REGION.has(`${n.slice(0, 2)}군`) || /^(?:경기|강원|전라|경상|제주|한국)/.test(n)) return false
  // 학교 · 행정 구역 · 무리 · 하는 일의 끝 글자
  if (/[고초중대교시군구읍면동단부반과팀회실청원사자관가장생진직객층급]$/.test(n) || /(?:우미|인력|교수|들|[지시도군구국주농어]민)$/.test(n)) return false
  return k === 2 || [...given].every((c) => NAME_SYL.has(c) || c === '감')
}

/** findNameCandidates 가 놓치는 꼴 — 표지 없는 이름, 표의 이름 칸, 외국 이름, 말머리 */
export function findMoreNames(text: string): string[] {
  const out = new Set<string>()
  const full = `(?:(?:${DOUBLE_SURNAMES.join('|')})[가-힣]{2}|[가-힣]{3})`
  // 흔한 이름이 조사 · 문장 부호 앞에 홀로
  for (const m of text.matchAll(new RegExp(`(?<![가-힣])(${full})${JOSA_END}`, 'g'))) {
    const k = surnameOf(m[1])
    if (k && GIVEN_NAMES.has(m[1].slice(k)) && !NOT_NAMES.has(m[1]) && !NOT_NAMES.has(m[1].slice(0, 2))) out.add(m[1])
  }
  // '도경민에게', '차윤서 아버지'
  for (const m of text.matchAll(new RegExp(`(?<![가-힣])(${full})${PERSON_TAIL}`, 'g'))) if (nameShaped(m[1])) out.add(m[1])
  // '강감찬 외 2명' — 사람을 늘어놓고 줄인 꼴. '조리원 외 3명' 같은 일의 이름은 아니다
  for (const m of text.matchAll(new RegExp(`(?<![가-힣])(${full})[ \\t]*외[ \\t]*\\d+[ \\t]*(?:명|인)(?![가-힣])`, 'g'))) {
    if (namedBeforeOthers(m[1])) out.add(m[1])
  }
  // 줄 머리의 '이름:' · 줄 끝의 '이름 드림'
  for (const m of text.matchAll(new RegExp(`^[ \\t\\-·•*]*(${full})[ \\t]*[:：]`, 'gm'))) if (nameShaped(m[1])) out.add(m[1])
  for (const m of text.matchAll(new RegExp(`(?<![가-힣])(${full})[ \\t]+(?:드림|올림|배상)(?![가-힣])`, 'g'))) if (nameShaped(m[1])) out.add(m[1])
  // 이름을 적는 칸 — 우리 성이 아니어도(외국 이름), 세 글자가 넘어도
  for (const m of text.matchAll(/(?:성\s?명|이\s?름|학생명|성함|예금주|보호자)[ \t]*[:：][ \t]*([가-힣]{2,10}|[A-Z][a-zA-Z'’-]+(?: [A-Z][a-zA-Z'’-]+){0,3})(?=[ \t]*(?:$|[,，、·/|()\t]|\d{2,4}-?\d))/gm)) if (!notName(m[1])) out.add(m[1])
  // '홍 길 동' 처럼 띄워 적은 칸
  for (const m of text.matchAll(/(?:성\s?명|이\s?름|학생명|성함)[ \t]*[:：]?[ \t]*([가-힣] [가-힣] [가-힣])(?![가-힣])/g)) if (surnameOf(m[1].replace(/ /g, ''))) out.add(m[1])
  // 로마자 이름 + 학생
  for (const m of text.matchAll(/(?<![A-Za-z])([A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+){1,3})(?=\s*(?:학생|님|군|양)(?![가-힣]{2}))/g)) out.add(m[1])
  for (const n of tableCells(text).names) if (!notName(n)) out.add(n)
  return [...out]
}

/** 되돌릴 수 있는 번호 · 주소 — label 은 가명의 머리말 */
const VALUE_RULES: { kind: VeilKind; role: string; re: RegExp; group?: number }[] = [
  { kind: '이메일', role: '이메일', re: /[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+/g },
  { kind: '계좌', role: '계좌', re: /(?:계좌(?:\s*번호)?|입금처?|[가-힣]{0,4}은행|농협|수협|신협|새마을금고|우체국|카카오뱅크|토스뱅크|케이뱅크)[ \t]*[:：]?[ \t]*(?:[가-힣]{2,6}(?:은행|뱅크|협|금고|국)?[ \t]*)?(\d{2,6}(?:[- ]\d{2,7}){1,3}|\d{10,14})(?![\d-])/g, group: 1 },
  { kind: '연락처', role: '연락처', re: /(?<![\d-])(?:\+82[-.\s]?1[016-9]|01[016-9])[-.\s)]?\s?\d{3,4}[-.\s]?\d{4}(?![\d-])/g },
  { kind: '연락처', role: '연락처', re: /(?<![\d-])\(?0(?:2|[3-7]\d)\)?[-.\s]\s?\d{3,4}[-.\s]\d{4}(?![\d-])/g },
  { kind: '생일', role: '생일', re: /(?:생년월일|생일)[ \t]*[:：]?[ \t]*(?:은|이)?[ \t]*((?:19|20)?\d{2}[ \t]*[.\-/년][ \t]*\d{1,2}[ \t]*[.\-/월][ \t]*\d{1,2}(?:[ \t]*일|\.)?)/g, group: 1 },
  { kind: '생일', role: '생일', re: /(?<!\d)((?:19|20)?\d{2}[ \t]*[.년][ \t]*\d{1,2}[ \t]*[.월][ \t]*\d{1,2}(?:[ \t]*일|\.)?)(?=[ \t]*생(?![가-힣]))/g, group: 1 },
  { kind: '주소', role: '주소', re: /(?:주소|거주지|사는 곳)(?:지)?[ \t]*(?:[:：]|는|은)?[ \t]*((?:[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|도|시)[ \t]+)?[가-힣]+(?:시|군|구)[ \t]+[가-힣0-9][가-힣0-9 \t,()·-]{2,60}?\d+(?:-\d+)?(?:[ \t,]*(?:[가-힣0-9]+동|[가-힣0-9]+층|\d+호|\([가-힣0-9, ]+\)))*)/g, group: 1 },
  { kind: '주소', role: '주소', re: /(?:[가-힣]{1,20}(?:시|도)[ \t]+)?(?:[가-힣]{1,20}(?:시|군|구)[ \t]+)?(?:[가-힣0-9]{1,20}(?:읍|면|동|로|길)[ \t]*(?:\d+(?:-\d+)?(?:번길)?[ \t]*(?:\d+(?:-\d+)?)?[ \t,]*)?)?(?:[가-힣]{2,12}(?:아파트|빌라|맨션|오피스텔)[ \t,]*)?(?:\d+|[가-힣])동[ \t]*\d+호/g },
  { kind: '학번', role: '학번', re: /학번[ \t]*[:：]?[ \t]*(\d{4,10})(?!\d)/g, group: 1 },
  { kind: '학번', role: '학번', re: /(?:\d[ \t]*학년[ \t]*)?(\d{1,2}[ \t]*반[ \t]*\d{1,2}[ \t]*번)(?![가-힣]*길)/g, group: 1 }
]
/** 진짜 시 · 군 · 구 이름 */
const REAL_REGION = new Set(
  [
    ['시', '서울 부산 대구 인천 광주 대전 울산 세종 수원 성남 의정부 안양 부천 광명 평택 동두천 안산 고양 과천 구리 남양주 오산 시흥 군포 의왕 하남 용인 파주 이천 안성 김포 화성 양주 포천 여주 춘천 원주 강릉 동해 태백 속초 삼척 청주 충주 제천 천안 공주 보령 아산 서산 논산 계룡 당진 전주 군산 익산 정읍 남원 김제 목포 여수 순천 나주 광양 포항 경주 김천 안동 구미 영주 영천 상주 문경 경산 창원 진주 통영 사천 김해 밀양 거제 양산 제주 서귀포'],
    ['군', '기장 달성 군위 강화 옹진 울주 연천 가평 양평 홍천 횡성 영월 평창 정선 철원 화천 양구 인제 고성 양양 보은 옥천 영동 증평 진천 괴산 음성 단양 금산 부여 서천 청양 홍성 예산 태안 완주 진안 무주 장수 임실 순창 고창 부안 담양 곡성 구례 고흥 보성 화순 장흥 강진 해남 영암 무안 함평 영광 장성 완도 진도 신안 의성 청송 영양 영덕 청도 고령 성주 칠곡 예천 봉화 울진 울릉 의령 함안 창녕 남해 하동 산청 함양 거창 합천'],
    ['구', '종로 용산 성동 광진 동대문 중랑 성북 강북 도봉 노원 은평 서대문 마포 양천 강서 구로 금천 영등포 동작 관악 서초 강남 송파 강동 중 동 서 남 북 영도 부산진 동래 해운대 사하 금정 연제 수영 사상 수성 달서 미추홀 연수 남동 부평 계양 광산 유성 대덕 장안 권선 팔달 영통 수정 중원 분당 만안 동안 상록 단원 덕양 일산동 일산서 처인 기흥 수지 소사 오정 원미 상당 서원 흥덕 청원 동남 서북 완산 덕진 의창 성산 마산합포 마산회원 진해']
  ].flatMap(([tail, list]) => list.split(' ').map((n) => n + tail))
)
/** 집 이야기를 하는 줄 — 모르는 시 · 군 · 구라도 주소로 본다 */
const HOME_TALK = /자택|거주|가정\s?방문|사는\s?곳|살고|삽니다|사시는|이사|전입|택배|배송/

/**
 * '주소:' 표지가 없는 주소 — 시 · 군 · 구에 바로 이어지는 '길 이름 + 번호', '동 + 번지', '읍 · 면 + 리 + 번지'.
 * '우천시 실내로 1-2' 도 같은 꼴이라 낱말을 빼는 것만으로는 막지 못한다. 그래서 다음 가운데 하나가 있어야 한다:
 * 시 · 도 이름이 앞에 있음, 행정 구역이 두 겹('한빛시 새봄구'), 진짜 시 · 군 · 구 이름, '12번길 3' · '번지', 집 이야기를 하는 줄.
 */
const OPEN_ADDR = new RegExp(
  '(?<![가-힣\\d])((?:[가-힣]{2}(?:특별시|광역시|특별자치시|특별자치도)|경기도|강원도|충청[남북]도|전라[남북]도|경상[남북]도|제주도|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)[ \\t]+)?' +
    '([가-힣]{1,6}[시군구])[ \\t]+(?:([가-힣]{1,6}[군구])[ \\t]+)?(?:([가-힣]{1,6}[읍면])[ \\t]+)?' +
    '(?:([가-힣][가-힣0-9]{0,9}(?:로|길))[ \\t]*(\\d+번?길[ \\t]*)?|([가-힣]{1,5}(?:\\d{0,2}(?:동|리)|\\d가))[ \\t]+(?:산[ \\t]?)?(?=\\d+(?:-\\d+|[ \\t]?번지)))' +
    '\\d{1,5}(?:-\\d{1,4})?(?:[ \\t]?번지)?(?![\\d.:~%]|,\\d|[ \\t]?(?:명|인(?![가-힣])|학년|반(?![가-힣])|번(?!지)|차|월|일|주|개|건|회|위|팀|조|곳|급|부(?![가-힣])|장|쪽|점|분|시(?![가-힣])|년|세(?![가-힣])|원|대(?![가-힣])|배|권|종|단계|시간))' +
    '(?:[ \\t,]*(?:\\([가-힣0-9, ]+\\)|[가-힣]{2,12}(?:아파트|빌라|맨션|오피스텔)|[가-힣0-9]{1,4}동(?![가-힣])|\\d{1,2}층|\\d+호))*',
  'g'
)
const NOT_REGION = /^(?:[가-힣]*(?:우천|비상|필요|결재|사용|참여|참석|발생|운영|신청|제출|작성|위반|결석|등교|하교|이동|변경|종료|시작|차|교)시|실시|다시|일시|즉시|필시|역시|수시|임시|동시|표시|게시|제시|응시|당시|잠시|예시|지시|명시|감시|무시|상시|평시|공시|고시|중시|혹시|몇시|연구|요구|도구|기구|친구|입구|출구|복구|가구|야구|축구|농구|배구|탁구|당구|피구|족구|누구|청구|지구|강구|촉구|추구|탐구|학군|직군|장군|국군|교과군|학년군|[가-힣]+(?:연구|탐구|요구|기구|도구|실시|표시|게시|제시|교과군|학년군))$/
const NOT_TOWN = /^(?:방면|측면|표면|화면|도면|지면|전면|정면|후면|양면|단면|서면|대면|반면|이면|내면|외면|장면|국면|[가-힣]+(?:하면|되면|으면|이면))$/
const NOT_ROAD = /^(?:추가로|버스로|지하철로|택시로|차례로|번갈아로|진로|경로|통로|도로|서로|바로|새로|따로|별로|그대로|스스로|실제로|대체로|주로|으로|[가-힣]*(?:으로|대로|별로|학교로|교실로|회로|부로|순서로|결과로))$/
const NOT_DONG = /(?:활|이|행|운|자|노|공|변|감|작|구|연|협|아|합|수|능|충|소|선|유|진|파|제|출|가|발|기)동$/
/** 누구나 아는 곳 — 공문 바닥글('우 47606 …')과 행사 장소. 집이라고 적혀 있으면 아니다 */
const PUBLIC_PLACE = /(?:우[)\s]*\d{5}[)\s]*|(?:장소|위치|소재지)[^\n]{0,20})$/

/** 표지 없는 주소의 [값, 자리] */
function openAddresses(text: string): { v: string; at: number }[] {
  const out: { v: string; at: number }[] = []
  for (const m of text.matchAll(OPEN_ADDR)) {
    // '해운대로' 처럼 진짜 길 이름도 '대로' 로 끝난다 — 세 글자가 넘으면 길로 본다
    const [, province, region, inner, town, road = '', lane, dong = ''] = m
    if (NOT_REGION.test(region) || (inner && NOT_REGION.test(inner)) || NOT_TOWN.test(town ?? '') || (!province && !REAL_REGION.has(region) && NOT_DONG.test(dong)) || (/리$/.test(dong) && !town) || (road && NOT_ROAD.test(road) && !/[가-힣]{2,}대로$/.test(road)) || /^(?:그대로|이대로|저대로|마음대로|계획대로|순서대로)$/.test(road)) continue
    const end = text.indexOf('\n', m.index)
    const whole = text.slice(text.lastIndexOf('\n', m.index) + 1, end < 0 ? undefined : end)
    if (!(province || inner || town || lane || /번지/.test(m[0]) || REAL_REGION.has(region) || HOME_TALK.test(whole))) continue
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index)
    if (PUBLIC_PLACE.test(line) && !/자택|거주|가정|집/.test(line)) continue
    out.push({ v: m[0].trim(), at: m.index })
  }
  return out
}
/** 공개된 기관 번호 — 이 말 바로 뒤의 일반 전화는 그대로 둔다 */
const PUBLIC_PHONE = /(?:대표\s?(?:전화|번호)?|교무실|행정실|교장실|보건실|도서관|교환|팩스|전송|FAX|Fax|fax|고객센터|콜센터|민원실|교육청|교육지원청|(?:정책|교육|지원|생활|안전|행정|총무|재정|시설|인사|복지|문화|체육)[가-힣]*[과팀])[^\n\d]{0,12}$/

const digits = (s: string): string => s.replace(/\D/g, '').replace(/^82/, '0')

interface Role {
  stem: string
  num: string
}
/** '학생12' → 학생 + 12, '보호자B' → 보호자 + B */
function splitAlias(alias: string): Role | null {
  const m = /^(.*?[^\dA-Z])(\d+|[A-Z]{1,2})$/.exec(alias)
  return m ? { stem: m[1], num: m[2] } : null
}

/** 숫자 뒤에 오면 사람이 아니라 수를 센 것 ('학생 3명') */
const COUNT_TIGHT = /^(?:명|학년|반(?![가-힣]{2})|개월|차시|주차|%|인(?:당|분|용|실|석|조|[ \t]?\d)|(?:부|권|장|개|회|매|대|병|점|벌|팀|조)(?:씩|당))/
const COUNT_LOOSE = /^[ \t]?(?:명|인(?![가-힣])|인(?:당|분|용|실|석|조|[ \t]?\d)|부(?:씩|당|만)|학년|반|번|차|월|일|주|개|건|회|위|팀|조|곳|급|부(?![가-힣])|장|쪽|페이지|호|%|~|-\d|,\d|\.\d|:\d|단계|가지|종|점|분|시|년|세|살|원|대)/

/** 조사 짝 — [받침 있을 때, 없을 때] */
const JOSA: [string, string][] = [
  ['이라고', '라고'],
  ['이라는', '라는'],
  ['이에요', '예요'],
  ['으로', '로'],
  ['이랑', '랑'],
  ['은', '는'],
  ['이', '가'],
  ['을', '를'],
  ['과', '와']
]
const JOSA_RE = /^(\*{0,2}|['"’”)」』]?)(이라고|라고|이라는|라는|이에요|예요|으로|로|이랑|랑|은|는|이|가|을|를|과|와)(?=$|[^가-힣]|(?:부터|서|써|의|는|도|만)(?![가-힣]))/

/** 끝소리 — 0 없음 · 1 있음 · 2 ㄹ. 한글 · 숫자로 끝나지 않으면 null(조사를 그대로 둔다) */
function endSound(s: string): 0 | 1 | 2 | null {
  const c = s[s.length - 1] ?? ''
  if (/\d/.test(c)) return ([1, 2, 0, 1, 0, 0, 1, 2, 2, 0] as const)[Number(c)]
  const n = c.charCodeAt(0) - 0xac00
  if (n < 0 || n > 11171) return null
  const t = n % 28
  return t === 0 ? 0 : t === 8 ? 2 : 1
}

function fixJosa(josa: string, real: string): string {
  const end = endSound(real)
  const pair = JOSA.find((p) => p[0] === josa || p[1] === josa)
  if (end === null || !pair) return josa
  if (pair[0] === '으로') return end === 1 ? '으로' : '로'
  return end ? pair[0] : pair[1]
}

/** 가명 → 원래 값. 띄어 쓴 가명('학생 1') · 굵게 한 가명 · 조사까지 맞춘다 */
function restore(text: string, back: Map<string, string>): string {
  if (!back.size || !text) return text
  const plain: string[] = []
  const stems = new Set<string>()
  for (const a of back.keys()) {
    const r = splitAlias(a)
    if (r) stems.add(r.stem)
    else plain.push(a)
  }
  const byLen = (a: string, b: string): number => b.length - a.length
  const stemRe = [...stems].sort(byLen).map(escapeRe).join('|')
  const parts = [...plain.sort(byLen).map(escapeRe), ...(stemRe ? [`(${stemRe})([ \\t]?\\*{0,2}[ \\t]?|[-_])([0-9０-９]+|[A-Z]{1,2}(?![A-Za-z]))`] : [])]
  const re = new RegExp(parts.join('|'), 'g')
  let out = ''
  let at = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let real: string | undefined
    let end = m.index + m[0].length
    if (!m[1]) real = back.get(m[0])
    else {
      const num = m[3].replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10))
      const after = text.slice(end, end + 8)
      const loose = m[2] !== ''
      const counted = /\d/.test(num) && (loose ? COUNT_LOOSE.test(after) : COUNT_TIGHT.test(after))
      if (!counted && !(loose && /[가-힣]/.test(text[m.index - 1] ?? ''))) real = back.get(m[1] + num)
      // '학생**1**' 의 닫는 표시
      if (real !== undefined && m[2].includes('**') && text.startsWith('**', end)) end += 2
    }
    if (real === undefined) continue
    out += text.slice(at, m.index) + real
    at = end
    const j = JOSA_RE.exec(text.slice(end, end + 10))
    if (j) {
      out += j[1] + fixJosa(j[2], real)
      at = end + j[0].length
    }
    re.lastIndex = at
  }
  return out + text.slice(at)
}

export class Veil {
  private entries: VeilEntry[] = []
  private byReal = new Map<string, VeilEntry>()
  private back = new Map<string, string>()
  private seq = new Map<string, number>()
  private taken = new Set<string>()
  private keep: Set<string>
  private roster: Map<string, string>
  private rosterRe: RegExp | null = null
  private re: RegExp | null = null
  private opt: VeilOptions
  /** 낱말 속에 들어 있어 억지로 가린 말 */
  readonly forced = new Set<string>()
  /** 가린 뒤에도 남은 명단 이름 — 비어 있지 않으면 보내지 않는다 */
  readonly leaks = new Set<string>()
  /** 가린 곳의 수 (값마다) */
  readonly hits = new Map<string, number>()

  constructor(opt: VeilOptions = {}) {
    this.opt = opt
    this.keep = new Set((opt.keep ?? []).map((k) => k.trim()).filter(Boolean))
    this.roster = new Map()
    for (const r of opt.roster ?? []) {
      const n = r.name.trim()
      if (n.length >= 2 && !this.keep.has(n) && !this.roster.has(n)) this.roster.set(n, r.role)
    }
    this.setRoster()
    for (const p of opt.base ?? []) if (!this.keep.has(p.real.trim())) this.put(p.real.trim(), p.alias, '이름', true)
    this.addMore(opt.more ?? [])
  }

  private setRoster(): void {
    const names = [...this.roster.keys()].sort((a, b) => b.length - a.length)
    this.rosterRe = names.length ? new RegExp(names.map(escapeRe).join('|'), 'g') : null
  }

  /** 명단 · 더 가릴 말 · 가리지 않을 말이 바뀌었을 때 — 이미 붙인 가명은 그대로 둔다 */
  update(opt: Pick<VeilOptions, 'roster' | 'more' | 'keep'>): void {
    this.keep = new Set((opt.keep ?? []).map((k) => k.trim()).filter(Boolean))
    for (const r of opt.roster ?? []) {
      const n = r.name.trim()
      if (n.length >= 2 && !this.roster.has(n)) this.roster.set(n, r.role)
    }
    for (const k of this.keep) this.roster.delete(k)
    // 그 말에서 나온 것(성을 뺀 '지훈' · 띄어 쓴 '김 지훈')도 함께 뺀다.
    // 번호는 taken · back 에 남겨 다시 쓰지 않는다 — 받는 중인 답의 가명이 다른 사람으로 되돌아가지 않게
    const gone = new Set(this.entries.filter((e) => this.keep.has(e.real) && e.kind !== '그대로' && !e.given).map((e) => e.alias))
    this.entries = this.entries.filter((e) => e.kind === '그대로' || (!this.keep.has(e.real) && !this.keep.has(e.real.replace(/ /g, '')) && !gone.has(e.alias)))
    this.byReal = new Map(this.entries.map((e) => [e.real, e]))
    this.re = null
    this.setRoster()
    this.addMore(opt.more ?? [])
  }

  private addMore(words: string[]): void {
    for (const raw of words) {
      const w = raw.trim()
      if (w.length < 2 || /["\\\n]/.test(w) || this.keep.has(w)) continue
      const old = this.byReal.get(w)
      if (old) {
        old.force = true
        continue
      }
      const name = /^[가-힣]{2,4}$/.test(w) && surnameOf(w) > 0
      this.put(w, this.next(name ? '사람' : '가린말'), name ? '이름' : '더한 말', true)
    }
  }

  private put(real: string, alias: string, kind: VeilKind, force: boolean, given?: 'strong' | 'weak'): void {
    if (!real || !alias || this.byReal.has(real)) return
    const e: VeilEntry = { real, alias, kind, force, ...(given ? { given } : {}) }
    this.entries.push(e)
    this.byReal.set(real, e)
    this.taken.add(alias)
    if (!this.back.has(alias)) this.back.set(alias, real)
    this.re = null
  }

  /** 아직 아무도 쓰지 않은 다음 번호 */
  private next(stem: string): string {
    let n = this.seq.get(stem) ?? 0
    do n++
    while (this.taken.has(stem + n))
    this.seq.set(stem, n)
    return stem + n
  }

  /** 글에 본디 있는 '학생1' — 아직 안 쓴 번호면 비워 두고, 이미 쓴 번호면 그 말도 가명으로 바꾼다 */
  reserve(text: string): void {
    const stems = new Set(['학생', '사람', '선생님', '번호', '학번', '연락처', '이메일', '주소', '계좌', '생일', '가린말'])
    for (const a of this.taken) {
      const r = splitAlias(a)
      if (r) stems.add(r.stem)
    }
    const re = new RegExp(`(${[...stems].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})([ \\t]?)(\\d+|[A-Z]{1,2}(?![A-Za-z]))`, 'g')
    for (const m of text.matchAll(re)) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 8)
      if (/\d/.test(m[3]) && (m[2] ? COUNT_LOOSE : COUNT_TIGHT).test(after)) continue
      const alias = m[1] + m[3]
      if (this.back.has(alias)) {
        if (!this.byReal.has(m[0])) this.put(m[0], this.next(m[1]), '그대로', true)
      }
      else this.taken.add(alias)
    }
  }

  private skip(v: string): boolean {
    if (this.keep.has(v)) return true
    // '한빛중학교' 를 두면 '한빛중' 같은 토막도 이름이 아니다
    for (const k of this.keep) if (k.length > v.length && k.startsWith(v)) return true
    return false
  }

  /** 이름 하나를 가명에 올린다 */
  private addName(name: string): void {
    const bare = name.replace(/ /g, '')
    if (this.byReal.has(name) || this.skip(name) || this.skip(bare) || /["\\\n]/.test(name)) return
    const same = bare !== name ? this.byReal.get(bare) : undefined
    const role = this.roster.get(name) ?? this.roster.get(bare)
    this.put(name, same?.alias ?? this.next(role ?? '사람'), '이름', !!role)
    // 성을 빼고 부른 이름 — 이름 끝이 같은 사람이 둘이면 누구인지 모르니 두지 않는다
    if (!/^[가-힣]{3,4}$/.test(bare) || !surnameOf(bare)) return
    const given = bare.slice(surnameOf(bare))
    if (given.length !== 2 || this.skip(given)) return
    const twins = new Set([...this.roster.keys(), ...this.entries.filter((e) => e.kind === '이름').map((e) => e.real.replace(/ /g, ''))].filter((n) => n.length > 2 && n !== bare && n.endsWith(given)))
    if (twins.size) {
      const old = this.byReal.get(given)
      if (old?.given) {
        this.entries = this.entries.filter((e) => e !== old)
        this.byReal.delete(given)
        this.re = null
      }
      return
    }
    this.put(given, this.byReal.get(name)!.alias, '이름', false, WORDY_GIVEN.has(given) ? 'weak' : 'strong')
  }

  /** 보조 탐지가 찾은 이름 — 이름 꼴이 아닌 것은 버린다 */
  addFound(names: string[]): void {
    for (const raw of names) {
      const n = raw.trim()
      if (!/^[가-힣]{3,8}$/.test(n) || notName(n) || NOT_NAMES.has(n.slice(0, 2))) continue
      // 조사까지 물고 온 토막('예준이', '교훈은')
      if (n.length === 3 && /[은는이가을를의도]$/.test(n) && !nameShaped(n)) continue
      this.addName(n)
    }
  }

  /** 글에서 가릴 것을 찾아 가명을 붙인다 */
  learn(text: string): void {
    if (!text) return
    this.reserve(text)
    if (this.rosterRe) for (const m of text.match(this.rosterRe) ?? []) this.addName(m)
    // '김민준' 이 명단에 있으면 '민준이가' · '김 민 준' 도
    for (const n of this.roster.keys()) {
      if (n.length < 3 || this.byReal.has(n)) continue
      const given = n.slice(surnameOf(n) || 1)
      if (given.length === 2 && new RegExp(givenRe(given, WORDY_GIVEN.has(given))).test(text)) this.addName(n)
    }
    for (const m of text.matchAll(/(?<![가-힣])[가-힣](?: [가-힣]){1,3}(?![가-힣])|(?<![가-힣])[가-힣] [가-힣]{2}(?=[ \t]*(?:학생|선생|\(|$))/gm)) if (this.roster.has(m[0].replace(/ /g, ''))) this.addName(m[0])
    for (const rule of VALUE_RULES) {
      for (const m of text.matchAll(rule.re)) {
        const v = (rule.group ? m[rule.group] : m[0]).trim()
        if (!v || this.byReal.has(v) || this.skip(v)) continue
        if (rule.kind === '연락처') {
          const d = digits(v)
          if ([...this.keep].some((k) => PHONE_LIKE.test(k) && digits(k) === d)) continue
          if (!/^01/.test(d) && PUBLIC_PHONE.test(text.slice(Math.max(0, m.index - 24), m.index))) continue
          const same = this.entries.find((e) => e.kind === '연락처' && digits(e.real) === d)
          this.put(v, same?.alias ?? this.next(rule.role), rule.kind, false)
        } else if (rule.kind === '주소' && [...this.keep].some((k) => k.length > 8 && (k.includes(v) || v.includes(k)))) continue
        else this.put(v, this.next(rule.role), rule.kind, false)
      }
    }
    // 주민등록번호 같지만 표지가 없는 열세 자리 — 지우면 자료가 상하므로 되돌릴 수 있게
    const rest = dropRrn(text)
    for (const m of rest.matchAll(RRN_BARE)) {
      const before = rest.slice(Math.max(0, m.index - 40), m.index)
      if (this.byReal.has(m[0]) || this.skip(m[0]) || !bornOn(m[0].slice(0, 6), m[0][6])) continue
      if (ACCOUNT_BEFORE.test(before)) this.put(m[0], this.next('계좌'), '계좌', false)
      else if (!NOT_RRN_BEFORE.test(before)) this.put(m[0], this.next('번호'), '번호', false)
    }
    for (const { v } of openAddresses(text)) {
      if (this.byReal.has(v) || this.skip(v)) continue
      // 표지가 있어 이미 가린 주소의 토막 · 학교처럼 공개된 주소
      if (this.entries.some((e) => e.kind === '주소' && e.real.includes(v)) || [...this.keep].some((k) => k.length > 8 && (k.includes(v) || v.includes(k)))) continue
      this.put(v, this.next('주소'), '주소', false)
    }
    for (const n of [...findIdNumbers(text), ...tableCells(text).ids]) if (!this.byReal.has(n) && !this.skip(n)) this.put(n, this.next('학번'), '학번', false)
    if (this.opt.names !== false) for (const n of [...findNameCandidates(text), ...findMoreNames(text)]) this.addName(n)
  }

  private regexp(): RegExp | null {
    if (this.re || !this.entries.length) return this.re
    const force = this.opt.force !== false
    const src = [...this.entries]
      .sort((a, b) => b.real.length - a.real.length)
      .map((e) => {
        if (e.given) return givenRe(e.real, e.given === 'weak')
        if (/^\d+$/.test(e.real)) return `(?<!\\d)${escapeRe(e.real)}(?!\\d)`
        if (e.kind === '그대로') return `${escapeRe(e.real)}(?![\\dA-Za-z])`
        return e.force && force ? escapeRe(e.real) : nameRe(e.real)
      })
    this.re = new RegExp(src.join('|'), 'g')
    return this.re
  }

  /** 이미 아는 것만 바꾼다 (찾지는 않는다). AI 가 쓴 글 · 다 짠 지시문처럼 가명이 섞인 글에 쓴다 */
  apply(text: string): string {
    let out = dropRrn(text)
    const re = this.regexp()
    if (re) {
      out = out.replace(re, (m: string, ...rest: unknown[]) => {
        const e = this.byReal.get(m)
        if (!e) return m
        const str = rest[rest.length - 1] as string
        const at = rest[rest.length - 2] as number
        this.hits.set(m, (this.hits.get(m) ?? 0) + 1)
        if (e.force && /[가-힣]/.test(m[0]) && /[가-힣]/.test(str[at - 1] ?? '')) this.forced.add(m)
        // 뒤에 숫자 · 세는 말이 바로 붙으면 번호가 헷갈리지 않게 띄운다
        const after = str.slice(at + m.length, at + m.length + 8)
        return /^\d/.test(after) || COUNT_TIGHT.test(after) ? `${e.alias} ` : e.alias
      })
    }
    for (const n of this.leftIn(out)) this.leaks.add(n)
    return out
  }

  /** 찾아서 바꾼다 */
  mask(text: string): string {
    if (!text) return text
    this.learn(text)
    return this.apply(text)
  }

  /** 가린 글에 남은 명단 이름 · 더 가릴 말 */
  leftIn(masked: string): string[] {
    const out = new Set<string>()
    if (this.rosterRe) for (const m of masked.match(this.rosterRe) ?? []) out.add(m)
    for (const e of this.entries) if (e.force && e.kind !== '그대로' && !this.keep.has(e.real) && masked.includes(e.real)) out.add(e.real)
    return [...out]
  }

  unmask(text: string): string {
    return restore(text, this.back)
  }

  /** 받는 중인 글 — 아직 끝나지 않았을 수 있는 가명 토막은 다음에 보여 준다 */
  stream(full: string): string {
    const stems = [...new Set([...this.back.keys()].map((a) => splitAlias(a)?.stem ?? a))]
    if (!stems.length) return full
    const tail = full.slice(-24)
    let cut = tail.length
    const whole = new RegExp(`(?:${stems.map(escapeRe).join('|')})(?:[ \\t]?\\*{0,2}[ \\t]?|[-_])(?:[0-9０-９]+|[A-Z]{0,2})\\*{0,2}[가-힣]{0,3}$`).exec(tail)
    if (whole) cut = whole.index
    for (const s of stems) for (let k = Math.min(s.length - 1, tail.length); k > 0; k--) if (tail.endsWith(s.slice(0, k))) cut = Math.min(cut, tail.length - k)
    return this.unmask(full.slice(0, full.length - tail.length + cut))
  }

  /** 파싱한 답(JSON)의 글자 칸마다 되돌린다. 칸 이름은 그대로 둔다 */
  unmaskDeep<T>(v: T): T {
    if (typeof v === 'string') return this.unmask(v) as T
    if (Array.isArray(v)) return v.map((x) => this.unmaskDeep(x)) as T
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.unmaskDeep(x)])) as T
    return v
  }

  /** 가명 표 — 실제로 글에 나온 것만 */
  pairs(): AliasPair[] {
    return this.entries.filter((e) => !e.given).map((e) => ({ real: e.real, alias: e.alias }))
  }

  /** 화면에 보일 목록 — 무엇을 몇 곳 가렸는지 */
  list(): { kind: VeilKind; real: string; alias: string; n: number }[] {
    return this.entries.filter((e) => e.kind !== '그대로' && this.hits.get(e.real)).map((e) => ({ kind: e.kind, real: e.real, alias: e.alias, n: this.hits.get(e.real)! }))
  }

  /** '이름 3 · 연락처 1' */
  summary(): string {
    const by = new Map<string, Set<string>>()
    for (const e of this.list()) by.set(e.kind, (by.get(e.kind) ?? new Set()).add(e.alias))
    return [...by].map(([k, v]) => `${k} ${v.size}`).join(' · ')
  }

  leakText(): string {
    return `가린 뒤에도 명단의 이름이 남아 보내지 않았습니다(${[...this.leaks].slice(0, 3).join(', ')}). 이름 앞뒤를 띄어 쓰거나 그 말을 지우고 다시 해 주세요.`
  }
}

/** 성을 뺀 이름이 사람을 가리킬 때 — 글에 흔한 말(weak)이면 아주 뚜렷한 꼴만 */
function givenRe(given: string, weak: boolean): string {
  const strong = '에게|한테|이가|이는|이도|이를|이랑|이네|이와|이의|이에게|이한테|[ \\t]?(?:엄마|아빠|어머니|아버지|어머님|아버님)'
  const open = endSound(given) === 0 && !weak ? '|(?:가|는|를|랑|네|도|와)(?![가-힣])' : ''
  return `(?<![가-힣])${escapeRe(given)}(?=${strong}${open})`
}

/** AI 에게 가명을 어떻게 다룰지 알리는 말 */
export const VEIL_NOTE =
  '개인정보 보호를 위해 프로그램이 이름 · 연락처 등을 "사람1", "학생2", "연락처1" 같은 가명으로 바꿔 보냈습니다. 가명은 띄우거나 줄이지 말고 글자 그대로 쓰세요. 프로그램이 답을 받은 뒤 원래 값으로 되돌리므로, 가려져 있다고 말하거나 원래 값을 짐작하거나 물을 필요가 없습니다. 인터넷을 찾을 때 가명을 검색어에 넣지 마세요.'
