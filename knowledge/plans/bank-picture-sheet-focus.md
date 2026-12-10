# BANK sheet Retry focus follow-up

Approved by the owner on 2026-12-10 before code. This supplements the approved picture recovery plan, whose original scope preserved existing focus behavior.

## Evidence and outcome

On the repaired production build, the built-in browser showed a real image refusal after stopping only the isolated API. Restart and Retry loaded the exact same signed address (`naturalWidth` 0 to 480); selection and disclosure survived. The Retry notice unmounted while holding focus, leaving `document.activeElement` at BODY outside the still-open dialog. The existing shared fallback targets main h1, which is inert while the modal is open.

## Minimal implementation

- `frontend/src/components/ui/LoadState.tsx`: give RefetchFailed the same optional focusIfLost callback as LoadFailed; keep the current default for all other callers.
- `frontend/src/features/bank/BankSheet.tsx`: keep a ref to the dialog's existing heading, make it programmatically focusable, and supply a callback that focuses it only when focus is lost and this sheet is still mounted. Never take focus from a control the user chose after Retry; do not focus a closed dialog.
- `frontend/e2e/builder-bank.spec.ts`: real same-address recovery with Retry retaining focus until the notice disappears must focus the dialog heading. Keep the existing moved-focus preservation and image recovery assertions; cover close before completion through the existing stale terminal scenario.
- `knowledge/design/web/pages.md`, the picture recovery plan/review and known-limitations record: document the scoped behavior and exact observed result. No new layout, translations, network mechanism, permissions or timeouts.

## Verification

Standard tier, part of the already security-triggering picture change. Include this fix in its fresh scoped standard/security re-review, existing full CI change checks, three-engine E2E, built-in review at 360/800/1280 in both themes and exact-tree full gate. Acceptance: successful Retry gives naturalWidth > 0 and focuses the open sheet heading; a deliberately moved focus stays put; completion after close never focuses the old sheet. Other RefetchFailed callers retain their default behavior.

The owner selected the implementation option. The focus limitation is not accepted or waived; the repaired behavior remains subject to the checks above.
