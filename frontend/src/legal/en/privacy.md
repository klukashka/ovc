---
version: 2026-12-18.1
date: 2026-12-18
status: draft
---

**Draft.** This text is a draft for review. It has not been checked against the law and is not published. The places marked "[verify: …]" need checking against the current editions of the laws; the operator fills in the fields in square brackets.

**Translation.** This is an English translation of the Russian privacy policy. The Russian text is the binding version.

**1. General provisions.**

- This policy covers personal data processing in the free OVC closed beta. The operator is the individual identified at the top of this document.
- The operator is the only operator of all personal data in the service, including the data tutors enter about their students. A tutor is a user of the service, not an operator, and the service does not process data on a tutor's behalf.
- The current edition of the policy is always available on the service's privacy policy page. Its version and date are shown above the text.
- The policy is issued under item 2 of part 1 and part 2 of article 18.1 of Federal Law No. 152-FZ "On Personal Data". [verify: the edition of article 18.1 and the requirements for publishing the policy on a website]

**2. Terms.**

- Personal data, processing, operator and processor have the meaning Federal Law No. 152-FZ gives them.
- A tutor is a user who teaches, creates student cards, invites students and issues work.
- A student is a user who studies with one or more tutors.

**3. Legal grounds.**

- The consent of the data subject (item 1 of part 1 of article 6 of Federal Law No. 152-FZ), given at sign-up.
- The user agreement, to which the user is a party (item 5 of part 1 of article 6).
- For the name and email a tutor enters before a student signs up, the legitimate interests of the operator and the tutor (item 7 of part 1 of article 6), supported by the tutor's warranty in the user agreement that the student agreed to be invited. [verify: whether this ground applies and the balance of interests]

**4. Purposes and data.**

- Accounts and sign-in: name, email, password hash, profile photo, language, timezone, sessions; against password guessing, keyed hashes of IP addresses and emails in attempt counters. Kept until the account is deleted and 30 days more, then deleted; unconfirmed accounts 7 days; an account the operator blocked until the operator unblocks, restores or deletes it, with no bound.
- Expired and revoked sessions are deleted after a day; email requests (address confirmation, password reset) and their links 7 days after the request.
- Student cards and invitations: the card's name, email and the tutor's notes. These data come from the tutor, not from the student (part 3 of article 18). An unaccepted card's email is erased after 90 days; withdrawing an invitation or merging cards erases the name, email and notes at once; removing an unconfirmed or pending link erases its name, and the email and notes move to a new card. The retention of an unaccepted card's name and notes, of an ended card's name, email and notes (kept until the student's or the tutor's final deletion) and of the card left after the deletion of a student account with an unconfirmed link: [period to be set]. After a student's account is deleted, the name in the tutor's records is replaced with a fixed label and the notes are erased.
- Relationships with tutors, tutor-code requests and blocked requesters, groups, schedule and lessons.
- Video lessons on the conferencing server: from the service, the display name, an opaque identifier, the role and the lesson's presentation file; from participants' browsers, IP addresses, audio, video and screen, and the room's chat and whiteboard, live and not recorded. The conferencing server's logs are kept up to 14 days. The presentation file's retention on the conferencing server: [period to be set].
- Chats, files and chat presence. A deleted user's messages are shown from a "Deleted user" for the 30 days before the final deletion. The chat of a discarded link (removed, dropped or expired) is kept until its final erasure, which has no fixed deadline. [verify: whether a period without a fixed bound is acceptable]
- Homework, answers and reviews: answers and reviews published to the student, points and scores visible only to the tutor. Work stays readable after the lessons end.
- Service email, email preferences and undeliverable marks from the mail provider; the stream of undeliverable events is kept for the shortest period the provider allows. In-app notifications are kept 90 days.
- Administration: account blocking and the operator's audit trail.
- The export of a user's own data on request: the archive holds what the user can read in the service, including other people's data visible to them. It is kept at most 3 days and deleted earlier when data in it stop being available in the service. [verify: whether the export changes the purpose and needs a mention in the consent]
- Logs and security, including minimal records of unfinished file cleanup; database logs are kept up to 14 days.
- The retention of the reverse proxy's logs, the operator's audit trail and the application's diagnostic logs: [to be set in the deployment plan].

**5. Processors.**

- [cloud provider, address]: hosting of the application, database, backups and file storage.
- [mail provider, address]: sending service email; its message logs are kept at most 30 days. [verify: the provider's confirmation of this retention]
- [conferencing host provider, address]: hosting of the self-hosted conferencing server.
- Each processor acts on the operator's instruction and only within it.

**6. Localization.**

- All databases holding personal data of Russian citizens are located in Russia (part 5 of article 18). Personal data are not transferred abroad.

**7. Cookies and local storage.**

- OVC uses a session cookie. If you choose Yandex ID or VK ID, additional temporary cookies bind sign-in to the browser and return you to the page you chose. They last up to five minutes. The registration confirmation cookie lasts up to one day.
- The chosen provider receives the browser request and confirms an account identifier. OVC stores the provider name and identifier for future sign-ins. You verify your email separately with OVC. You can disconnect linked providers when setting a password through an OVC email.
- Language, theme and sidebar state are kept in the browser's local storage.
- The conferencing client may use its own session cookies on its subdomain. [verify: which cookies]
- The service uses no analytics or trackers.

**8. The data subject's rights and how to use them.**

- A user may obtain information about the processing, require correction, blocking or destruction of data, withdraw consent and complain to the authority that protects the rights of data subjects.
- Requests go to the operator’s email address shown at the top of this document. The operator answers within 10 working days, extendable by 5 working days with notice. [verify: the response terms in the current edition of articles 14, 20 and 21]
- An account can be deleted in the service's settings.

**9. A tutor's notes.**

- The notes a tutor keeps about a student are the student's personal data. They may be disclosed to the student on a lawful request. [verify: the extent of disclosure]

**10. Minors.**

- Tutors must be 18 or older and students at least 14. The user agreement sets out the conditions for students aged 14–17. OVC does not request a date of birth or passport at sign-up or verify age against identity documents.
- Accepting the agreement does not by itself establish a lawful basis for processing a minor’s data. A legal representative may contact the operator about the child’s data before or after sign-up. Do not send identity documents in the first message. [verify: pre-invitation processing, authority checks and request handling]

**11. Security measures.**

- The operator applies legal, organisational and technical measures to protect personal data, including encrypted connections, access control and backups.

**12. Incidents.**

- On an unlawful transfer of personal data, the operator notifies the authority in the manner and terms the law sets. [verify: part 3.1 of article 21]

**13. Destruction.**

- Data are deleted automatically when the periods above end. Files are deleted with their last reference. Backups are kept in a 30-day window and never older than 31 days. [verify: how destruction is confirmed]

**14. Changes to the policy.**

- The operator may change the policy. A new edition applies from its publication unless it says otherwise. Users learn of changes in the service. [verify: how users are notified]
