# Independent source review of privacy for the individual-operated beta

The inputs were the inactive RU 1 and EN 1 drafts of 2026-12-18. Review the rendered release separately. Each finding applies to both languages.

- Russian source SHA-256 `ce9dfc3e86230d813f975d1e9b5a5b6fe9c885fae7ccf9104d192d87c2774c2d`
- English source SHA-256 `6bcd009a55d41693dfed2dc9655a345465f595018ace879263578eea1674cbda`

## Evidence and currency

Checked on 2026-12-18. The dates below identify the editions actually accessible. The owner reported separate approval by counsel. This document records an independent source check, with unresolved items remaining open.

- [Federal Law 152-FZ, Ministry of Labour text](https://mintrud.gov.ru/docs/laws/130), through amendment 156-FZ of 2025-06-24. Articles 3, 5, 6, 9, 14, 18, 18.1 and 19–22 cover roles, purpose, consent, notice, security, requests, incidents and deletion. A [secondary consolidation of article 6](https://www.consultant.ru/document/Cons_doc_LAW_61801/315f051396c88f1e4f827ba3f2ae313d999a1873/) identifies a later 2026-07-26 edition.
- [Civil Code part I, Rospatent text](https://rospatent.gov.ru/ru/documents/1-civil-code-of-the-russian-federation-part-one/download), amendment list through 2023-07-24, articles 21, 26–28, 428, 435, 437 and 438. The [secondary consolidation](https://www.consultant.ru/document/cons_doc_LAW_5142/912ecd30f8655752c373ce4bde835b3832154b11/) reports the 2026-06-10 edition with changes of 2026-10-22.
- [Law 2300-I, Rospotrebnadzor copy](https://www.13.rospotrebnadzor.ru/sites/default/files/zakon_rf_ot_7_fevralya_1992_g_n_2300_i_o_zashchite_prav_potrebiteley_s_izmeneniyami_i_1.pdf), amendment list through 2023-08-04, preamble on providers under contracts for consideration. Check [Constitutional Court ruling 62-P of 2026-10-27](https://www.consultant.ru/document/cons_doc_LAW_547710/) before reliance on free access alone.
- Open. The official publication pages for [Roskomnadzor order 178 of 2022-10-27](https://publication.pravo.gov.ru/document/0001202211290004) and [order 179 of 2022-10-28](https://publication.pravo.gov.ru/document/0001202211290008) were inaccessible. The [prosecutor's explanation](https://epp.genproc.gov.ru/ru/proc_12/activity/legal-education/explain/e153603/) is corroborative only. Check current harm-assessment criteria and proof of destruction against primary texts.

**Result: incomplete.** Current primary editions could not all be established. Keep this record out of release evidence until those checks and the open points below are closed.

## Findings

- Confirmed in the reviewed copies. Article 18.1(2) requires unrestricted policy and protection information access. Verify signed-out availability at all collection points. Article 18(3) addresses notification before indirect collection subject to exceptions. A notice after the tutor submits the data is too late for that route.
- Open. Document the balance under article 6(1)(7), including minors, invitations, notes and amounts. Verify the tutor's role separately. Do not extend a name and email invitation to later processing by implication. The proposed policy omits explicit disclosure of the age band, terms version and acceptance time to be stored. Align both language versions and confirm the basis and retention before release.
- Open. Bound retention by purpose under article 5 for inactive cards, chats, transaction notes, blocked users, support and logs. Provider log limits, actual processor identities and addresses, processing instructions, location, foreign routing and backup purge after recovery require operational proof. The seven-day window includes an older anchor. Check destruction records under order 179.
- Changed. Exports are explicit in policy and consent. Verify the user's continuing entitlement to all third-party data in an export. Session and confirmation cookies are described. Recheck if identity providers or video cookies are enabled.
- Confirmed in the reviewed copies. Articles 14 and 20 support the information-request period of ten working days and a reasoned extension of at most five working days. Apply article 21 separately to correction, cessation and deletion. Limit access to tutor notes where disclosure would affect other people. Verify representative authority.
- Open. Test notification duties under article 21(3.1), including initial and follow-up reports within 24 and 72 hours respectively where applicable, and the user-facing change notice. Check registration under article 22. The terms' acceptance action and free-service status do not remove processing obligations.

## Implementation follow-up (2026-12-18)

The final scope removes age collection and automatic age checks. The earlier age-storage observation no longer applies. The terms include the advance notice as an appendix. The scope of notice for agreement version and acceptance time and the primary-source checks remain open.

## Owner disposition for 2026-12-18.2

On 2026-12-19 the owner accepted the legal review reported on 2026-12-18 for this Russian and English edition under the one-time exception in [ADR-0032](../../docs/decisions/0032-public-beta-eligibility.md). Contact references use the configured public email. This record documents the independent check and its limitations. All unresolved findings above remain open. The status change neither completes missing primary-source checks nor permits deployment.
