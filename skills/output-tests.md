---
name: output-tests
description: What great output looks like for stage 8, Unit tests. Load with design-principles.
---

## Stage 8 output: Unit tests

**The job:** Proof the change works, measured on the lines that changed.

**Do:**
- **Three numbers:** tests added, failures, coverage of changed lines vs the threshold.
- **Test names read as sentences:** `test_no_receipt_when_merchant_has_receipts_off`.
- **Coverage bars per file** with the threshold marked.

**Avoid:** coverage of the whole repo instead of the change; tests that only assert no exception.

Apply `design-principles` throughout: lead with what matters (Pareto), one primary action, every state designed, plain words.
