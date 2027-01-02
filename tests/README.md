# 시험 (tests/)

창을 띄우지 않고, 빌드한 메인(`out/main/index.js`)의 IPC 처리기를 바로 불러 시험합니다.
`hook.cjs` 가 `electron` 을 가짜로 바꿔 끼우고, 자료 폴더는 임시 폴더를 씁니다(실제 DB · 키를 건드리지 않음).
화면으로 보낸 소식(webContents.send — 받는 중 글 · 진행 표시)은 `global.__it.calls.sent` 에 모입니다.
바깥 요청(Gemini · GitHub)은 시험마다 `global.fetch` 를 가로채 가짜로 답합니다 — **진짜 API 키를 쓰지 않습니다.**
`tsload.cjs` 는 `shared/*.ts` 를 빌드 없이 읽는 도우미입니다.

```bash
npm run build
node -r ./tests/hook.cjs ./tests/run_ocr.cjs       # 스캔 문서 → 엑셀 (OCR)
node -r ./tests/hook.cjs ./tests/run_vertex.cjs    # Gemini 를 Google Cloud(Vertex AI)로 — 서비스 계정 · Express
node tests/t_gianmun.cjs                           # 받은 공문으로 기안문 — 근거 뽑기 · 지시 · 글 다듬기 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_gianmun.cjs   # 기안문 초안(가림 확인) · 한글(.hwpx) 저장
node tests/t_pumui.cjs                             # 물품 품의 목록 — 장바구니 글 읽기 · 단가 올림 · 합계 · 저장 전 확인 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_pumui.cjs     # 품목내역 엑셀 저장 — 양식 모양 그대로 · 값의 자리
node tests/t_setup.cjs                             # 처음 설정 — 마친 단계 · 다음 단계 · 이어서 하기 카드 (빌드 없이)
node tests/t_docspec.cjs                           # 문서 작업실 설계도 — 줄 머리 · 표 합치기 · 열 너비 · 되쓰기 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_studio.cjs    # 문서 작업실 — 자료 · 나눠 쓰기(가림) · 검사 고칠 줄 · 한글 없이 .hwpx
node tests/t_docmerge.cjs                          # 학교 문서 만들기 + 작업실 합치기 — 양식 설계도 줄 · AI 에 넘길 글 · 메뉴 하나로 · 따라 배우기 글자 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_formstudio.cjs # 작업 화면 ② 양식을 토대로 — 양식 문단을 보냄 · 가림 · 되돌림 · 한글 없이 양식 꼴로 저장 · 양식 없이는 작업실(문서 종류 안내)
node tests/t_vertex.cjs                            # Vertex 연결 — geminiReady · 주소 모양
node tests/t_modellist.cjs                         # 모델 목록 거르기 · 정렬 · diff · 새 모델 분류
node -r ./tests/hook.cjs ./tests/run_batch.cjs     # 폴더 일괄 분석 (학생별 정리 · 세특 · 채점)
node -r ./tests/hook.cjs ./tests/run_chat.cjs      # 업무 도우미 · 일반 대화 · 대화 보관
node ./tests/t_flowspec.cjs                          # 말로 부탁한 흐름도 읽기 · 검사 · 배치
node ./tests/t_kosearch.cjs                          # 도우미의 자료 찾기 — 말끝 · 띄어쓰기 · 되묻기
node ./tests/t_passages.cjs                          # 긴 글에서 질문과 맞는 대목 고르기
node ./tests/t_websearch.cjs                         # 인터넷 검색 출처 달기
node -r ./tests/hook.cjs ./tests/run_websearch.cjs # 인터넷 검색 (가짜 OpenAI · Gemini · Claude)
node -r ./tests/hook.cjs ./tests/run_chatkeep.cjs  # 되묻기 자료 잇기 · 긴 대화 알림 · 내용 찾기 · 캡처 · 대화 백업
node -r ./tests/hook.cjs ./tests/run_flow.cjs      # 도우미로 나가는 글 — 흐름도 지침 · 이름 가리기 · 잘린 자료 알리기
node tests/t_privacy_force.cjs                     # 가명처리 — '하므로' 같은 이음꼴은 이름 아님 · 진짜 이름(하은 · 이하늘 · 정하영)은 그대로 · 남은 실명은 낱말 속이라도 가림 (빌드 없이)
node tests/t_topics.cjs                            # 흐름도를 저장해 둔 주제 붙들기 · 떨어진 그림 되살리기 · 자동 배치의 절차 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_work.cjs     # 업무 · 단계 · 묶음 — 3.9.5 자료 옮기기 · 다시 켜기 · 도중 실패 · 예전 판과 함께 쓰기 · 인수인계 · 되돌리기 (앱을 자식 프로세스로 껐다 켬)
node tests/t_work.cjs                              # 단계 나누기 · 짝짓기 · 작년 것 찾기 · 날짜 옮기기 · 흐름도 그리기 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_duesteps.cjs # 업무 단계의 날짜 — 알림 · 구글로 보내기 · 도우미 자료 · 인수인계서 · 단계에서 만든 문서
node tests/t_duesteps.cjs                          # 날짜 있는 단계 고르기 · 도우미의 단계 넣기 · 문서 제목 (빌드 없이)
node tests/t_gongmun.cjs                          # 공문 · 기안문에서 날짜 · 마감 · 붙임 · 단계 뽑기, AI 날짜 확인 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_gongmun.cjs  # 공문 · 기안문 올리기 — 종류별 지시문 · 지어낸 날짜 버리기 · 고른 파일만 자료로
node tests/t_steps.cjs                             # 과정 줄 — 같은 일은 그 자리에서 · 새 일이 오면 앞 일은 끝 · 접은 줄 말 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_chatsteps.cjs # 과정 줄(ai:chatStep) · 가명처리가 덜 끝나도 멈추지 않고 가려 보냄(양식 카드 · 학교 문서) · 한글 저장 기본 .hwpx
node -r ./tests/hook.cjs ./tests/run_catalog.cjs   # 도구 모음 목록 받기
node -r ./tests/hook.cjs ./tests/run_memo.cjs      # 자유 메모장
node -r ./tests/hook.cjs ./tests/run_messenger.cjs # 메신저 정리 · 폰에서 보내기
node -r ./tests/hook.cjs ./tests/run_exaone.cjs    # K-EXAONE (LG) 연결
node -r ./tests/hook.cjs ./tests/run_modellist.cjs # [최신 목록 불러오기] — ai:listModels
node -r ./tests/hook.cjs ./tests/run_subagy.cjs    # Gemini 구독(agy) — 모델 이름을 거절하면 모델 없이 한 번만 다시 (가짜 agy)
node -r ./tests/hook.cjs ./tests/run_subfiles.cjs  # 사진 · 스캔 PDF 를 Gemini 구독(agy)으로 — 업무 도우미 · 문서 작업실 · 문서 스캔 · 폴더째 정리 (가짜 agy)
node -r ./tests/hook.cjs ./tests/run_subfiles2.cjs # 사진 · 스캔 PDF 를 ChatGPT(codex) · Claude 구독으로 — PDF 는 쪽 그림 · 기록 남기지 않기 (가짜 codex · claude, 3.9.16~)
node -r ./tests/hook.cjs ./tests/run_copies.cjs    # 구독 프로그램 사본 — 오르빗이 만든 agy 대화만 적고 · 재고 · 알리고 · 누르면 그것만 비움 (가짜 agy · 임시 HOME, 3.9.16~)
node tests/t_subfiles3.cjs                         # 어느 구독으로 읽을지 · 모델 고르개 값 · AI 설정 안내 표 (빌드 없이, 3.9.16~)
node ./tests/t_veil.cjs                              # 개인정보 가명처리 — 되돌리기 · 조사 · 충돌 · 토막 · 시간표
node -r ./tests/hook.cjs ./tests/run_veil.cjs      # 글을 보내는 모든 길에서 가명으로 나가고 답 · 파일은 원래 값인지 (가짜 AI · 가짜 agy)
node -r ./tests/hook.cjs ./tests/run_pii.cjs       # 이름 보조 탐지 — 인터넷 없이 · 안 되면 1단계로 · 놓침 견주기 (지어낸 글 40개)
node tests/t_submodels.cjs                         # 구독에서 쓸 수 있는 모델 — agy 목록 읽기 · 구독용과 API 용 선택 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_submodels.cjs # 구독용 모델 목록(가짜 agy) · API 로 새지 않음 · 3.9.14 모델 올리기
node -r ./tests/hook.cjs ./tests/run_seteuk.cjs    # 세특 작성실 (명단 · 활동 · 초안 받기)
node -r ./tests/hook.cjs ./tests/run_seteuk_scan.cjs # 세특 작성실 — 스캔 · 사진에서 관찰 기록 가져오기
node -r ./tests/hook.cjs ./tests/run_seteuk_sum.cjs  # 세특 작성실 — 취합 · 압축 · 나이스 입력 파일
node -r ./tests/hook.cjs ./tests/run_seteuk_xlsx.cjs # 세특 작성실 — 엑셀로 주고받기
node -r ./tests/hook.cjs ./tests/run_seteuk_modes.cjs # 세특 작성실 — 교과 · 동아리 · 담임 명단 · 체험 자료 · 키 없이
node -r ./tests/hook.cjs ./tests/run_attdoc.cjs # 출결 기록 → 결석계 — 양식 넣기 · 칸 읽기 · 건마다 파일 저장
node tests/t_attdoc.cjs # 결석계 — 연속 결석 묶기 · 칸 짐작 · 값 만들기
node -r ./tests/hook.cjs ./tests/run_seteuk_style.cjs # 세특 작성실 — 예시 · 내 문체
node -r ./tests/hook.cjs ./tests/run_seteuk_repair.cjs # 세특 작성실 — 자동 고쳐쓰기 · 근거 확인
node -r ./tests/hook.cjs ./tests/run_seteuk_export.cjs # 세특 작성실 — 보고서 요점 · Gem · 스킬 내보내기
node -r ./tests/hook.cjs ./tests/run_seteuk_advice.cjs # 세특 작성실 — 이 글 조언
node -r ./tests/hook.cjs ./tests/run_phone.cjs # 폰 연결 v2 — 수업 관찰 · 출결 · 업무 도우미 출결
node -r ./tests/hook.cjs ./tests/run_errlog.cjs # 오류 기록 (logs/error.log)
node -r ./tests/hook.cjs ./tests/run_backup.cjs # 날마다 자동 백업 · 지금 백업 · 되돌리기
node -r ./tests/hook.cjs ./tests/run_dbsave.cjs # 저장 모으기 (0.4초 · 2초 · 바로 쓰기)
node tests/t_attproof.cjs                            # 출결 서류 기한 (빌드 없이)
node tests/t_nav_homeroom.cjs                        # 새 화면 위 탭 — 담임 · 세특 맨 오른쪽 · 담임 숨기기 · 출결은 담임 안 (빌드 없이)
node tests/t_menu.cjs                                # 메뉴 정리 — 내 업무 네 화면 · 만들기 세 묶음 · 전에 저장한 메뉴 이어받기 (빌드 없이)
node tests/t_settings_nav.cjs                        # 설정 옆 메뉴 — 묶음 여덟 · 맡긴 묶음 열기 · [메뉴 편집] · [설정으로] 단추 · 따라 배우기 글자 (빌드 없이)
node tests/t_campusschool.cjs                        # 학교 서버의 학사일정 · 급식을 나이스 모양으로 · 달력에 얹기 (빌드 없이)
node tests/t_campus.cjs                              # 학교 서버(캠퍼스뷰) — 연결 글자 · 서버 값 다듬기 · 오늘 할 일 · 알림 묶기 (빌드 없이)
node tests/t_relayform.cjs                           # 우편함 v3 — 설문지 응답 시트 읽기 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_relayform.cjs # 설문지 응답 가져오기 (relay:form)
node -r ./tests/hook.cjs ./tests/run_dataloc.cjs # 자료 폴더 고르기 · 잠금
node -r ./tests/hook.cjs ./tests/run_seteuk_review.cjs # 세특 작성실 — 서술 흐름 · 학생부 분석(담임 상담 힌트 · 성명 가리기)
node tests/t_seteuk_map.cjs                          # 학생부 주제 지도 — 읽기 · 배치 · 마크다운 · 지시문 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_seteuk_map.cjs # 주제 지도 (seteuk:map) — 이름 가림(적은 이름 포함) · 되돌림
node -r ./tests/hook.cjs ./tests/run_seteuk_config.cjs # 세특 작성실 — 내 규칙이 초안 · 고쳐쓰기에 쓰임
node tests/t_mdtable.cjs                           # 답에서 표 뽑기 · 이어 붙이기 · 수식 (빌드 없이)
node tests/t_xlsxkind.cjs                         # 엑셀 열 성격(번호 · 날짜 · 금액) 판별 · 너비 · 칸 서식 (빌드 없이)
node tests/t_answerdoc.cjs                         # 답 → 한글 문서 다듬기 · 엑셀/한글 말뜻 · 파일 이름 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_answerdoc.cjs # 답 → 한글(.hwpx) 저장(hwp:answerDoc) · 엑셀 학번 글자 · 열 정렬
node tests/t_markdown.cjs                          # AI 답의 Markdown 그리기 (빌드 없이)
node tests/t_catalog.cjs                           # remote/catalog.json 규칙 (빌드 없이)
node tests/t_ttdated.cjs                           # 시간표 — 그 날만 바꾼 수업 (빌드 없이)
node tests/t_widgetgrid.cjs                        # 새 화면 오늘 판 — 위젯 칸 놓기 · 밀기 · 크기 (빌드 없이)
node tests/t_hwpfit.cjs                            # 한글 양식 — 양식과 새 문서 맞춰 보기 · 칸 맞춤 · 『 』 굵게 · 검사관 답 (빌드 없이)
node tests/t_chatdoc.cjs                           # 도우미 한글 파일 묶음 여러 개 · 모양 표시 걷어 내기 · 말하는 사람 대조 (빌드 없이)
node tests/t_messenger.cjs                         # 출결 명단 · 기록, 메신저 답 읽기, 폰 우편함 스크립트 (빌드 없이)
node tests/t_seteuk.cjs                            # 세특 작성실 — 나이스 바이트 · 명단 붙여넣기 · 프롬프트 조립 · 검사 (빌드 없이)
node tests/t_seteuk_sum.cjs                        # 세특 작성실 — 취합 · 압축 규칙 · 학생 간 점검 · 나이스 양식 채우기 (빌드 없이)
node tests/t_seteuk_compare.cjs                    # 세특 작성실 — 관찰 기록 날짜 · 프롬프트 날짜 규칙 · 학생끼리 견주기 (빌드 없이)
node tests/t_tsvpaste.cjs                          # 엑셀에서 붙여 넣기 — parseTsv · planPaste (빌드 없이)
node tests/t_batchsend.cjs                         # 문서 스캔 결과 → 세특 활동 보내기 계획 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_batch_to_seteuk.cjs  # 보내기 → seteuk:rows 합치기 (빈 칸에만 · 덮어쓰기 · 못 찾음)
node tests/t_seteuk_xlsx.cjs                       # 세특 작성실 — 엑셀 표 ↔ 작성실 자료 (빌드 없이)
node tests/t_seteuk_config.cjs                     # 세특 작성실 — 내 규칙(끈 검사 · 내 금지어 · 더할 규칙 · 뺄 칸) (빌드 없이)
node tests/t_seteuk_rules2026.cjs                  # 세특 작성실 — 2026 검사 규칙(한자 · 영문 · 장학금 · 대회 · 문단 기호 · 오탐 고침) · 채팅용 세특 지식 (빌드 없이)
node tests/t_autoroute.cjs                         # 업무 도우미 자동 모델 — 점수 · 이어 묻기 · 모델 정하기 · 라우터 입출력 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_autoroute.cjs # 업무 도우미 자동 모델 — GPT 자동 · Gemini 자동 요청
node tests/t_convert.cjs                           # PDF 변환 — 합치기 계획 · 이름 겹침 · 쪽 범위 · 사진 돌림 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_convert.cjs   # PDF 변환 — 사진 · PDF 로 저장 · 합치기 · 나누기 · 원본 그대로 (한글 · 오피스는 부르지 않음)
node tests/t_pdfedit.cjs                           # PDF 편집 — 쪽 상자 · 돌림 · 보기↔PDF 좌표(pdf.js viewport 와 맞춤) · 저장 계획 검사 (빌드 없이)
node -r ./tests/hook.cjs ./tests/run_pdfedit.cjs   # PDF 편집 — 열기 · 막기 · 지운 쪽이 남지 않음 · 네 돌림 · CropBox 자리(pdf.js 로 그려 픽셀 확인) · 완전 가리기 새는 것 없음
node -r ./tests/hook.cjs ./tests/run_seteuk_spell.cjs  # 세특 맞춤법 검사 IPC — 이름 가려 보냄 · 초안만 있으면 초안 · 너무 짧으면 안 보냄 · 가명 되돌림 · 글은 안 바꿈
node tests/t_weather.cjs                           # 날씨 · D-Day 위젯 — 학교 주소 → 지역 · 미세먼지 등급 · 날씨 답 읽기 · D-Day 셈 (빌드 없이)
node tests/t_curriculum.cjs                        # 성취기준 자료 4,451개 · 찾기 · 글 속 코드 확인 (빌드 없이)
node tests/t_courseprogress.cjs                    # 반별 진도 — 쪽 세기 · 고친 자리부터 이어 세기 · 못 함 · 보강 · 시간표 교체
node tests/t_courseplan.cjs                        # 교과진도 계획 — 주별 진도표 셈 · 공휴일 알림 · 단원 나누기 · 나이스 학사일정 · 문서 글 (빌드 없이)
node tests/t_seteuk_expr.cjs                       # 세특 검사 — 뒤집는 구조 · 이전 수준 · 사건 짐작 · 부정문 · 다짐 표현, 관련 성취기준 칸 (빌드 없이)
node tests/t_ttswap.cjs                            # 수업 교체를 내 시간표에 반영 · 되돌리기 · 복사 글 (빌드 없이)
node tests/t_hero.cjs                              # 홈 지금 · 오늘 수업 칸의 모듈 차례 · 폭 (빌드 없이)
node tests/t_seteuk_spell.cjs                      # 세특 맞춤법 검사 — AI 답 읽기 · 글에 없는 구절 · 숫자를 바꾸는 제안 거르기 · 고치기 · 모두 고치기 (빌드 없이)
```

