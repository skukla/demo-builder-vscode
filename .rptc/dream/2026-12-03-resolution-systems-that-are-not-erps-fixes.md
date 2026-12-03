# Resolution of review systems-that-are-not-erps-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/handlers/appBuilderComponentRemove.ts, src/features/dashboard/ui/components/integrations/removalConsequence.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-remove.test.ts, tests/features/dashboard/ui/components/integrations/removalConsequence.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the F3 fix is partial, because removing a system that is not an ERP still runs the ERP ownership pass when the integration also serves an ERP, and that pass can overwrite the remaining ERP's ownership rule with everything. | PROPOSE FIX | The pass runs only when the system removed is an ERP, read before the removal. Tested with an ERP and another system on one integration. |
