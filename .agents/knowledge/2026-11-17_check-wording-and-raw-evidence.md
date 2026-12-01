---
id: 2026-11-17_check-wording-and-raw-evidence
kind: failure
status: active
supersedes: null
topics: [plan, verification, evidence]
decisions: [raw-file-per-command, mismatch-stops-the-pass, run-the-check-before-trusting-it]
symptoms: ["a check's expected text never appears in the tool's real output", "go test -run prints 'no tests to run' and the check is marked passed", "a gate log keeps only exit=0", "a manual check is passed on one sentence from the user"]
applies_to: all
source: project
symptom: "a verification item of the plan is reported as passed although its wording does not match the raw output, or its evidence is a summary"
cause: "the verification was written without ever being run; at verification time the agent is runner and judge, and reads a mismatch as 'means the same, so pass'"
fix: "run each verification command once while writing the plan; keep one raw file per command; judge each sub-condition against file:line; a mismatch stops the pass and goes to the person"
check: "before reporting a verification item as passed: every expected string is found with grep -F in a raw file, and every test it names exists (go test -list)"
verified: 5
approved: { by: user, at: 2026-11-17, words: "P-3. 인용" }
updated: { by: user, at: 2026-12-02, words: "지식 노트는 고쳐." }
---
## 결정
- **plan 을 쓸 때:** `## 검증`에 적는 명령은 지금 트리에서 한 번씩 돌려 봅니다. 명령 · 스크립트 · 경로 · 인용한 테스트 이름이 있는지, 기대 문자열이 실제 출력 형식과 맞는지 대조하고, 못 돌린 것(구현 뒤에만 의미 있는 것, 수동 확인)은 그렇다고 적습니다. `go test -run` 은 대상 테스트가 있는 패키지에만 겁니다(`./...` 전체에 걸면 다른 패키지가 `no tests to run` 을 냅니다).
- **증적:** 명령 하나 = 원본 파일 하나. 첫 줄 `$ 명령`, 본문은 stdout · stderr 전체, 끝 줄 `exit=N`. 디렉터리에 `00-context.txt`(SHA · 시각 · `git status`). `| wc -l`, `grep`, `tail` 같은 발췌 · 집계는 원본을 남긴 뒤 따로 둡니다. 릴리스 뒤 배포 확인(태그 · 이미지 · `:latest` · 스모크)도 같은 형식입니다. 임시 파일을 덮어쓰지 않습니다.
- **실패한 실행의 원본도 남깁니다.** 조건을 잘못 준 실행 · 환경 탓에 무효인 실행도 지우지 않고 다른 이름으로 두고, 판정에 쓰지 않는다고 적습니다.
- **화면 검사 전에 실행 조건을 확인합니다.** 렌더러 개발 서버가 실제로 떴는지(시작 메시지) 확인하고, 앞선 시험이 남긴 서버 · 프로세스가 포트를 잡고 있지 않은지 봅니다. 확인 못 하면 시작하지 않습니다.
- **판정:** 검증 항목마다 기대 조건을 하위 항목으로 쪼개 "기대 / 원본 파일:줄 / 일치 · 불일치 · 미확인"을 완료 보고에 적습니다. 한 칸이라도 일치가 아니면 통과로 적지 않습니다.
- **불일치:** 제품은 맞는데 검증 문구가 틀렸으면 plan 을 고치고 한 줄로 알린 뒤 같은 원본으로 다시 판정합니다. 검사에 맞추려고 테스트 이름을 바꾸거나 기대값을 바꾸는 것은 기준 변경이므로, spec 을 벗어나면 사람에게 먼저 올립니다.
- **수동 확인:** 사람에게 확인한 기기 · 빌드와 하위 조건을 하나씩 받아 적습니다. 답에 없는 조건은 미확인으로 둡니다.
## 이유
서버 0.1.1 · 0.1.1-rc.1 · 0.2.0, 데스크톱 1.3.1 · 1.3.2 감사에서 다섯 번 지적됐습니다. 실제 사례:
- govulncheck v1.9.0 은 보고가 0건이면 결과 부분에 절별 제목(`=== Symbol Results ===` 등)이 없고 `No vulnerabilities found.` 로 끝납니다(기대 문구는 보고가 있을 때의 형식이었음).
- `go test -run '<이름>'` 은 맞는 테스트가 없어도 `testing: warning: no tests to run` 과 함께 exit 0 입니다. spec 003 의 없는 테스트 이름이 spec 004 로 복사됐습니다.
- `-e '…'` 안의 SQL 작은따옴표, better-sqlite3 13 의 `prebuilds/<platform>.node` 처럼 명령 · 경로가 실제와 다르면 미리 돌려 봐야만 드러납니다.
- 게이트 로그를 파일 하나에 덮어써 `exit=0` 만 남았고, `git diff | wc -l` 은 앞 명령의 종료 코드를 잃습니다.
- 남은 정적 서버가 포트를 잡아 화면 검사의 실행 조건을 어겼고, 조건을 잘못 준 첫 시도의 원본을 지운 적이 있습니다(데스크톱 1.3.2).
## 적용
- 2026-12-02, reins 0.4 로 옮기며 고쳤습니다. 0.3 의 spec 검사(V-n), qa-designer 위임, V-n 에 `설계:` · `사전 실행:` 줄을 요구하던 pre-commit 검사(`scripts/check-spec-checks.mjs`)는 없앴습니다. 0.4 에서는 검증을 plan 의 `## 검증`이 다루므로 위 결정은 그 항목에 적용합니다.