Electron 의 Node 로 돌리려면 `ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron -r ./tests/hook.cjs ./tests/run_ocr.cjs`
(윈도우는 `electron.exe`). 둘 다 같은 결과가 나와야 합니다.

| 파일 | 보는 것 |
|---|---|
| `run_ocr.cjs` | 파일 고르기(경로는 화면에 안 넘김) · 보내는 요청 모양(지침 · 그림 해상도 high · 생각 low · temperature 없음) · PDF 원본 inline · 끊긴 답 이어 받기 · 큰 파일 Gemini 파일 저장소(이름 안 보냄 · 끝나면 지움) · 오류 안내 · 엑셀(글자 그대로 · 수식 아님 · LaTeX 는 읽기 쉬운 글자로 · 아주 긴 칸은 열을 넓혀 줄 높이 409 안에) · 탭(끌어 놓은 파일 · 함께 읽기 · 진행 표시에 탭 번호 · 그 탭만 멈추기 · 5개까지 · 닫으면 그 탭이 올린 파일만 지움) · OpenAI 키만 있을 때(gpt-6-luna · 같은 지침 + OpenAI 규칙 · 생각 medium · detail high · PDF 그대로 · 이어 받기 · 생각 설정 빼고 다시 · HEIC 막기 · 큰 PDF 파일 저장소 · 4쪽 넘는 PDF 는 4쪽씩 나눠 읽고 한 표로(같은 머리글 · 이어지는 쪽 붙이기 · 묶음 안 이어 받기 · 실패한 묶음만 빠짐) · 만든이 모델 · 키 없음) · 만든이 지침 바꾸기 · 기존 Gemini 대화 temperature |
| `run_answerdoc.cjs` | 답을 한글로 저장(zip 첫 항목 mimetype · 표 hp:tbl · 제목 · 목록 · ** 없음 · 제어 묶음 · 이모지 빠짐) · 저장 취소 · 엑셀 학번 0123 글자 · 번호 · 날짜 가운데 · 금액 오른쪽 · 굵게 · 코드 서식 |
| `run_batch.cjs` | 폴더 고르기 · 끌어 놓기(경로는 화면에 안 넘김) · 학번(이름)으로 묶기(사진 두 장 = 한 학생 · 하위 폴더 이름 · 임시 파일 빼기) · 학생마다 요청 한 번 · 워드 글 + 안의 그림 · 파일 이름 · 학생 이름 안 보냄 · JSON 으로 받기 · 지침(항목 · 글자 수 · 채점 기준) · 세특 글자 수 고쳐 받기 · 항목 이름 맞추기 · 엑셀 · CSV(BOM) · OpenAI(detail high · PDF 이름 없이) · Claude(document) · 키 오류면 멈춤 |
| `run_chat.cjs` | 파일 올리기(글 · 사진 · 스캔 PDF · 막는 것) · 일반 대화(지침 · 보관 자료 없음 · temperature 없음) · 다음 질문에도 앞 파일 · 고르지 않은 경로는 안 읽음 · 업무 도우미 지침 · OpenAI(image_url · file) · Claude(image · document) · HEIC · 받는 대로 · 멈추기 · 오류 · 대화 보관(목록 · 이름 · 지우기 · 이상한 번호) · 지침 모음 · 키 없는 서비스를 골랐으면 키 있는 서비스로 · 인수인계 파일에 안 들어감 |
| `run_catalog.cjs` | GitHub → jsDelivr · 3시간 두기 · 깨진 파일이면 마지막 것 · 인수인계 파일에 안 들어감 |
| `run_memo.cjs` | 메모 · 자유 워크플로우 · 검색 · '넘기기' 켠 것만 인수인계 |
| `run_exaone.cjs` | 처음 값 · 주소 · Bearer 키 · 모델 · reasoning_effort high · response_format 안 보냄 · 답 앞 줄바꿈 없앰 · 받는 대로 받을 때 생각(reasoning_content)은 버리고 답만 · 사진은 안 보내고 글로 알림 · 429 면 쉬었다 한 번 더 · 401 안내 · 키 저장 칸 |
| `run_seteuk.cjs` | 명단 · 활동 · 글 저장(고친 칸만) · 학생마다 요청 한 번 · 규칙은 system, 관찰 기록은 가명으로(성 없는 이름 포함) · 가명 되돌리기 · 따옴표 · 줄바꿈 걷어 내기 · 최종본은 안 덮음 · 진행 소식 · 한 명 실패해도 계속 · 멈추기 · 키 없음 · 인수인계 파일에 명단 · 글 없음 · 지운 활동의 글 지움 |
| `run_seteuk_scan.cjs` | 세특용 요청(학생마다 한 행)을 함께 보냄 · 진행 소식의 탭 이름 · 끊긴 답 이어 받기 · 표를 명단과 맞추기(번호만 · 명단에 없는 줄) · 적힌 관찰 기록 뒤에 붙이기(최종본은 그대로) · 끝나면 지우기 · 키 없음 |
| `run_seteuk_sum.cjs` | 취합 칸 저장(고친 칸만 · null 이면 합본으로 되돌림) · 압축(합본만 · 이름은 가명 · 규칙은 system · 한도 넘으면 자름 · 다듬은 최종본은 안 덮음 · 진행 소식 · 실패 · 멈추기 · 빈 합본) · 나이스 양식(읽기 · 누가 왜 빠지는지 · 한 열 · 고칠 곳 남은 글 · 채운 파일을 다시 읽기 · 서식 그대로 · 원래 파일은 안 건드림 · 엑셀 아님) · 경로는 화면에 안 넘김 · 인수인계 파일에 없음 |
| `run_seteuk_xlsx.cjs` | 엑셀로 내보내기(시트 이름 · 명단의 수업반 · 학번 칸 · 3행 머리글 · 줄바꿈) · 내보낸 파일을 다시 가져오기(같은 자료면 바뀌는 것 없음 · 빈 작성실로 옮기기 · 활동 설정 · 취합) · 미리 보기만으로는 안 바뀜 · 세특 시트를 내려받은 파일(새 학생 · 새 활동 · 합치는 활동 · 이름이 다른 학생 · 수식 결과 · 글자 모양이 든 칸) · 덮어쓰기 · 엑셀 아님 · 세특 자료 없음 · 경로는 화면에 안 넘김 · 바깥으로 나가지 않음 |
| `run_attdoc.cjs` | 시험이 만든 hwpx 양식을 넣고 {{칸}} 읽기 · 칸 짝 짐작 · 건마다 파일 하나(이름 · 기간 · 사유가 들어가고 {{ }} 가 사라짐 · 비운 칸은 그대로) · 같은 이름이면 (2) · 폴더 고르기 취소 · 채울 칸이 없으면 알림 · 없는 양식 |
| `t_attdoc.cjs` | 연속한 평일 결석 묶기(금 → 월 · 사유가 다르면 따로 · 서류 필요 우선) · 라벨로 칸 짐작 · 기간 · 학년 반 번호 · 사유 · 증빙 값 · 파일 이름 |
| `run_seteuk_modes.cjs` | 처음에 모드마다 활동이 만들어져 있음(겹쳐 만들지 않음 · 모두 지운 뒤엔 다시 안 만듦) · 체험 자료 넣기(세 명단 · 채워진 글 · 두 번 안 넣음 · 실제 학생이 있으면 안 넣음) · 초안 · 압축은 그 활동의 모드 명단으로 · 다른 명단의 이름도 가림 · 키 없이 쓰는 요청 글(이름 가림 · 바깥으로 안 나감) · 엑셀 · 인수인계 · 체험 자료 지우기(체험이 만든 것만) · 체험 글이 검사를 통과 |
| `run_seteuk_style.cjs` | 프롬프트 차례(문체 예시 → 예시 → 내 문체 → 출력) · 예시 입력 한 줄로 · 다섯 개까지 · 문체를 끄면 빠짐 · 문체 카드는 학생 자료 뒤에 한 번 더 · 예시 · 예전 세특에 든 이름도 가명으로 · 키 없이 쓰는 요청 글에도 · 문체 카드 만들기(쓰는 방식만 · 이름 가림 · 두 편 이상 · 키 없이는 요청 글만 · 오류) · 망가진 설정 |
| `run_seteuk_repair.cjs` | 고쳐 쓸 때(고침만 · 빈 글 아님) · 나아졌을 때만 바꿈 · 걸린 점 짚기(분량 초과 · 어미) · 처음과 같은 규칙 · 이름 가림 · 끄면 한 번만 · 근거 확인(관찰 기록과 초안 · 이름 가림 · 가명 되돌림 · 읽을 수 없는 답 · 실패해도 초안은 받음) · 한 학생만 근거 확인(최종본을 봄) · 고친 구절은 더 안 보임 |
| `run_seteuk_export.cjs` | 보고서 요점(긴 글만 보냄 · 이름 가림 · 가명 되돌림 · 실패하면 원문) · Gem · GPT · 프로젝트 지침(규칙 · 예시 · 사용법, 보내지 않음) · Claude 스킬 zip(폴더/SKILL.md · 이름 가림 · 취소) |
| `run_campus.cjs` | 가짜 캠퍼스뷰 서버로 연결 · 알림 한 번만 · 완료 · 이수증 내기 · 수업 교체 부탁 · 학사일정과 급식(나이스에 묻지 않음) · 서버가 끊음 · 학교 밖 · 연결 끊기 · 보내는 것은 PC 이름뿐 |
| `run_seteuk_advice.cjs` | 규칙(한 편을 읽는 역할 · 살펴보기와 같은 관점 · 일곱 제목 · 문장을 대신 쓰지 않음 · 교사 관찰 근거 · 나열 · 개별화 · 이어 갈 탐구는 학교 활동 안 · 3학년 영역 간 중복 · 규칙 길이) · 이름 가려 보냄 · 가명 되돌림 · 글은 바꾸지 않음 · 짧은 글 · 없는 활동 · 키 없이(dry) · 오류 |
| `run_phone.cjs` | 도우미 출결 일감(날짜 · 구분 확인 · 사유 기본값 · 안내) · 잇기(판 2 · 이름표 열쇠는 주소 쿼리와 따로) · 판 · 이름표 올리기(op=put 차례 · 수업반 · 학생 id · 주소에 이름 · 열쇠 없음 · 폰 화면 함수로 풀기 · 바뀔 때만 · v1 이면 안 올림) · 예전 설정(열쇠 새로 · 다시 찍기 안내 · 새 열쇠로 다시 잠금 · [다시 찍었습니다]) · 학생 id 로 먼저 찾기(없는 id 면 반 · 번호) · 관찰 → 관찰 기록(날짜 · 한 줄 · 입력 항목 첫 칸) · 출결 → 출결 기록(서류 · 나이스 · 손으로 넣은 것 보존 · 고쳐 보내기 · 지움) · 못 넣은 것은 받은 글함 · 다시 와도 한 번만 · 도우미 근거(오늘 출결 · 질문에 나온 학생만 이름=번호 · 상관없는 질문엔 안 실음) |
| `run_errlog.cjs` | 화면 오류 적기(시각 · 어디서 · 판 · 여러 줄) · 모양이 틀린 값 · null · 한 건 4,000자 · 500KB 넘으면 error.1.log · 폴더 열기 |
| `run_backup.cjs` | 켠 뒤 오늘 백업 · 최근 7개만(다른 종류는 남김) · 지금 백업 · 목록(새것부터 · 종류) · 되돌리기(값이 돌아옴 · 되돌리기 전 백업) · 폴더 밖 · 하위 경로 · 없는 파일 · 망가진 백업 거절 |
| `run_dbsave.cjs` | 잇달아 50번 바꾸면 파일 쓰기 2~3번 · 0.4초 뒤 파일에 · 계속 바뀌어도 2초에 한 번 · data:info 전에 바로 씀 |
| `t_attproof.cjs` | 평일 n일 뒤(주말 건너뜀) · 기한 일수 1~30 · 서류 아직인 것만 · 기한 순 · 알림 글은 번호로만 |
| `t_counsel.cjs` | 학년도(2027-02 → 2026) · 달 칸 건수 · 예정 표시 · 달별 합계 · 이번 학기 기록 없는 학생 · 학부모 글(인사 · 날짜 · 후속 조치) · 입력 거절 · 일정 제목에 이름 없음 · 이름 · 주제 거르기 · 엑셀 표 |
| `run_counsel.cjs` | 기록 저장 · 고치기(다른 학년도로 이동) · 지우기 · 연락처 · 예정 → 달력 일정 만들기 · 고치기 · 취소하면 일정도 삭제 · 완료로 기록 · 달력에서 먼저 지운 경우 · 인수인계 파일에 상담 내용 없음 · 백업에는 있음 |
| `t_relayform.cjs` | 스크립트 v3 · 기능마다 필요한 판 · 가짜 SpreadsheetApp 으로 form_(머리글 · 새 행만 · ID 모양 · 열 수 없는 시트 · 열쇠 · 300행 · 시트 내용을 남기지 않음) · 답 읽기 · 주소 → ID · 머리글 다듬기(이메일 · 점수 · 연락처 뺌) · 학번으로 맞추기 |
| `run_relayform.cjs` | 이어지지 않음 · v2 스크립트는 새 판 안내 · v3 이어 받기(300행 넘음) · 시트 ID 와 시각만 보냄 · 판 기억 · 시트 주소가 아님 · 스크립트 까닭 |
| `run_dataloc.cjs` | 정해 둔 폴더로 켜기 · 잠금(이 PC 이름) · 저장은 그 폴더 · 백업은 이 PC · 다른 PC 가 쓰는 폴더 거절 · 빈 폴더로 옮기기 · 자료 있는 폴더(그 자료 쓰기 · 지금 자료 백업) · 오래된 잠금 · 취소 · 지금 폴더 · 기본으로 되돌리기 |
| `run_seteuk_review.cjs` | 서술 흐름(교과 · 동아리 = 탐구 장면, 자율 · 진로 = 역할 장면, 행발 = 되풀이된 행동, 끝맺음은 한 일 · 결론) · 프롬프트 길이 · 압축도 같은 흐름 · 살펴보기(1 · 2학년 이어 갈 탐구 / 3학년 짜임, 기재요령 · 지어내지 않기 · 대필 금지 · 책 제목 · 대학 기준이라 말하지 않기, 세 명단 이름 가림, 가명 되돌림, 키 없이, 학년 · 길이 · 오류) |
| `run_seteuk_config.cjs` | 내 규칙 저장 · 다시 읽기 · 초안 규칙에 더한 줄 · 내 금지어 · 끈 칸 · 내 금지어(고침)는 자동 고쳐쓰기가 고침 · 처음 설정으로 |
| `run_messenger.cjs` | 가리기(명단 학생 → 학생N · 성 없는 이름 · 다른 사람 → 사람A · 전화번호, 겹치는 이름은 그대로) · AI 에는 가린 글만 · 답의 가명 되돌리기 · 학생N → 명단 번호 · 키 없음 · 폰 우편함(코드 만들기 · 주소 모양 · 잇기 ping · 가져오기 + ack · 같은 글 두 번 안 넣기 · 받은 글 지우기 · HTML 답이면 배포 안내) · 인수인계 파일에 명단 · 출결 · 받은 글 없음 · 열쇠는 AI 키와 같은 칸 |
| `t_mdtable.cjs` | `\|` · 코드 안의 \| · 코드 울타리 · ```markdown 으로 감싼 표 · 덜 나온 행 빼기 · 머리글 같은 표 잇기 · 수식(LaTeX) 안의 `\\` 지키기와 글자로 바꾸기(행렬 · 분수 · 첨자 · 기호, `$5` 같은 돈은 그대로) · `<br>` |
| `t_markdown.cjs` | 굵게 · 기울임 · 코드 · 지움 · 스크립트는 글자로 · 링크는 http(s) 만 · 겹친 목록 · 칸 수가 다른 표 · 닫히지 않은 코드 · 수식 · 오래 걸리지 않음 |
| `t_ttdated.cjs` | 주 고르기(일요일은 다음 주) · 그 날만 바꾸기 · 되돌리기 · 원래 글이면 안 바꿈 · 60일 지난 것 지우기 · 그 주에만 얹기 · 바뀐 칸에 원래 글 · 깨진 값 |
| `t_ttswap.cjs` | 복사 글에 '(나)' 없음 · 내 수업 칸만 바꿈 · 이 주만(다른 주 그대로) · 계속(시수 · 과목 이름 유지) · 두 번 반영 · 덮어쓰기 막기 · 되돌리기(손으로 고친 칸은 둠) · 깨진 기록 |
| `t_hero.cjs` | 처음 모양(지금 수업 · 시각 절반씩) · 저장한 차례 · 폭 읽기 · 겹침 · 모르는 것 · 빠진 것 · 차례 바꾸기 |
| `t_seteuk_spell.cjs` | 코드 울타리 · 앞뒤 말이 붙은 답 읽기 · 글에 없는 구절 · 같은 것 · 숫자가 바뀌는 것 · 너무 크게 바뀌는 것 거르기 · 같은 구절 하나로 · 모두 고치기 · 앞의 고침이 뒤 구절을 없앤 경우 |
| `t_widgetgrid.cjs` | 놓으면 겹친 위젯을 아래로(연쇄) · 끄는 동안 처음 자리에서 다시 계산 · 빈칸 메우기 · 첫 빈자리 · 깨진 판 풀기 · 판 · 크기 한도 · 손잡이별 크기 · 좁은 창 차례 |
| `t_hwpfit.cjs` | 칸 맞춤 빈칸 되살리기(":" 없는 빈칸 · 쉼표 뒤는 그대로) · 『 』 안 굵게(바탕 모양이면 그대로) · 빠진 문단 · 빠진 문장 · 빠진 항목 줄 · 번호 건너뜀 · 지어 붙인 문단 · 제목 · 받는 사람 빈칸 · 학생 두 벌 · 둘째 벌에서만 빠진 줄 · 검사관 답(고친 것 · 물을 것 · 고친 문서 · 없음 · 그대로 · 모양 틀림) |
| `t_chatdoc.cjs` | 한 답의 문서 묶음 여러 개 · "내용:" 없는 묶음 · "본문:" · 지침 문구 · "(가운데 · 24pt · 굵게)" · "11pt · 굵게 — " 걷어 내기(본문 괄호는 그대로) · 화자 읽기 · 양식에 없는 화자 찾기 |
| `t_messenger.cjs` | 명단 읽기(번호 · 학번 · 탭 · 번호 없음 · 겹친 번호) · 출결 합치기(같은 날 · 학생 · 종류) · 합계 · 표 복사 · 서류 기본값 · 프롬프트 날짜 · AI 답 읽기(틀린 날짜 · 시각 · 종류, 학생N → 번호) · 우편함 열쇠 · 웹 앱 주소 · 생성한 Apps Script 를 가짜 구글로 돌리기(열쇠 확인 · 쌓기 · 가져오기 · 지우기 · 폰 화면 스크립트 문법) · v2(판 만들기 — 수업반 · 학생 id · 크면 줄이기 · 판 · 이름표 조각 올리기와 모으기(다 받은 뒤에만 바꿔 끼움 · 옛 조각 지우기 · 모르는 이름 · 잠그지 않은 글 거절) · 폰 화면에 판 · 이름표 · 탭 · 관찰(학생 id) · 출결 보내기와 거절 · pull 나눠 읽기) · 이름표(판에 나온 학생만 · 이름 · 학번은 판에 없음 · 노드 crypto 로 잠가 폰 화면의 unseal 을 WebCrypto 로 풀기 · 틀린 열쇠 · 고친 글) · 폰 주소(탭은 ?, 열쇠는 # 뒤) |
| `t_seteuk.cjs` | 나이스 바이트(한글 3 · 줄바꿈 1) · 명단(머리줄 · 학번 · 두 칸 · 한 칸 · 겹친 번호) · 망가진 설정 · 프롬프트 조립 순서 · 역할 · 분량(메모만큼 · 보통 · 넉넉히, 영역 한도) · 받은 글 다듬기 · 검사(빈 글 · 분량 초과/부족 · 기재 금지 · 형식 · AI 말투) · 관찰 기록 가져오기(붙여 넣은 표 · 따옴표 안 줄바꿈 · 이름 · 학번 · 반과 번호로 맞추기 · 겹친 이름 · 내용 칸 여럿 · 못 맞춘 줄 · 뒤에 붙이기) · 반별 목록(학번 남기기 · 이름표 · 반 이름 다듬기 · 그 반만 바꾸기 · 다른 반 보존 · @수업반 · id 그대로 · 반 탭 차례 · 다시 읽기) |
| `t_seteuk_sum.cjs` | 영역별로 모으기(최종본 먼저 · 없으면 초안) · 최종본과 상태(합본 그대로 · 한도 넘음 · 압축본 · 다듬음) · 압축본을 넣는 때 · 한도로 자르기 · 압축 규칙 조립 · 학생 간 점검(같은 문장 · 분량 차이 · 빈 칸) · 나이스 양식(과목 세특 · 동아리 · 공유 문자열 · 반/번호 · 빠지는 까닭 · 그 칸만 바꾸기 · 칸 끼우기 · 양식 아님) |
| `t_seteuk_compare.cjs` | 관찰 기록에 날짜 붙이기(빈 기록 · 줄바꿈 없이 끝남 · 줄바꿈으로 끝남 · 한 자리 달 · 날) · 프롬프트의 날짜 규칙(시간 순서로 읽기 · 날짜는 글에 안 씀 · 항목으로 나눈 기록에도) · 학생끼리 견주기(거의 같은 글 한 쌍 · 서로 다른 글 쌍 없음 · 빈 글 · pairsOf) |
| `t_tsvpaste.cjs` | parseTsv(탭 · CRLF · 끝 빈 줄 · 따옴표 안 줄바꿈 · "" · 빈 칸) · planPaste(아래로 · 옆으로 · 마지막 학생 · 마지막 열에서 잘림 · 입력 항목 열 · 최종본만) · pasteClipped |
| `t_batchsend.cjs` | 결과 줄 ↔ 학생 맞추기(학번 · 이름 · 없음) · 항목 → 관찰 기록 · 빈 칸에만 · 덮어쓰기 · 체크 끄기 · 입력 항목이 여럿인 활동의 칸 · 못 찾은 학생 |
| `run_batch_to_seteuk.cjs` | 보내기 IPC(seteuk:rows) — 맞춘 학생에 관찰 기록 · AI 초안 · 빈 칸에만이면 있던 글 유지 · 최종본 안 건드림 · 명단 밖 학생 안 생김 · 덮어쓰기 |
| `t_seteuk_xlsx.cjs` | 세특 시트 파일 읽기(명단 · 활동목록 · ▸입력 시트 · 학년-반 · 입력 칸 여럿 · ⚠ 실패 표시 · 취합의 다듬은 글만) · 합치기(없던 학생 · 이름이 다른 학생 · 같은 이름 활동 · 빈 칸만 채우기 · 덮어쓰기 · 파일의 빈 칸은 안 지움) · 내보내기(시트 이름 31자 · 3행 머리글) → 다시 읽기(긴 활동 이름 · 설정 · 줄바꿈) · 두 번 가져와도 그대로 · 수업반 · 학번(명단 시트 칸 · 두 수업반의 같은 학생은 명단 차례로 가름 · 내보낸 작성실에 다시 가져와도 그대로 · 빈 학번 · 수업반만 채움) |
| `t_seteuk_config.cjs` | 기본값 · 모르는 규칙 버리기 · 끈 검사 · 내 금지어(수준 · 이유 · 기호는 글자 그대로) · 쉼표 나누기 · 쓰는 규칙의 끈 칸 · 더한 줄 · 금지어 줄 · 기재요령 틀은 늘 있음 |
| `t_seteuk_rules2026.cjs` | 낮춘 검사(특수문자 · '학생' 주어는 확인) · 오탐 고침(모평균 · 작품 속 어머니 · 대회의실) · 새 규칙(한자 · 영문 허용 목록과 단위 · 장학금 · 어학시험 목록 · 대회 우회 · 연구보고서 · 줄 첫머리 번호) · 도서명 이유 · 문체 권고 표시 · 진로 · 행발 안내 · 채팅용 세특 지식(길이 · 제목 · 언제 붙일지) |
| `t_weather.cjs` | 학교 주소에서 시 · 군 · 구만(도 · 광역시 · 특별자치시) · 짧은 이름 · 날씨 코드 말(밤엔 달) · 미세먼지 등급(환경부 기준, 나쁜 쪽) · Open-Meteo 답(지금 · 오늘 · 내일 · 지금 시부터 12시간 · 미세먼지 못 받아도) · 우산 · 지금 비 · 미세먼지 알림 · D-Day(D-Day · D+ · 해 넘김) · 틀린 D-Day 빼기 · 다가오는 것 먼저 |
| `t_autoroute.cjs` | 점수(인사 · 어려움 · 업무 문서 · 코드 · 긴 글 · 첨부) · 이어 묻기(짧은 질문이 앞 점수를 이어받음) · Gemini 모델 · 생각 정도 · GPT 규칙으로 정하기(쉬움 · 어려움 · 업무 문서 · 애매) · 라우터 입력(2,000자 · 300자 · 첨부는 개수만) · 라우터 답 읽기(정해진 값만) · 이름표 · 자동 이름은 모델 목록 · isModernGemini · isGeminiModel · OCR 에 없음 |
| `run_autoroute.cjs` | GPT 자동(쉬운 질문은 라우터 없이 luna · low, 업무 문서 · 어려움은 sol, 애매하면 luna 라우터 한 번, 라우터 실패 · 이상한 답 · 시간 초과면 sol · medium · 기본값, 이어 묻기, 첨부는 개수만) · Gemini 자동(3.8-flash · high / flash-lite · low / 3.6-flash · medium) · reasoning_effort · thinking 거절 시 빼고 다시 + 기억 · 자동이 아니면 안 붙음 · 대화 밖(askJson · askSeteuk)에서 자동 이름이 안 닿음 · 설정 기본 모델은 자동 불가 · 키 없음 |
| `t_gianmun.cjs` | 기안 종류 6가지 · extractRef(기관 · 문서번호 · 시행일자 · 제목, 못 찾으면 빈 글) · 관련 줄(없는 조각 건너뜀) · 지시(관련 줄 · 지어내지 않기 · ○○) · formatGianmun(번호 띄어쓰기 · 붙임 · 끝. · 두 번 다듬어도 같음) |
| `run_gianmun.cjs` | gianmun:draft(전화 · 이메일 가려 보냄 · 번호 다듬기 · 끝.) · gianmun:save(.hwpx 의 section0.xml 에 "1. 관련" 이 글자로 남음 · 취소 · 빈 글) |
| `t_bundle.cjs` | 본문 · 첨부 잇기(긴 첨부 줄이기 · 못 읽은 것은 이름만) · 붙임 이름과 받은 서식 짝짓기 · 기안문 단계 나누기 · 붙임 이름 · 복사 글과 HTML(문단 여백) · 수신 기관장 |
| `t_flowspec.cjs` | 흐름도 묶음 읽기(깨진 JSON · 빠진 시작과 끝) · 길 검사(갈림길 · 끊긴 길 · 맴도는 길) · 근거 번호 → 자료 이름 · 확인 필요 표시 · 겹치지 않는 배치(아무렇게나 300개) · 한 줄로 펴기 · 부탁 말 가리기 |
| `t_kosearch.cjs` | 말끝 · 띄어쓰기가 달라도 맞는 자료를 찾음 · 되물으면 앞 자료를 이음 · 새 이야기에는 섞지 않음 · 공문 1,500건 속도 |
| `t_passages.cjs` | 앞 6만 자 밖의 대목도 찾음 · 정한 길이를 지킴 · 되묻기 · 요약은 고르게 · 공문의 긴 첨부 |
| `t_websearch.cjs` | 출처 자리 세기(바이트 · 이모지) · 코드 칸과 도우미 묶음은 건드리지 않음 · 떼기와 출처 목록 · Claude temperature |
| `run_websearch.cjs` | 세 회사 검색 요청과 출처 · 멈췄다 이어 받기 · 무료 키는 검색 없이 다시 · 끄기 |
| `run_chatkeep.cjs` | 도우미로 나가는 자료 잇기 · 뺀 마디 수 알림 · 대화 내용 찾기 · 캡처 저장과 지우기 · 대화 백업과 되살리기(있는 대화는 그대로) · 묶음 · 늘 기억할 것 · 긴 파일 대목 |
| `run_flow.cjs` | 도우미가 흐름도 그리는 법을 받음 · 보관 공문의 이름과 전화번호를 가려 보냄 · 다시 물을 때 처음 질문으로 찾음 · 긴 자료를 자르면 알림 |
| `run_originals.cjs` | 원본 보관(고르지 않은 경로 거절 · 두 번 올려도 하나 · 읽기 전용 사본) · 묶음 · 미리보기 · 첨부까지 묻기(이름 · 연락처 가림) · 기안문에 고른 첨부만 · 앞 기안문 이어받기 · 저장한 한글 파일의 들여쓰기와 다시 읽기 · 나중에 넣기 · 인수인계에는 이름만 · 지우면 _지움 |
| `t_pumui.cjs` | 지어낸 쿠팡 장바구니 글 → 품목(옵션 없음 · 할인 없음 · 맨 끝 결제 금액 안 섞임) · 금액 못 읽은 것 · 단가 올림과 차이 · 빈 줄 · 저장 전 확인 · 저장한 표 다시 읽기 |
| `run_pumui.cjs` | pumui:save(빈 목록 · 취소 · 부품 11개 · 칸 모양 번호 · 머리글 · 특수 문자 · 제어 문자 · 단위 기본값 · 금액 셈), 인터넷을 부르지 않음 |
| `t_setup.cjs` | 다섯 단계 · 저장된 값으로 센 마친 단계 · 전임자 값 확인 · 이어서 할 단계 · 업데이트한 사람에게 카드 없음 · 망가진 기록 |
| `t_docspec.cjs` | 설계도 줄 머리(제목 · # 번호는 프로그램이 · 가. 1) - · 단계 · ※ 는 앞 단계 · 흐름 · 상자 · 쪽나눔 · 그림 폭 · 서식 시작 · 바꾸기 · 붙임 이어 쓰기 · 메모는 문서 밖) · 표(^ 위 합침 · < 왼쪽 합침 · 첫열 · 비율, 수가 틀리면 알림) · 열 너비(합 · 비율 · 글 길이) · 되쓰기 그대로 · 그림 · 서식 이름 맞추기 |
| `run_studio.cjs` | studio:add(자료 · 그림 · 빈 파일 알림 · 서식은 한글만) · studio:draft(차례 · 큰 제목 3개씩 나눠 쓰기 · 검사 = 4번, 휴대전화는 가명 · 기관 전화는 그대로 · 되돌림 · 고칠 줄 적용 · 못 찾은 줄 알림 · 진행 소식) · studio:build(한글 없이 .hwpx 만 · 그림 BinData · 표 · 합친 칸 · 쪽 번호 · 없는 서식 알림) · studio:save · studio:visual(K-EXAONE 은 그림 못 읽음) · 시험에서는 ORBIT_NO_HANCOM 으로 한글을 켜지 않음 |
| `t_vertex.cjs` | geminiReady(key · vertex · express, 옛 설정은 key) · 주소 모양(key · vertex global · 리전 · express · 스트림 ?alt=sse · 이상한 위치는 global · 프로젝트 ID 인코딩) |
| `run_vertex.cjs` | 잘못된 JSON(type · private_key · client_email · project_id · JSON 아님)은 한국어 오류에 아무것도 저장 안 함 · 일회용 RSA 키로 고르기(비밀 키가 local:load 에 없음 · 원본 복사 · 경로 기억 없음) · 화면의 저장이 서비스 계정 · Express 키를 지우지 못함 · 토큰 요청(form · JWT RS256 서명 · claims) → Bearer 호출(contents role) · 토큰 재사용 · 401 이면 새로 받아 한 번만 다시 · 403(API 사용 설정 · 역할) · 404 · 429 안내 · 리전 주소 · 만료 5분 전 갱신 · 동시에 불러도 토큰 1번 · 연결 확인 · Express(주소 · x-goog-api-key) · 키 방식은 그대로 · 서비스 계정 빼기 |
| `t_catalog.cjs` | https 만 · 테마 토큰만 · 의견 설문지 · OCR 지침/모델(Gemini · OpenAI) · 실제 `remote/catalog.json` |
| `t_modellist.cjs` | parseModelList(OpenAI 대화 모델만 · Gemini generateContent 만 · Claude 폐기 제외 · EXAONE) · 새것 먼저 정렬 · diffModels · 요청 머리글 · gpt-6.1/gemini-4 temperature 분류 · 기본 목록 |
| `run_modellist.cjs` | ai:listModels(OpenAI · Gemini · Claude 여러 쪽 · EXAONE 실패 안내) · 인증 머리글 · 네트워크 오류 · 키 없음 · Vertex/Express 안내 · 새 모델은 temperature 안 보냄 |
| `run_subagy.cjs` | 가짜 agy 를 PATH 앞에 둠 · 모델 거절(JSON · stderr · 긴 질문)이면 모델 없이 한 번만 다시 · 아는 모델은 그대로 · 미로그인 · 한도 · 답이 나간 뒤 · 멈춤은 다시 하지 않음 · 안내 문구 · 도구 묶기(전용 에이전트 · 막기 규칙, 못 쓰면 부르지 않음) · 검색 과정 줄 · 새 마디에 빈칸만 |
| `run_subfiles.cjs` | 첨부를 번호 이름으로 복사해 그 폴더만 읽힘(옆 폴더 · 앱 자료 막기, TEMP 바꾸기) · 원래 이름 안 보냄 · 열지 않은 파일이면 답을 버림 · 다른 파일을 열려 하면 끊음 · 덜 연 쪽 알림 · 성공 · 실패 · 멈춤 · 갑자기 꺼짐 뒤 임시 복사본 지움 · 스캔 4쪽씩 차례로 · 폴더 한 명씩 · 한도에서 멈추고 남기기 · 첨부가 있는 agy 는 하나씩 · 다른 드라이브 막기 · 이어 묻기(앞 첨부는 안 열어도 답을 살리고 알림) · 여는 쪽 세기 · 남은 OpenAI 모델 이름 · 키가 있으면 키로 |
| `t_veil.cjs` | 이름 · 번호 · 주소를 가명으로 바꾸고 되돌리기 · 조사 맞추기 · 띄어 쓴 가명 · 본디 있던 "학생1" 과 충돌 · 60명 · 한 글자씩 받기 · 더 가릴 말과 가리지 않을 말 · 시간표 번호 |
| `run_veil.cjs` | 회의록 부탁부터 .hwpx · .xlsx · .pptx · .txt 까지 · 대화 · 기안문 · 분석 · 검색 요약 · 슬라이드 · 서식 · 양식 · 문서 작업실 · 메신저 · 폴더째 정리 · 세특 · agy · 인터넷 검색 · 명단 이름이 남으면 멈춤 · 대응표가 파일에 남지 않음 |
| `run_pii.cjs` | 일꾼 스레드에서만 돌고 나가려는 시도 0건 · 본 스레드가 멈추지 않음 · 모델이 없으면 1단계로 · 1단계만 / 1+2단계 놓침과 헛짚음 · 걸린 시간 |
| `run_veil_review.cjs` | 검토에서 찾은 새는 길 — 작업실의 파일 · 학교 이름, 세특의 활동 이름과 지침, 가리지 않을 이름, 위원회의 더 가릴 이름, 사용자 서식, 양식에 홀로 남은 명단 이름, 공개 자료의 보조 탐지 |
| `t_pii_wait.cjs` | 이름 찾기 일꾼 — 멈추기를 바로 듣고, 답 없는 일꾼은 다시 띄우고, 두 번 멈추면 1단계로만 |
| `t_yearplan.cjs` | 전임자 공문 → 한 해 흐름: 날짜 정하기(시행 줄 · 폴더 · 파일 이름, 모르면 비움) · 번호와 학년도로 묶기 · 반복 찾기 · 기한(주말 · 공휴일이면 앞 평일) · 하나로 된 흐름도 · 목록 엑셀의 열 찾기 |
| `run_yearplan.cjs` | 공문 폴더 · 목록 엑셀을 골라 넣기 · 다시 넣어도 중복 없음 · 기존 업무 그대로 · 한 달을 끝내도 다음 달이 남음 · 기한 알림 · AI 를 부르지 않음 |
| `run_guide.cjs` | 새 설치의 첫 안내문 · 손대지 않은 옛 안내문만 새 글로 · 고친 공지는 그대로 (껐다 켜기) |
| `t_subguide.cjs` | 구독 연결 안내 — 상태에 맞는 단계 · 저절로 여는 때 · [다음] 막기 · 막혔을 때 글 · 공식 설치 명령 · 저장된 PATH 읽기 |
| `t_subguide_ui.cjs` | 구독 연결 안내 팝업을 가짜 React 로 그려 봄 — 확인하는 동안의 초점 · 저장된 값으로 시작 · 바뀐 칸만 저장 |
| `t_yearjob.cjs` | 공문 저장 도중 실패 · 다시 누르기에도 중복 없음 · 못 보관한 원본 수 · 나중에 켠 원문 보관 |
| `run_subguide.cjs` | 켜 둔 채로 설치한 가짜 agy 를 찾음 → 로그인 → 켜기 · 기본 서비스가 아니어도 그 구독으로 연결 확인 |
| `t_submodels.cjs` | parseAgyModels(생각 정도 떼기 · Carbon · 오케스트레이터 · Claude 제외 · 새 모델) · 구독용 기본 모델 · 연결에 맞추기(별칭 · 들고 있던 이름) · 화면별 선택 따로 저장 |
| `run_submodels.cjs` | 3.9.13 설정 올리기(Gemini · EXAONE 포함) · sub:models(실패하면 내장 목록 · 들고 있기 · 함께 물어도 한 번) · API 용 모델과 키 그대로 · 넘기기 끔 · 구독을 끈 뒤 API 로 새지 않음 |
