# Program tab and lesson reader

Reference study checked 2026-12-14. This is design input for a proposed feature. The product observations below are volatile.

## Existing screens at cf54defc

The tutor's student card uses RouteTabs and the homework query parameter. GroupPage renders GroupIssues in the overview sidebar. A program belongs to a particular tutor relationship or group. A program lesson can exist before a calendar lesson is scheduled. The existing homework issue's optional lesson ID identifies a calendar lesson and must keep that meaning.

## Comparable screens

| Product and first-party source | Observed interaction | Proposed use in OVC |
| --- | --- | --- |
| [Moodle course formats](https://docs.moodle.org/503/en/Course_formats) | The course index links to named sections. A section can show its resources and activities together on one page. | Keep an ordered lesson index alongside a single lesson on wide screens. Give the reader a return to the index on narrow screens. |
| [Google Classroom materials](https://support.google.com/edu/classroom/answer/9123621) | Teachers attach materials, choose students, and save a draft or post explicitly. | Gather attachments in a private working version. Show the audience immediately before publishing. Publish the lesson and its material list together. |
| [Canvas Basics Guide, Modules](https://community.canvaslms.com/html/assets/Canvas_Basics_Guide.pdf#page=172) | The student's module view includes content published and assigned to that student. | Derive the index, lesson count and adjacent-lesson links from the reader's visible lessons. |

## Proposed screens and owner choices

Place Program beside Homework on both tutor cards. Move the group's existing homework list into the Homework tab. Keep the overview as the default group destination. The tutor can select, order and publish lessons. The learner can read each published lesson's resources and navigate to their own homework. The student entry point should show the tutor and the individual or group program.

Record the audience at publication. A new group member needs an explicit addition by the tutor. Leaving the group revokes group-program access. Recheck current membership on reads and file access. Compare the issue's original relationship recipients and the lesson's proposed recipients for exact set equality in the same tutor and target scope. Revalidate on publication and audience extension. Show a conflict before extending a lesson with incompatible homework. The tutor can link an existing issue or use the existing issuing flow and return to the lesson. Issuing homework has its usual immediate effect even while the lesson is private.

## Acceptance examples for the implementation plan

- Save an edit to a published lesson. The student continues to see the last published revision until the tutor explicitly publishes the edit.
- Publish to two current group members, add a third to the group and remove one original member. Only the retained original member can read the lesson until the tutor explicitly extends the audience.
- Reject an issue from another tutor, relationship or group, and an issue with one missing or extra recipient. A failed transaction leaves the lesson, existing links and publication state intact.
- A student can return from their submission to a visible lesson. A draft title, file address or lesson backlink never appears in student lists, navigation or exports.
- Open the individual and group tabs by direct address, switch lessons by keyboard, return from issuing homework, and repeat at a narrow viewport.

In the approved tutor view the lesson is first and occupies the available space. The ordered lesson list sits to its right. On a narrow display the index and detail are separate views. PDF, PPTX, ODP and MP4 material rows expand and collapse in the lesson. A separate download icon has an accessible name that includes the file title. Collapsing a video pauses it and preserves its position. The preview uses synthetic records. Production file delivery, retention, export and deletion require specification and integration tests with the existing files and homework services.
