# NORMI RMS: database design (ERD, 3NF)

Requirements 14 and 15 of the Final Defense revisions (October 16, 2026, Group 10).

![Entity relationship diagram](ERD.svg)

The drawing is made by [`erd/generate-erd.js`](erd/generate-erd.js). Running it also **checks the
drawing**: it stops with an error if two relationship lines cross or a line runs through a table.

```
node docs/erd/generate-erd.js
```

How to read it: the crow's foot is the "many" side (the table that holds the foreign key), and two
bars are the "exactly one" side. A dashed line is an optional link (the key may be empty). The one
self-relationship, a reply pointing at the comment it answers, is drawn as an arc.

## Why it is in third normal form (3NF)

- **1NF.** Every field holds one value. Lists that used to sit inside a record have their own tables
  in the design: `USER_ROLE` (a person's roles), `RESEARCH_MEMBER` (a group's students),
  `RESEARCH_INVITE` (members invited by email who have not signed up), `PROPOSAL_FILE`,
  `CHAPTER_REVIEW` and `SCHEDULE_PANEL` (a defense's panel members).
- **2NF.** In the tables with a two-part key (`USER_ROLE`, `RESEARCH_MEMBER`, `RESEARCH_INVITE`,
  `CHAPTER_REVIEW`, `SCHEDULE_PANEL`), every other field depends on the whole key.
- **3NF.** No field depends on another non-key field. The copies that broke this were removed:

| Removed copy | Why it broke 3NF | Where the value comes from now |
|---|---|---|
| `RESEARCH.departmentId` | depends on the program, not the paper | `RESEARCH.courseId → COURSE.departmentId` |
| `USER.departmentId` (when a program is set) | depends on the program | `USER.courseId → COURSE.departmentId` (kept only for Coordinators, who have no program) |
| `USER.role` (one role) | could not hold two roles (requirement 1) | `USER_ROLE` |
| `RESEARCH.panelistIds` | a second, always-empty copy of the panel | `SCHEDULE_PANEL` |
| `RESEARCH_COMMENT.authorName` | depends on the author | `USER.name` through `authorId` |
| `RESEARCH_COMMENT.researchId` | depends on the version | `RESEARCH_VERSION.researchId` through `versionId` |
| `EVALUATION.panelistName` | depends on the panel member | `USER.name` through `panelistId` |
| `EVALUATION.totalScore` | worked out from the four scores | `score1 + score2 + score3 + score4` |

Kept on purpose:

- `AUDIT_LOG.userName` and `AUDIT_LOG.role` record who did something **at that moment**. A log must
  not change when someone later renames their account or gets another role.
- `RESEARCH_COMMENT.authorRole` is the role the author was **acting as** when they wrote it (someone
  may hold several roles: requirement 1). It is a fact about the comment, not about the person.
- `ANNOUNCEMENT.authorName` is the only author detail an announcement has (there is no author account
  link), so it is not a copy of anything.

## How the tables are stored in MongoDB

MongoDB keeps short lists inside the record they belong to. A link table **with no extra data** is
stored as a list of ids, and a small child table that only ever belongs to one parent (a paper's
files, a version's chapter reviews) is stored inside that parent. It is the same relationship as the
table in the drawing, and it is still 3NF: each value is stored once, in one place.

| Table in the ERD | Stored as |
|---|---|
| `USER_ROLE` | `users.roles` (list of role names) |
| `RESEARCH_MEMBER` | `researches.studentIds` (list; position 1 is the group leader) |
| `RESEARCH_INVITE` | `researches.invitedEmails` |
| `PROPOSAL_FILE` | `researches.proposalFiles` |
| `CHAPTER_REVIEW` | `researchversions.chapters` (one entry per chapter) |
| `SCHEDULE_PANEL` | `schedules.panelistIds` |
| every other table | its own collection (`users`, `courses`, `researchversions`, `researchcomments`, ...) |

Sign-in and file bookkeeping is not part of the drawing, because it holds no research data:
`uploadedfiles` (who uploaded each file), `signedouttokens` (sign-ins ended with Sign Out; each record
removes itself when that sign-in would have expired anyway), and the password fields on `users`
(`password`, the reset code fields, and `passwordChangedAt`, which ends older sign-ins after a password change).
`evaluations` has a unique index on (`scheduleId`, `panelistId`): each panel member scores a defense once.

Older papers may still have `researches.memberNames` (group members typed as names, before members
were linked by email). It is read-only history and is not part of the design.

## Fixing the existing data (requirement 15)

`backend/scripts/migrate-normalize.js` brings the stored data in line with this design and removes
broken records (versions, comments, defenses and scores whose paper or defense no longer exists).

```
cd backend
npm run db:migrate              # preview: lists every change, changes nothing
npm run db:migrate -- --apply   # makes a full backup first, then changes the data
```

The migration never deletes or merges accounts. Accounts with the same name are only listed, so a
person can decide which one to keep.
