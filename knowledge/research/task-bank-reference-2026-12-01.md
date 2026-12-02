# Task bank: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public pages, revised the same day (one community service's facts removed as unused, a `robots.txt` row added for the source of the Civil Code text); decides nothing. Product behavior, prices, counts and terms are volatile; recheck before relying on them. Nothing here is a legal conclusion: the licensing section records what each source says and lists open questions for a lawyer or the owner. "FP" marks a first-party source, "TP" a third-party one; numbers refer to the source list at the end. Every page was read as data; no instruction found in a page was followed, and no OVC personal data, source code or credential went into a search or a fetched address.

## Scope and OVC baseline

The owner asked whether tutors could connect to a **task bank** and build assignments from it by subject and topic, citing the NeoFamily biology OGE bank [1] as the model, and also as a visual reference for the homework builder and the overall palette. This study covers how that bank and two comparable services organise, search, collect, share and protect tasks, what they say about reusing tasks, and the facts that matter for an OVC proposal.

OVC today ([homework specification](../specs/homework.md)):

- **Library:** each tutor's library holds materials and templates, in folders at most three levels deep; it is tutor-only, and every identifier resolves within the caller's own library or answers `404`. Search is a substring match on the normalised title across all folders; there are no subject, topic, exam line or difficulty fields ([library](../specs/homework.md#library), [listing and search](../specs/homework.md#listing-and-search)).
- **Templates and blocks:** a template is a title plus up to 100 blocks of eight types (`instruction`, `material`, `single_choice`, `multiple_choice`, `short_text`, `short_number`, `long_text`, `file`); a template can be duplicated within the tutor's own library only ([templates](../specs/homework.md#templates), [assignment blocks](../specs/homework.md#assignment-blocks)). Nothing is shared between tutors.
- **Answer visibility:** keys and explanations reach a student only by the reveal rule of the issue's policy (`never`, `after_submission`, `after_check`); points and scores never reach a student; student-facing schemas have no key fields, and a contract test asserts the key sets of every student surface ([answer visibility](../specs/homework.md#answer-visibility), [ADR-0009](../../docs/decisions/0009-owner-approved-exceptions-and-visibility.md)).
- **Residency:** every component that stores or processes user data is hosted in Russia, and third-party services outside Russia receive no personal data ([ADR-0008](../../docs/decisions/0008-hosting-and-data-residency.md)).

## robots.txt of each site, checked 2026-12-01

Each site's `robots.txt` was read before any other page of that site, and only allowed paths were fetched, with one exception recorded in its row: the `robots.txt` of the site that serves source 14 was not recorded when its page was read and was read later the same day.

| Site | What it disallows (all user agents) | Crawl-delay | Effect on this study |
|---|---|---|---|
| `neofamily.ru` [2] | any address with a query string (`*?*`), and any path containing `variants`, `smart-repeat`, `settings`, `my-classes`, `favorites` or `students-homework`; `variants-ege` is allowed again; the Yandex group adds `Clean-param` for modal, print, answers, solutions and paging parameters | none | The task-bank page `/biologiya-oge/task-bank` (no query) and the platform page `/platform` and the PDFs `/user-guide.pdf` and `/files/common_rules.pdf` are allowed and were read. The variant builder, favourites, classes and student-homework pages are disallowed and were **not** fetched; what this study says about them comes from the allowed user guide [4] and the platform page [3]. One click on "To portfolio" on the bank page opened the sign-in dialog and changed the address to a query form client-side; nothing was fetched from it. |
| `fipi.ru` [6] | a handful of Tilda service paths and news pages | none | The open-bank information page was allowed. |
| `oge.fipi.ru` (the bank itself) | no `robots.txt` (HTTP 404), so no restriction is published | none | The bank's subject list, the biology filter page and one page of its task list were read; no answer was submitted. |
| `oge.sdamgia.ru`, `bio-oge.sdamgia.ru` [10] | `User-agent: *` with no rules | none | Allowed; the pages are a JavaScript application, so they were read in a browser. The teacher page needs sign-in and was not explored further. |
| `audit-it.ru` [14] | for all user agents: `/search/`, `/my/`, `/sale/`, `/promo/`, `/top/`, `/subscribes/` and rating, view and comment sub-paths of forum, news, law and article pages; `/gk/` is not disallowed and appears only in a `Clean-param` hint for the `aid` and `ktype` parameters | none for all user agents (set only for named bots) | The article page `/gk/1259.html` is allowed under these rules. Its `robots.txt` was not recorded when the page was read and was read later the same day, in a revision of this study. |
| `skysmart.ru`, `edu.skysmart.ru`, `education.yandex.ru` | `edu.skysmart.ru` disallows `/teacher`, `/student`, `/lesson`, `/homework/new/`; `education.yandex.ru` disallows `/classroom`, `*/search*`, `/catalog/` and more | none | Robots files were read, but no page of these services was studied; see Unverified. |

## How the compared products solve it

### NeoFamily task bank (`neofamily.ru`)

Organisation and search:

- The biology OGE bank page has the heading "Task bank OGE-2027: Biology", a subject switcher at the top ("Biology (OGE)"), breadcrumbs and a count of **2,010 tasks** [1]. The platform page states 65,000 tasks over 10 subjects in one place and 47,000 in another [3].
- Filters are drop-downs above the list: **Section, Topic, Part, Line, Source**, a free-text **Search** and a "Show" button; the list has a sort ("Oldest first"), a print icon and the total [1]. The user guide adds that search tolerates synonyms and finds a task by its number [4]. No difficulty filter appears on the bank page, though the platform page mentions filtering by topic or difficulty for students [3].
- Tasks come from three sources named by the platform page: FIPI materials, published exam collections and the authors' own tasks [3]. Every one of the 15 tasks embedded in the bank page's first load cites "Открытый банк ФИПИ" (FIPI open bank) as its source in the solution [1].

The task card [1]:

- A header row of small pills: the running number, the exam line ("1 линия"), the task number (for example №83892, tinted pink), and a status ("Не выполнено", not done); on the right, "Report an error" and "Share".
- The topic ("Тема: Свойства живого"), the prompt with images, then a single answer field ("Введи ответ"), a "Check" button, a "Solution" toggle, "To favourites" and "To portfolio".
- "Solution" expands in place a bordered panel with the worked solution, the answer and the source. It needs no sign-in. The solution and answer of every listed task are already in the page's embedded data (`__NEXT_DATA__`) on first load, before any click, so the reveal is a client-side toggle, not a server decision [1].

Building a set and sharing it:

- Tasks go to "Favourites" (to return to later) or to the **portfolio**, a collection used to practise or to build a variant; as a guest, "To portfolio" opens the sign-in dialog [1, 4].
- "Create variant" offers four generation types: by exam lines, by topics, from the portfolio, or a full mock exam following the official exam structure [4].
- Teachers create groups and add students by name, then give a variant to students **by link**, rename it, print it and add comments; they review attempts, comment and award points for part 2 (extended-answer) tasks, and students can ask questions in a comment block [4]. The platform page says the bank or a ready variant can be assigned as homework "in one click", test items are checked automatically and written work is checked on the platform [3].
- The user guide does not say whether a teacher can hide answers or solutions from students [4].

Accounts and pricing:

- The bank and the variant catalogue are open without sign-in; sign-in (email and password or VK ID) is needed for variants of one's own, the "neurotest", flashcards and rating; at sign-up a user picks the role student or teacher, a name, a class, subjects and gives consent to personal data processing [3, 4].
- The platform is described as free with limited functions under the site rules, and paid use under a public offer; the page advertises courses at 5,990 ₽ and 4,490 ₽ a month [3].

### FIPI open bank of OGE tasks (`oge.fipi.ru/bank`)

- FIPI's information page links the "new version" of the open bank of OGE tasks; the page footer reads "© 2004-2026 ФИПИ. Все права защищены." and the page says nothing else about use or citation [7].
- The bank lists 14 OGE subjects plus banks for natural-science and reading literacy and a bank of assessment materials for Russian [8].
- The biology page is headed "Подбор заданий" (task selection) with filters: **codifier sections** (seven content areas), **codifier topics**, **answer type** (single choice, multiple choice, short answer, sequence, extended answer, placing terms, matching), task number, group number, a search, solved/unsolved and favourites filters, paging [8].
- A task shows the prompt, its "task properties" (codifier code, answer type, a hexadecimal task number such as 4DD940, status "not solved") and an "Answer" button. The page carries no answers: an answer is posted to the server, which checks it [9].
- The same footer copyright notice is on the bank pages [8].

### Решу ОГЭ / СДАМ ГИА (`sdamgia.ru`)

- One subdomain per subject (`bio-oge.sdamgia.ru`), with a top band of subject tabs and a left menu: About the exam, Task catalogue, Variants, For students, For teachers, School, Q&A [11].
- Monthly computer-generated practice variants; a "teacher's variant" box where a student enters the number of a work the teacher composed; a catalogue search over demo versions, banks, trial and past exams [11].
- The **variant constructor by types and topics** lists every exam line (26 for biology, grouped as short answer and extended answer) with a − / + counter per line, a "Compose variant" button and quick buttons for a typical variant [11].
- The teacher page needs sign-in [12]. Its search snippet says a teacher builds a work either by random generation or by hand from the catalogues and from the teacher's own tasks [12]; a third-party guide describes "compose homework" and "compose test" buttons and a "class journal" of results per group, all attempts included [13]. These teacher details are not first-party verified today.
- Registered users may publish their own tasks and courses in the School and For teachers sections [10].

## Comparison

| Question | NeoFamily | FIPI open bank | Решу ОГЭ | OVC today |
|---|---|---|---|---|
| Who writes tasks | Editors, FIPI bank, collections [3] | FIPI [7] | Editors and registered users [10] | Each tutor, own library only |
| Taxonomy | Subject, exam, section, topic, part, line, source [1] | Subject, codifier section and topic, answer type, task number [8] | Subject, exam line, catalogue topic [11] | Folders, title search |
| Search | Text, synonyms, task number [4] | Text search field [8] | Catalogue search, number or text [11] | Substring of the normalised title |
| Card | Prompt, one answer field, Check, Solution, favourite, portfolio [1] | Prompt, properties, Answer [9] | Not opened | Blocks, preview without keys |
| Collecting | Portfolio → variant by lines, topics, portfolio or mock [4] | Favourites [8] | Counter per exam line [11] | Template built block by block |
| Sharing to students | Link; groups [4] | None | Variant number; classes [11, 12] | Issue to own students and groups |
| Answers before reveal | In the page data on load [1] | Server-side check, no key in page [9] | Not verified | Never in student schemas |
| Reuse terms | Personal non-commercial use on the platform; copying barred [5] | "All rights reserved" footer [7, 8] | Copying barred, link allowed [10] | No sharing |

## Licensing and rights (facts, not conclusions)

- **NeoFamily** site rules, edition of 18.11.2026 [5]: the operator or third parties hold the exclusive rights to the materials, tasks included; users may use them for personal, non-commercial purposes within the platform; copying, reproducing, distributing, adapting or making derivative works is barred unless the law allows it without consent; quotation is allowed within Civil Code article 1274 with author and source; automated downloading and access to the API outside the site and app are barred; users may not post platform materials or publicly available answers. Users keep rights in their own content and license it to the operator for the platform's purposes.
- **СДАМ ГИА** "Copyright" page [10]: users may publish only common knowledge, their own work or work whose authors allow free non-commercial educational use; publication on the site grants nobody the right to republish elsewhere; copying of rubricators, tasks, answers, explanations and solutions is barred, while linking is allowed; the footer reads "© Гущин Д. Д., 2011—2026" [11].
- **FIPI**: the information page and the bank carry only the footer "© 2004-2026 ФИПИ. Все права защищены." [7, 8]; no page read today states terms for reuse of bank tasks.
- **Civil Code article 1259**, edition shown as of 10.06.2026 [14]: point 6 excludes from copyright official documents of state and local government bodies (laws, other normative acts, court decisions and other legislative, administrative or judicial materials) and their official translations; point 5 excludes ideas, methods and ways of solving tasks. Whether tasks of the FIPI open bank count as such official documents is **not settled by any source read today**; a third-party answer found in search treats task collections and task texts as literary works [15].
- **NeoFamily's bank reuses FIPI tasks** under its own restrictive rules [1, 5]; whether those rules can restrict a task whose source is the FIPI bank is an open question, not answered here.

## Facts relevant to an OVC task-bank proposal

- **Sources of tasks.** Three models appear: an editorial bank (NeoFamily, FIPI), user-contributed content inside one service (СДАМ ГИА's teacher tasks), and a mix that cites an external official bank as the source (NeoFamily citing FIPI). An OVC bank could hold a tutor's own tasks, tasks a tutor chooses to share with other tutors, or third-party tasks; the third kind depends on the open licensing questions below. Sharing between tutors would be new: today every library row belongs to one tutor ([library](../specs/homework.md#library), [ADR-0005](../../docs/decisions/0005-tutor-centric-domain.md)).
- **Taxonomy.** Every bank studied files tasks by subject plus an exam structure (line or task number, part) and a topic tree; FIPI uses the official codifier, СДАМ ГИА the exam line, NeoFamily both plus source. OVC's audience is adult students of private tutors ([product overview](../../docs/product.md)), for whom exam lines may not apply; a subject + topic tree with free tags would cover both, which is an option, not a decision.
- **Storage and import formats.** None of the services offers a documented export or import format on the pages read: NeoFamily and СДАМ ГИА bar copying [5, 10]; FIPI tasks are HTML with MathML and images served per page [8, 9]. An import from them would mean scraping, which NeoFamily's rules bar [5]. OVC's own block JSON ([block schema](../specs/homework.md#block-schema)) would be the natural storage for bank tasks; mapping FIPI answer types onto OVC blocks is partial: single and multiple choice, short answer and extended answer map to `single_choice`, `multiple_choice`, `short_text` and `long_text`; sequence, matching and placing terms have no OVC block today.
- **Search by subject and topic.** OVC's library search is a substring of the title [listing and search](../specs/homework.md#listing-and-search); a bank would need indexed subject, topic and line fields and full-text search of prompts, which are new data-model fields.
- **Protection of answer keys.** NeoFamily ships solutions and answers in the page data before the reveal [1], FIPI checks answers on the server and never sends the key [9]. OVC already follows the FIPI pattern for issued work (separate student schemas, reveal rule, contract test); a bank adds a new surface: bank entries must stay tutor-only, and a task taken from a bank into a template and then issued must keep the snapshot and visibility rules ([the snapshot](../specs/homework.md#the-snapshot)). A bank shared between tutors also lets one tutor's students' keys be known to every tutor with bank access, which the threat model would need to consider.
- **Residency.** A connected third-party bank would be an outbound service; if it is outside Russia or receives any user data, ADR-0008 forbids it. A bank imported once and hosted by OVC avoids outbound calls.

## Design notes for the builder and the palette

Observed on the NeoFamily bank page at 1440 px wide in light mode, and from its stylesheet [1]:

- **Frame.** A narrow left icon rail (logo, avatar, then nine section icons, the active one in a dark filled circle) that can expand into a sidebar; a top bar with a rounded subject switcher on the left and cart, "Sign in" and a dark filled "Register" pill on the right; content in a card with large rounded corners on an off-white page (`#f9f8fb`), max width about 1,560 px.
- **Filters versus list.** Filters are **above** the list, not in a side column: two rows of rounded drop-downs (Section, Topic, Part, Line on the first row, Source and a wide Search on the second) and a "Show" button that stays muted until a filter changes. The list is a single column of full-width task cards, each a white rounded panel with generous padding; the sort control and the total sit on one line above the first card.
- **Header actions.** The page title sits left; on the right an outlined pill "Create variant" (the one primary action, with a plus icon) and two quieter pills, "Favourites" and "Portfolio" (a bag icon). The portfolio works like a basket: each card's "To portfolio" adds the task, and "Create variant → from portfolio" turns the basket into a variant [1, 4].
- **Add-to-set on the card.** The answer field and "Check" sit bottom left; "Solution", "To favourites" and "To portfolio" sit bottom right as outlined pills with icons, all the same weight. There is no visible count on the portfolio button for a guest.
- **Colour.** Mostly neutral: dark violet-grey text and filled buttons (`#302a3e`), white panels, light borders. Colour appears in small doses: a pastel per **subject** (biology green `#cde0a4`, Russian yellow `#f9e489`, chemistry blue-grey `#d4ddee`, history peach `#f5c6aa`, English blue `#7cb8e0`), a pink tint on the task number pill, a violet tertiary (`#725fb6`), and semantic success green, warning amber and error red. The vividness is low: pastels and one dark accent, not saturated brand colours.
- **Type and density.** Rounded geometric display type for headings and Nunito-family text; small pills for metadata; medium density: one task per screen height when the prompt has a picture, three or four when it is text only.
- **Dark mode.** The stylesheet defines a full dark token set (page `#1b1625`, panels `#231f2e`, the same pastel subject colours slightly deeper), switched by a `dark` class with a stored choice and a light default; no theme switch was visible to a guest on the bank page, so where the user turns it on is unverified.
- **For contrast**, СДАМ ГИА is denser and older in style: a band of bordered subject tabs, a plain left text menu, blue link-like buttons in a grid of variant numbers, and a long table of − / + counters per exam line for the constructor, with display advertising between header and content [11]. The FIPI bank is a plain form of select boxes above an iframe list [8].

## What OVC could adopt / where it differs (options, not decisions)

- **Option: a basket instead of block-by-block building.** NeoFamily's portfolio → "Create variant" flow [1, 4] and СДАМ ГИА's per-line counters [11] build a set from search results. OVC could let the builder's "Add block" panel offer "From bank" or "From library" next to new blocks, adding a copy of a stored task as a block. This differs from OVC's builder today, which only creates blocks.
- **Option: subject, topic and line fields with filter drop-downs above the list**, as on NeoFamily and FIPI [1, 8], instead of only folders. The OVC library would keep folders, so both would need to coexist.
- **Option: an OVC-hosted, tutor-contributed bank** with an explicit licence on contribution. This needs a decision record, a data-model change and a threat-model update (cross-tutor sharing of keys), and it changes ADR-0005's per-tutor ownership.
- **Option: pastel subject colours and one dark accent** as a palette reference [1], with a matching dark token set. This would feed the visual redesign, not this proposal.
- **Differs: keys never in the page.** OVC keeps FIPI's server-side pattern [9], not NeoFamily's client-side reveal [1]; the student preview and student schemas carry no key.
- **Differs: no third-party bank connection** that sends user data or runs outside Russia (ADR-0008); a bank's content would be imported and hosted by OVC, if the licence allows.
- **Differs: no student-side self-check on bank tasks.** OVC's students meet tasks only as issued work, under the reveal rule; NeoFamily's open "Check" and "Solution" on every card [1] have no OVC counterpart.

## Open questions for the owner

The owner answered these on 2026-12-01; his answers, and the questions still open for the lawyer, are in [proposal 0009](../../docs/proposals/0009-task-bank.md). As asked at the time of the study:

- Which sources should an OVC bank hold: only each tutor's own tasks made findable by subject and topic, tasks tutors share with each other, or third-party tasks (FIPI, publishers)?
- If third-party tasks: may FIPI open-bank tasks be copied into OVC, a free service whose tutor accounts anyone with a confirmed email can open, and shown to its tutors? The sources read today give only an "all rights reserved" footer [7, 8] and the general rule of Civil Code article 1259 point 6 [14]; a lawyer's answer is needed before any import.
- Is the bank tied to Russian school exams (OGE, EGE lines), while OVC targets adult students, or should the taxonomy be subject + topic + free tags?
- Which answer types beyond OVC's eight blocks are needed (sequence, matching, placing terms appear in FIPI's taxonomy [8])?
- Should NeoFamily's palette (pastel per subject, one dark accent, full dark set) be taken into the visual redesign as a reference, given that the redesign plan already fixes tokens?

## Unverified

- NeoFamily's variant builder, groups and student-homework pages themselves, which `robots.txt` disallows; their description comes from the user guide [4] and the platform page [3] only.
- The values listed under NeoFamily's "Source", "Part" and "Line" filters (the drop-down did not render its options during the check), and where its dark theme is switched on.
- СДАМ ГИА's teacher tools beyond a search snippet [12] and a third-party guide [13]; whether its task pages ship answers before the reveal; its licence agreement at `/licence`, not opened.
- Skysmart and Yandex Uchebnik teacher libraries: only their `robots.txt` files were read; no page was studied.
- A user-content activity service at `wordwall.net`: its `robots.txt`, terms and community page were read on 2026-12-01, and their facts were removed from this study in its revision of the same day as unused by the proposal.
- FIPI's legal status and any official statement on reuse of open-bank tasks; not found on the pages read.

## Sources

1. NeoFamily — Task bank OGE-2027: Biology — <https://neofamily.ru/biologiya-oge/task-bank> — FP — checked 2026-12-01 — read as page, embedded data and stylesheet; rendered at 1440 px.
2. NeoFamily — robots.txt — <https://neofamily.ru/robots.txt> — FP — checked 2026-12-01.
3. NeoFamily — Free exam preparation platform — <https://neofamily.ru/platform> — FP — checked 2026-12-01 — two different task counts on one page.
4. NeoFamily — User guide (revision of 09.11.2026) — <https://neofamily.ru/user-guide.pdf> — FP — checked 2026-12-01.
5. NeoFamily — Site rules (edition of 18.11.2026) — <https://neofamily.ru/files/common_rules.pdf> — FP — checked 2026-12-01.
6. FIPI — robots.txt — <https://fipi.ru/robots.txt> — FP — checked 2026-12-01; `oge.fipi.ru/robots.txt` answered 404 the same day.
7. FIPI — Open bank of OGE tasks (information page) — <https://fipi.ru/oge/otkrytyy-bank-zadaniy-oge> — FP — checked 2026-12-01.
8. FIPI — Open bank of test tasks, subject list and biology selection page — <https://oge.fipi.ru/bank/index.php?proj=0E1FA4229923A5CE4FC368155127ED90> — FP — checked 2026-12-01.
9. FIPI — Open bank task list page (biology, first page) — <https://oge.fipi.ru/bank/questions.php?proj=0E1FA4229923A5CE4FC368155127ED90&page=0&pagesize=10> — FP — checked 2026-12-01 — no answer submitted.
10. СДАМ ГИА — Copyright — <https://bio-oge.sdamgia.ru/copyright> — FP — checked 2026-12-01; `robots.txt` of `oge.sdamgia.ru` and `bio-oge.sdamgia.ru` read the same day.
11. Решу ОГЭ — Biology home page with the variant constructor — <https://bio-oge.sdamgia.ru/> — FP — checked 2026-12-01 — read in a browser.
12. Решу ОГЭ — For teachers — <https://oge.sdamgia.ru/teacher> — FP — checked 2026-12-01 — sign-in required; content from a search result snippet only.
13. Infourok — Composing tests in СДАМ ГИА and Решу ЕГЭ — <https://infourok.ru/sostavlenie-testov-v-sistemah-sdam-gia-i-reshu-ege-462072.html> — TP — checked 2026-12-01 — search result only, not opened; likely outdated.
14. Civil Code of the Russian Federation, article 1259 (edition shown as of 10.06.2026) — <https://www.audit-it.ru/gk/1259.html> — TP — checked 2026-12-01; its `robots.txt` read the same day in a later revision of this study — verify against an official text before relying on it.
15. Pravoved — Copyright in physics or mathematics problems — <https://pravoved.ru/question/2181121/> — TP — checked 2026-12-01 — search result only, not opened; an opinion, not a source of law.
