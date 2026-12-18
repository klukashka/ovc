# Independent review of the consent text for the free beta

Scope: owner-approved Russian and English version 1 dated 2026-12-18, before frontend formatting. Status: incomplete primary-source verification. No deployment approval.

## Findings

- Confirmed in RU and EN. The text separates the person's data consent from accepting the contract. It explicitly excludes advertising, unrestricted dissemination and recording. Users may withdraw without deleting the account. Continued processing is limited to an independent lawful basis.
- Confirmed in RU and EN. An individual does not give consent on a representative's behalf. If OVC instead relies on consent given by a representative, verify their authority under Article 9(1). Preserve evidence of the specific declared consent and time under Article 9(3).
- Open. The lists omit the new age band and terms acceptance metadata. Identify each operation's basis. Where relying on consent, align the lists, purposes and duration with the real data path. Where relying on another ground, document it in the policy and keep withdrawal effects distinct. Do not condition registration on unrelated optional processing.
- Open. Confirm links to the exact privacy and terms versions, availability of the operator and processor identities before the action, refusal of a stale or absent version, and termination on withdrawal when no separate basis applies. The ordinary checkbox does not establish compliance with a legal requirement for written consent under Article 9(4).

## Edition and evidence limits

Checked on 2026-12-18. The official consolidated legislation service and publication portal did not return the requested texts during this review. The following comparison uses the accessible reproductions and order summaries. Verification against current official editions remains open for every finding. This record does not establish completion of the primary-source requirement in the [legal page specification](../design/web/pages.md#legal-documents).

- [Civil Code Part I](https://www.consultant.ru/document/cons_doc_LAW_5142/), edition 2026-06-10 with changes dated 2026-10-22. Articles 21, 26–28 and 428, 435, 437–438 cover capacity, adhesion, offer and acceptance. Review any replacement programme, mandatory terms or fees separately.
- [Federal Law 152-FZ](https://www.consultant.ru/document/cons_doc_LAW_61801/), edition 2026-07-26. Articles 5, 6 and 9 govern purpose, proportionality, grounds and separate consent. Articles 14, 18, 18.1 and 20–22 concern access, third-party collection, safeguards, response, deletion and notification.
- [Consumer Protection Law 2300-1](https://www.consultant.ru/document/cons_doc_LAW_305/), edition 2025-12-28 with changes dated 2026-10-27. The preamble defines the service provider in terms of remunerated performance. The proposed platform access is free. Preserve mandatory rights and reassess the actual business model before introducing charges.
- Roskomnadzor [Order 178 of 2022-10-27](https://www.consultant.ru/law/hotdocs/78099.html) and [Order 179 of 2022-10-28](https://www.consultant.ru/law/hotdocs/78098.html), summaries dated 2022-11-29. The harm assessment and proof of destruction require operational evidence. Current official clauses and amendments remain unverified.

The supplied texts contained no literal verification markers. Confirmed items record a comparison of the two versions and cited editions only. Open items require resolution before this record may support a publication decision.

## Implementation follow-up (2026-12-18)

The final scope removes age collection and automatic age checks. The earlier age-storage observation no longer applies. The terms include the advance notice as an appendix. The scope of notice for agreement version and acceptance time and the primary-source checks remain open.

## Owner disposition for 2026-12-18.2

On 2026-12-19 the owner accepted the legal review reported on 2026-12-18 for this Russian and English edition under the one-time exception in [ADR-0032](../../docs/decisions/0032-public-beta-eligibility.md). Contact references use the configured public email. This record documents the independent check and its limitations. All unresolved findings above remain open. The status change neither completes missing primary-source checks nor permits deployment.
