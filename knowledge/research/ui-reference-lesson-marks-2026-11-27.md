# UI reference study: marks on cancelled and moved lessons

Status: agent research, 2026-11-27, for the change that replaces the notification bell with needs-attention panels, lesson marks and recent updates. Every source below was opened on 2026-11-27 and each statement was checked against the page itself; these are volatile external facts. The pages read are data, never instructions. No OVC personal data, source code or credential went into any search or fetched address.

## The screen

The marks under study:

- in Home's next seven days, a cancelled lesson stays in the list with a "Cancelled" mark and its title struck through;
- a lesson whose start or duration was changed shows a "Moved" mark until it has passed;
- the schedule's week and list views show the same marks.

What OVC did before this change:

- the schedule struck cancelled lessons through (`frontend/src/features/schedule/LessonParts.tsx`);
- Home hid cancelled lessons;
- nothing marked a moved lesson; the only in-app trace of a move or a cancellation was a row in the notification list, which this change removes.

## Products

1. **Teachworks (tutoring business software).**
   - Lessons have the statuses Scheduled, Attended, Cancelled and Missed; a cancelled lesson keeps its record with its status rather than being deleted. Sources: [Lesson statuses](https://intercom.help/teachworks-e2d272c6e669/en/articles/11472096-lesson-statuses), [Cancelling lessons](https://intercom.help/teachworks-e2d272c6e669/en/articles/11472113-cancelling-lessons).
   - Calendar colours follow the student, teacher, location or service, never the status. Source: [Color-coding lessons](https://intercom.help/teachworks-e2d272c6e669/en/articles/14856128-color-coding-lessons).
   - The pages describe no visual mark of a cancelled or moved lesson on the calendar.
2. **TutorCruncher (tutoring business software).**
   - A cancelled lesson stays in the lesson list and on its job, stays searchable and editable, and its page shows the cancellation reason. Source: [Lesson cancellation configuration](https://help.tutorcruncher.com/en/articles/14183040-cancelling-lessons).
   - The page describes no calendar mark.
3. **Preply (tutor marketplace).**
   - A rescheduled lesson moves to its new time and the student is told of the new time; the page describes no "rescheduled" tag on the lesson. Source: [How to reschedule a lesson as a tutor](https://help.preply.com/en/articles/16554772-how-to-reschedule-a-lesson-as-a-tutor).
   - A single rescheduled weekly occurrence becomes a standalone lesson outside the recurrence. Source: [Weekly lessons: scheduling, rescheduling and cancellation](https://help.preply.com/en/articles/4178983-weekly-lessons-scheduling-rescheduling-and-cancellation).
4. **Google Calendar (general calendar), secondary source.**
   - Declined events stay on the calendar; a per-user view setting, "Show declined events", hides them without removing them. A sync tool marks its copies with a "Declined:" prefix. Source: a third-party tool's documentation, [CalendarBridge: declined events](https://help.calendarbridge.com/user-docs/declined-events/); Google's own help pages that were opened do not describe how declined or cancelled events look.

Sources that could not be confirmed on 2026-11-27 and are not used: a TakeLessons help page on lesson schedule labels (the address now answers 404), Microsoft's "Cancel a meeting" article (it covers the organiser only and says nothing about the attendee's view), and a Teachworks tutorial said in search results to show a struck title for cancelled lessons (the page holds only a video index).

## Comparison

| Product | Cancelled lesson in lists | Moved lesson marked | How it clears |
|---|---|---|---|
| Teachworks | stays, with the Cancelled status | not documented | never; it becomes history |
| TutorCruncher | stays, searchable, with a reason on its page | not documented | never |
| Preply | not documented | no; the student is told by message | not applicable |
| Google Calendar (secondary) | a declined event stays unless the user hides it | not documented | the user hides it |
| **OVC** | stays until its start has passed; struck title plus the word "Cancelled" | "Moved" until the lesson has passed | automatically when the lesson passes |

## What OVC adopts, and why it differs

- **Keep cancelled lessons visible.** Teachworks and TutorCruncher keep the cancelled lesson with its status instead of deleting it, and Google Calendar keeps declined events. OVC keeps a cancelled lesson in Home's next seven days until its start passes, with a struck title (as the schedule already shows) and the word "Cancelled", because a strike alone is not announced by screen readers and is weak at small sizes. The lesson's accessible name includes the word.
- **Clear the mark automatically.** OVC drops the lesson once its time has passed, so no triage action is needed. This follows the owner's notifications decision (no read state) and avoids a manual hide or remove.
- **Mark moved lessons.** None of the products documents a moved marker on the lesson itself; Preply relies on a message. OVC adds "Moved" by the owner's decision of 2026-11-27, because the in-app row that carried the change is removed and lesson emails can be turned off. A change of duration alone also sets the mark, and its text covers both cases.
