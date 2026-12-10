# Revision status: Final Defense feedback (October 16, 2026, Group 10)

Software only. No thesis document was changed.

**How it was checked**
- `npm run smoke-test` (backend): **152 checks, all passed**. This includes the new revision checks in `backend/scripts/revision-checks.js`.
- `npm run lint` (frontend type check) and `vite build`: both clean.
- A browser test on a **local copy** of the Atlas data, after migrating it, using test accounts that exist only in that copy. Atlas was not changed.
- A live-update test with two users: a comment posted by one user reached the other's open page in about 20 ms.

| # | Requirement | Main files changed | Status | Notes |
|---|---|---|---|---|
| 1 | Role switcher for a person with several roles; menu, pages and permissions follow the chosen role | `backend/src/models/User.js`, `middleware/auth.js`, `controllers/authController.js` (`switchRole`), `utils/userView.js`; `frontend/src/components/Sidebar.tsx`, `App.tsx`, `api/auth.ts` | Done | One account holds several roles. "Acting as" in the menu issues a new sign-in token, so the server's permissions follow too. Tested: as Panel Member a Coordinator action is refused; after switching it is allowed. |
| 2 | Registration checkboxes for Panel, Instructor and Coordinator | `frontend/src/components/Login.tsx`, `authController.register` | Done | "I am a: Student / Faculty or staff". Faculty tick any of Panel Member, Instructor (Adviser) and Coordinator. Instructor is the Adviser role, labeled "Adviser / Instructor". |
| 3 | One account per person; a duplicate registration is refused with a clear message | `authController.register` | Done | The same email (any capitals) is refused with: "An account with this email already exists. One person can have only one account…". |
| 4 | Register as Student, Panel, Instructor or Coordinator, each with the correct menu | `Login.tsx`, `Sidebar.tsx`, `App.tsx`, `DashboardAdviser.tsx`, `DashboardPanelist.tsx` | Done | Adviser menu: Dashboard · My Student Groups · Review Papers · Consultations · Repository · Calendar. Panel menu: Dashboard · My Defenses · Papers to Review · My Scores · Repository · Calendar. |
| 5 | "Summary" → "Abstract" | `ResearchInformationForm.tsx`, `DashboardStudent.tsx`, `ResearchDetailsView.tsx`, `RepositoryView.tsx`, `DashboardAdviser.tsx` | Done | The file category "Research summary" (a kind of uploaded document, not the field) was left as it is. |
| 6 | Team members can access their research | `researchController.js` (`resolveMembers`, `updateMembers`, `linkInvitedStudent`), `utils/access.js`, `versionController.addVersion`, `routes/researchRoutes.js`; `ResearchInformationForm.tsx`, `DashboardStudent.tsx`, `ResearchGroupCard.tsx` | Done | The leader adds members by their registered student email. Members can open the paper, read comments and send versions. An email not registered yet is linked automatically when that student signs up. The leader can change members later in "Edit details". |
| 7 | Real-time updates | `backend/src/utils/realtime.js`, `middleware/liveUpdate.js`, `server.js`; `frontend/src/api/live.ts`, `App.tsx` | Done | Socket.IO on the same port as the API. Covers comments, versions, document status (papers, defenses, scores) and notifications. The message only says what changed; the page reloads it through the normal, permission-checked API. A fake token is refused. |
| 8 | Replies nested under the parent, with author and time | `models/ResearchComment.js` (`parentId`), `commentController.js`; `frontend/src/components/CommentThreads.tsx` | Done | One level of replies; a reply always stays on its parent's version. |
| 9 | Comments separated by version | `commentController.js` (`?versionId=`), `CommentThreads.tsx`, `ResearchDetailsView.tsx`, `DocumentReview.tsx` | Done | Every comment belongs to one version. The list shows "Version N only" by default, with an "All versions" option. Each version shows its comment count. |
| 10 | Clicking a comment opens its version at the highlighted spot | `ResearchDetailsView.tsx`, `DocumentReview.tsx`, `Header.tsx`, `App.tsx`, `models/SystemNotification.js`, `utils/notify.js` | Done | Also works from notifications: "Open the comment" opens the paper, version and comment. Tested in the browser: a comment on Version 1 opened Version 1 with the highlight marked. |
| 11 | Old versions viewable from the version history | `ResearchDetailsView.tsx` | Done | "Version shown" picker plus "Open This Version" in the history. An older version shows a "not the newest" notice with "Go to the Newest Version". |
| 12 | Panel can see the adviser's comments | `utils/access.js` (`isOnPanel`), `commentController.js`, `versionController.js`, `fileAccessController.js` | Done | Panel members of a paper's defense see all of its versions and comments. Panel members not on that defense are refused. This also fixes the old bug where panel members could not comment at all. |
| 13 | Panel opens the newest version by default; older ones reachable | `ResearchDetailsView.tsx`, `DashboardPanelist.tsx` ("Papers to Review") | Done | The newest version of any type (draft or defense copy) opens first. |
| 14 | ERD in 3NF, no crossing lines (arc if needed) | `docs/ERD.md`, `docs/ERD.svg`, `docs/erd/generate-erd.js` | Done | The generator checks the drawing and fails if any two lines cross or a line passes through a table. Reply-to-comment is drawn as an arc. |
| 15 | Fix the broken database and normalize it | `backend/scripts/migrate-normalize.js`, `backup-db.js` (backup taken by the migration before it changes anything); models listed above | Done | Applied to Atlas on December 9, 2026, after your approval. A second preview finds nothing left to change. Checked afterwards: all 19 accounts have a role, all 8 remaining comments are readable, and 2 scores remain. A backup was taken just before: `backend/backups/normi_rms-2026-12-09T13-45-02-104Z/`. The backup files are Extended JSON arrays, one per collection; they can be loaded back with MongoDB's `mongoimport --jsonArray` if ever needed. |

