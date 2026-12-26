# Move PHONE after beta launch

Owner decision: 2026-12-10. The owner explicitly requested that the separate PHONE stage follow beta launch, and that a local demo be started after BANK closes. This records that approved scope; wording pending owner review.

## Outcome and boundaries

Closing and release order: BANK → FIN → BOOK → TASK → 10.4 → 10.5 → beta deployment/launch → PHONE. The desktop PWA and synthetic Web Push have an [earlier implementation order](desktop-pwa-and-web-push.md) by the owner decision of 2026-12-26. PHONE is removed from the pre-launch slice 10 sequence and closure prerequisites, not cancelled. Its detailed implementation plan and slice review follow beta launch. NFR-5.2 and ADR-0010 change only the delivery date of the separate PHONE stage. Existing mobile behavior, 360 px usability, accessibility requirements, rendered-screen review widths and automated assertions remain unchanged. The beta's hosting and deployment prerequisites still apply. Launch here means the beta is actually available to its intended users; opening the local demo is not launch. Existing pre-release verification exceptions end at the first of the two events named in [ADR-0011](../../docs/decisions/0011-tiered-verification.md#until-the-pre-release-period-ends-pending-owner-review).

TASK's closing record and later review follow-ups go to 10.4. Existing commit assignments and 10.5's cumulative security/commit coverage stay intact. Existing PHONE carry targets remain open and point to this post-beta stage; they are not silently accepted as fixed. Its future plan must enumerate those carry targets and account for changes since the beta baseline. Historical review records remain historical evidence.

## Implementation and verification

Standard tier; security trigger met because this changes agent verification policy and boundary 9/T-41. Update AGENTS.md, ADR-0011, the canonical ovc-verify skill, slice-10 and finance plans, roadmap, CRM proposal and threat model consistently. Align NFR-5.2, ADR-0010 and the UI rework plan with the deferred delivery date, preserving the historical decision and current mobile checks. No application or CI-harness behavior changes. One independent standard review and one separate security-profile review cover the complete diff. Use the normal required CI change checks and gate for the actual changed paths; do not classify this as a docs-only gate merely because the files are Markdown. The existing BANK gate/tree is kept separate and is not repeated for this decision.

Acceptance: the active slice 10 order no longer contains PHONE before 10.4; the 10.4 closing-record handoff names TASK; roadmap explicitly places PHONE after actual beta launch; existing checks and the pre-release exit trigger remain; no historical commit or unresolved limitation disappears. Documentation links and required CI checks pass before integration.

## Demo after BANK

After BANK's follow-ups and closure checks are complete and its closing state is recorded, start the local stack on the integrated revision with synthetic accounts and content. Confirm the entry page and the bank, selection and builder journeys, then give the owner the demo URL and synthetic access details. Do not expose it publicly, use real users' data, or call it a beta deployment. Coordinate the stack with other sessions and stop competing heavy checks before starting the demo. The owner's request already authorizes this local demo; no additional launch confirmation is required.
