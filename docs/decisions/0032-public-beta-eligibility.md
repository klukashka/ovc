# ADR-0032: Eligibility and legal texts for the free public beta

- Status: owner decision on 2026-12-18, wording pending owner review
- Decider: project owner
- Amends [ADR-0024](0024-legal-documents-and-student-data.md) and [ADR-0005](0005-tutor-centric-domain.md) for public beta registration only.
- Related: [student proposal](../proposals/0003-students-aged-14-and-over.md)

## Context

The free beta is offered by an individual. On 2026-12-18 the owner reported that counsel approved both languages of the agreement, privacy policy, separate consent and advance notice and participation at ages 14–17 without a separate action by a representative. This reports the owner's confirmation. It does not authorise deployment, web push or video.

## Decision

The agreement requires tutors to be at least 18 and students at least 14. At the owner’s direction, ask no age question, collect no age band and make no automated age decision. This supersedes the age-band approach in proposal 0003. At 14–17, accepting the terms also states that a representative knows and agrees, except for students with full legal capacity. Do not collect a birth date, a parent account or scanned evidence. This is a declaration, with no independent identity verification. A representative's objection is handled through support. The data processing checkbox remains distinct.

Use the version displayed by the registering client. Reject stale terms and consent before processing an invitation or tutor code. Persist the terms version and server time atomically with the user and consent. No backfill or invented acceptance for existing accounts. Use an empty database for this beta. Existing installations need a separate transition decision. Test accounts remain synthetic.

## Alternatives

Awareness alone would allow a student to continue despite objections. Separate parent onboarding adds personal data and is outside this approved model.

## Consequences

Serve contact and processor details from explicitly enabled server configuration. Keep invitations subject to advance notice before data entry. Resolve retention, actual provider contracts, safety reporting, security review and operator disclosure before activation. Existing deployment checks remain in force.

Keep real external providers off until the legal texts cover external identity data. Require a public operator profile for the non-test SMTP API. Synthetic local tests may run without a published profile.

## Review decision for version 2026-12-18.2

On 2026-12-19 the owner authorised reviewed status for the Russian and English terms, privacy policy and consent in this edition only. The review date is the date the owner confirmed counsel's approval of the underlying texts and the model for students aged 14–17, 2026-12-18. The owner approved the reference to the server-configured email on 2026-12-19. The agreement includes the advance notice for students.

For this version the owner accepts that legal review as an exception to the complete primary-source comparison in the [legal page rules](../../knowledge/design/web/pages.md#legal-documents). The independent records preserve their incomplete results. Confirm the notice for version and acceptance timestamps, provider details, retention, pre-entry notice and other open items before public use. External sign-in and video remain outside this approval. No CI check is waived. Merging and enabling public traffic require separate decisions.
