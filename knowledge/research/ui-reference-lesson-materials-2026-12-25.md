# Lesson materials in the full form and the schedule draft

Status: design study, 2026-12-25. First-party product observations are volatile. This is a proposal for review, not a change to the application.

## Comparable workflows

- [Google Classroom, Create an assignment](https://support.google.com/edu/classroom/answer/6020265?hl=en-EN), checked 2026-12-25. The attachment area distinguishes Drive from a local upload. Give OVC's two existing sources explicit names and equally prominent controls. Omit video and external integrations.
- [Microsoft Teams for Education, Create an assignment](https://support.microsoft.com/en-us/education/assignments/create-an-assignment-in-microsoft-teams), checked 2026-12-25. Existing OneDrive resources and local files can be chosen while composing the assignment. Keep the lesson draft visible and show the resulting attachments together. Document creation and class-level permissions are outside this flow.
- [Apple Schoolwork, About class files and iCloud Drive](https://support.apple.com/en-ae/guide/schoolwork-teacher/phxd943e905d/ios), checked 2026-12-25. Assignment files remain organized in the class storage. Explain persistence before the upload. OVC keeps the resource in the tutor's library even if the draft is discarded. Avoid implying that removing a lesson link deletes the resource.

## Proposed interaction

Use the same materials field in both forms. Put the count beside its heading. Offer «Из библиотеки» and «С устройства» immediately. Keep folder navigation and search inside the optional library picker. On the narrowest screens stack the two controls. Show the file title, status and a labelled remove button in one row per attachment. Keep the current limit of 20. Removing the link must not delete the library file. If upload progress is unavailable, use an indeterminate status. Keep focus and selections on picker cancellation and preserve the lesson draft on failure. The isolated local prototype uses simulated files only.