## Bugs fixed along the way
- Panel members could not comment: the old check used `Research.panelistIds`, which was always empty.
- An adviser's approval note failed to save because it had no version. It now goes on the newest version.
- Deleting a paper or a defense left its versions, comments and scores behind. They are now deleted with it (requirement 15).

## Changes in how things are stored (3NF)
- Not stored any more; looked up when needed: the comment's author name and paper id, the panel member's name on a score, the total score, and the department when a program is set.
- `Research.panelistIds` is removed. The panel is on the defense schedule.
- Deviation, explained in `docs/ERD.md`: link tables with no extra data are stored as id lists. `RESEARCH_MEMBER` is `studentIds`, `USER_ROLE` is `roles`, `SCHEDULE_PANEL` is `panelistIds`. Small child tables are stored inside their parent (`CHAPTER_REVIEW`, `PROPOSAL_FILE`). They are drawn as tables in the ERD.

## Needs your decision
1. ~~Apply the migration to Atlas~~: done (see requirement 15).
2. ~~Duplicate accounts~~: done. `gb12@gmail.com` (which has the paper "web based") was kept. `gb@gmail.com` (no paper, versions, comments or scores) and its one unused upload were deleted on December 10, 2026, after a backup: `backend/backups/normi_rms-2026-12-10T06-45-08-017Z/`. Its activity log entries were kept as history.
3. **Older papers' typed member names** (`memberNames`) are still shown but are not linked to accounts. The leader can link them by adding the members' emails in "Edit details".

## Extras removed (not asked for by the revision prompt)
- The Admin's "same name as another account" warning.
- Live updates for consultations, announcements and accounts (live updates now cover only what requirement 7 lists).
- Three permission limits: on editing any paper (`PATCH /api/research/:id`), on adding a version to any paper, and on scoring a defense you are not on (or scoring it twice). These work as they did before the revision.
- The `db:backup` / `db:restore` commands and `scripts/restore-db.js`, the `SIGNUP_LIMIT_PER_HOUR` setting, the `backend-local` test launcher, and the added README rows. The migration still backs up first (`npm run db:migrate`).
