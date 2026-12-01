---
id: 2026-11-15_spec-before-rule-doc
kind: failure
status: active
supersedes: null
topics: [spec, plan, design-system]
decisions: [spec-change-with-rule-doc]
symptoms: ["DESIGN.md says something the spec does not", "a check fails as written but the code follows the rule document", "spec corrected after the tests ran"]
applies_to: all
source: project
symptom: "a rule document (apps/desktop/DESIGN.md) or the code follows a rule that differs from the spec's R-n or D-n"
cause: "the rule document is both a deliverable and a second copy of the spec's rules; editing it was treated as implementation, not as changing what the person agreed"
fix: "a rule that differs from the spec goes to the person first; once agreed, the spec changes in the same commit as the rule document"
check: "a commit that touches apps/desktop/DESIGN.md compares its rules with the spec's R-n / D-n or the plan and says the result on a Spec-check line (scripts/check-design-commit-msg.mjs)"
verified: 3
approved: { by: user, at: 2026-11-14 }
updated: { by: user, at: 2026-12-02, words: "지식 노트는 고쳐." }
---
## 결정
spec 의 R-n · D-n 과 다른 규칙을 규칙 문서(`apps/desktop/DESIGN.md` 등)나 코드에 넣으려면, 먼저 사람에게 정정안을 올리고 동의를 받습니다. 동의를 받으면 같은 커밋에서 spec 도 고칩니다. 동의 전에는 커밋하지 않습니다.

"PR · CI 까지 이어서 진행" 같은 지시는 이 멈춤을 면제하지 않습니다. spec 안에서 plan 만 달라지는 경우는 plan 을 고치고 한 줄로 알립니다.
## 이유
1.3.0-rc.2 감사 A-1: 아이콘 버튼 36px 등 네 가지 기준을 `DESIGN.md` 와 코드에 먼저 넣고(`032580d`, `eae2a3b`), 테스트가 "적힌 대로는 실패"한 뒤에야 정정 승인을 받았습니다(`9bfd979`). 사용자는 사후 수용으로 기록하게 했습니다(2026-11-14 "A-1. 사후 수용으로 기록해."). 데스크톱 1.3.2 에서도 대조 기록 누락이 두 번 나왔습니다(PR #142 감사 A-5, PR #144 감사 B-1).
## 적용
- `DESIGN.md` 를 건드리는 커밋은 그 규칙을 spec 의 R-n · D-n 이나 plan 과 대조하고, 결과를 커밋 본문에 `Spec-check: <R-n / D-n / plan-n> — <결과>` 한 줄로 적습니다. 이 줄이 없으면 husky commit-msg(`scripts/check-design-commit-msg.mjs`)가 커밋을 거부하고, 브랜치를 보내기 전에 Claude Code hook 이 그 브랜치의 모든 커밋을 다시 봅니다(amend · rebase 한 커밋 포함).
- 검증 항목이 설계와 어긋난 것을 발견해도 같습니다: 코드를 맞추거나 정정안을 먼저 냅니다. 검사 스크립트의 기대값을 바꾸는 것도 기준 변경입니다.
- 2026-12-02, reins 0.4 로 옮기며 0.3 의 S-n · A-n 과 `kind: change` 승인을 0.4 의 R-n · D-n · plan 과 사람의 동의로 바꿨습니다.
## 바뀌면
규칙 문서가 spec 에서 생성되도록 바뀌면(사본이 하나가 되면) 이 노트를 닫습니다.
