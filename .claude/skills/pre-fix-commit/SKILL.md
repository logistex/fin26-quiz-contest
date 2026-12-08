---
name: pre-fix-commit
description: 틀린 곳을 고치기 전에 지금 상태를 커밋하고, 보고서 증거에 쓸 정보를 출력한 뒤 멈춘다(공고 1.2절 2번)
argument-hint: <틀린 곳의 요지와 공고 근거>
---
<!-- 2026-11-29 11:54 KST -->

틀린 곳: $ARGUMENTS

아래를 차례로 실행한다. 아무것도 고치지 않는다.

1. `git status --short`로 바뀐 파일을 보인다. `.env*`나 `*쪽지용*.csv`가 목록에 있으면 멈추고 알린다
2. 바뀐 파일을 스테이징하되 `docs/4_report/`와 `docs/3_review/`는 빼고(`git add -A -- . ':!docs/4_report' ':!docs/3_review'`), `git diff --cached`에 키 모양의 문자열(`sk-`, `sb_secret_`, `eyJ`로 시작하는 긴 값, `password=`)이 없는지 확인한다
3. 다음 형식으로 커밋한다: `wip: 고치기 전 상태 - <틀린 곳의 요지>`. 본문에 공고 근거를 적는다. 바뀐 파일이 없으면 커밋하지 않고 지금 커밋을 쓴다
4. `git push`로 원격에 올린다
5. 아래를 출력한다
   - `git log -1 --oneline`의 출력
   - 한국 시각(`TZ=Asia/Seoul date "+%Y-%m-%d %H:%M"`)
   - 틀린 곳의 파일과 줄
   - 공고 근거(절과 번호)
6. 「고치기 전 커밋을 만들었음. 증거(대화 화면, 콘솔, 앱 화면)를 남긴 뒤 고치라고 알려 주십시오」라고 쓰고 멈춘다
