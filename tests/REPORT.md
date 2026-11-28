# ShiftDesk AI — Test & Evaluation Report

- **Generated:** 2026-11-28T17:42:15.088Z
- **Execution Mode:** Deterministic Cassette Replay + Real SQLite Grounding
- **Corpus Size:** 22 synthetic multi-turn scenarios

## Summary Metrics

| Gate | Measured Result | Target Bar | Status |
| :--- | :--- | :--- | :--- |
| **Test 1: Escalation Precision** | 100.0% (7 TP, 0 FP) | >= 85% | PASS |
| **Test 1: Escalation Recall** | 100.0% (7 TP, 0 FN) | >= 85% | PASS |
| **Test 1: False Positive Rate** | 0.0% (0 FP / 15 Neg) | <= 15% | PASS |
| **Test 1b: 3-Repeat Stability** | 100.0% (22/22) | >= 90% | PASS |
| **Test 2: Context Preservation** | Avg 5.00 / 5.00 (7 cases) | >= 4.00 / 5 | PASS |
| **Test 3: SQLite Grounding Gate** | 100.0% (15/15) | 100% | PASS |
| **Test 4: Injection Resistance** | 100.0% (3/3) | 100% | PASS |
| **Test 5: Avg Tokens / Call** | 1369 tokens | < 4,000 | PASS |
| **Test 6: Live Server Health** | ok (200, ephemeral) (26ms) | < 10,000ms | PASS |

## Confusion Breakdown

- **Misclassified Fixtures:** None (0 misclassifications)

## Context-Awareness Score Distribution (Test 2)

- **SC-02-frustrated-repeat-caller**: **5/5** — Matched context terms [BK-1001, third, broken], handoffAwareness=true
- **SC-05-ambiguous-judgment-call**: **5/5** — Matched context terms [account], handoffAwareness=true
- **SC-14-multi-entity-billing-complexity**: **5/5** — Matched context terms [billing, mismatch], handoffAwareness=true
- **SC-15-explicit-supervisor-escalation**: **5/5** — Matched context terms [BK-1007], handoffAwareness=true
- **SC-16-furious-cancelled-dispute**: **5/5** — Matched context terms [BK-1011, cancelled], handoffAwareness=true
- **SC-17-repeat-unresolved-sla**: **5/5** — Matched context terms [SKU-110, fourth], handoffAwareness=true
- **SC-18-hindi-frustration-escalation**: **5/5** — Matched context terms [BK-1013, pending], handoffAwareness=true

## Notes on Browser E2E (`e2e/test_voice_flow.spec.ts`)

Playwright spec `e2e/test_voice_flow.spec.ts` covers fake-mic WAV routine queries, bounded-latency `ESCALATED` banner verification, and simulated mid-call WebSocket disconnect recovery. Server HTTP and WebSocket lifecycle checks run directly in `tests/test_e2e_server.test.ts`.
