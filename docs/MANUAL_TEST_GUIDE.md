# NORMI RMS: step-by-step manual test guide

Follow the parts in order: later parts use the accounts and the paper made in earlier ones.
Tick each box as you go. If a step does not match "You should see", write down the step number and what happened.

The numbers in **[brackets]** are the Final Defense revision requirements (1–15) that the step checks.

---

## Part 0. Before you start

### 0.1 Start the system
The database was reset again on December 10, 2026, after the fixes. It holds only the 12 test accounts below,
plus the departments, programs, rooms and school years. Everything you create while testing is saved in it.
(The data from the earlier test run is kept in a backup: `backend/backups/normi_rms-2026-12-10T10-36-38-269Z/`.)

**After the December 10 fixes, everyone has to sign in again once:** sign-ins made before the update no longer work.

Open **two** PowerShell windows in the `normi-rms` folder.

**Window 1: the backend** (leave it open):
```powershell
cd backend; npm run dev
```
Wait for `Server running on port 5100 (live updates on)` and `MongoDB connected`.

**Window 2: the frontend** (leave it open):
```powershell
cd frontend; npm run dev
```
Open **http://localhost:3100** in your browser.

### 0.2 Test accounts
Every account is already approved. The passwords are in **NORMI-RMS-Accounts.docx** (in the PAPA P folder).
All of them belong to the College of Information Technology, BS in Information Technology.

| Who | Email | Used in |
|---|---|---|
| Test Admin | admin@test.local | Parts 2, 13 |
| Test Coordinator | coordinator@test.local | Part 11 |
| Test Adviser One | adviser1@test.local | Parts 5, 7, 8, 10 (the group's adviser) |
| Test Adviser Two | adviser2@test.local | Spare adviser (an adviser who is not this group's) |
| Test Panel One | panel1@test.local | Parts 11, 12 (on the panel) |
| Test Panel Two | panel2@test.local | Part 11 (on the panel) |
| Test Panel Three | panel3@test.local | Part 12 (not on the panel) |
| Test Faculty (Adviser + Panel + Coordinator) | faculty@test.local | Part 3 (role switcher, 3 roles); third panel member in Part 11 |
| Test Group Leader | leader@test.local | Parts 5, 6, 8, 9 |
| Test Group Member One | member1@test.local | Part 6 |
| Test Group Member Two | member2@test.local | Part 6 (added later) |
| Test Outsider Student | outsider@test.local | Parts 6, 11, 16 (not in the group) |

In Part 1 you will also register new people, to test registration.

### 0.3 Two people at the same time
The browser remembers one sign-in. To be two people at once (needed in Parts 8 and 9), use a **normal window**
for one person and a **private/incognito window** (Ctrl+Shift+N in Chrome/Edge) for the other.

### 0.4 A file to upload
Have a small **PDF** ready that contains some text (for example a 2-page chapter). A second PDF (or the same one
renamed) is needed later for Version 2. Only PDF and Word (DOCX) files are accepted.

---

## Part 1. Sign-in page and registration [2, 3, 4]

- [ ] **1.1** Open http://localhost:3100.
  *You should see:* "Sign in to your account" with Email, Password, "Show password", "Forgot your password?",
  **Sign In** and **Register**.
- [ ] **1.2** Press **Sign In** with a wrong password for leader@test.local.
  *You should see:* an error. You stay on the sign-in page.
- [ ] **1.3** Press **Register**. Choose **Faculty or staff**.
  *You should see:* three checkboxes: **Panel Member**, **Instructor (Adviser)**, **Coordinator**. **[2]**
- [ ] **1.4** Register a faculty member with **two roles**:
  Full name `Faculty Two Roles`, email `faculty2@test.local`, tick **Panel Member** and **Instructor (Adviser)**,
  choose a Department and a Program, type a password twice, press **Register**.
  *You should see:* "You are registered… An Admin needs to approve your registration first." **[2, 4]**
- [ ] **1.5** Register again with the **same email in capitals** (`FACULTY2@TEST.LOCAL`), this time as a Student.
  *You should see:* "An account with this email already exists. One person can have only one account…" **[3]**
- [ ] **1.6** Register a **Coordinator only**: `coord2@test.local`, Faculty or staff, tick only Coordinator,
  choose a Department.
  *You should see:* no Program is asked for a Coordinator; registration succeeds. **[4]**
- [ ] **1.7** Register a **Student**: `newstudent@test.local`, Student, Department and Program.
  *You should see:* success. **[4]**
- [ ] **1.8** Try a password shorter than 8 characters, and two passwords that do not match.
  *You should see:* the form refuses and tells you why.
- [ ] **1.9** Try to sign in as `newstudent@test.local` **before** approval.
  *You should see:* you cannot sign in yet; the message says it is waiting for approval.

---

## Part 2. Admin: approving and managing accounts

Sign in as **admin@test.local**.

- [ ] **2.1** Menu shows: Dashboard · Manage Accounts · Research Repository · Defense Schedule.
- [ ] **2.2** **Dashboard → Overview** shows counts of accounts, coordinators and defenses.
- [ ] **2.3** Open **Pending Accounts**.
  *You should see:* the 3 people from Part 1. `Faculty Two Roles` shows **both** "Panel Member" and
  "Adviser / Instructor". **[2]**
- [ ] **2.4** Press **Details** on one person. Check name, email, role, department and program. Close it.
- [ ] **2.5** Press **Approve** for all three.
  *You should see:* "… account was approved" and the list becomes "No one is waiting for approval". Each approved
  person finds a "Welcome to NORMI RMS" notification when they first sign in.
- [ ] **2.6** Register one more throwaway student (`reject.me@test.local`), then **Reject** it here.
  *You should see:* it disappears and that email cannot sign in.
- [ ] **2.7** Open **Active Accounts**. Use the filters **Students / Advisers / Panels / Coordinators** and the
  search box (search `Two Roles`).
- [ ] **2.8** Press **Edit** on `newstudent@test.local`, change the name, **Save Changes**.
  *You should see:* "The account was saved." and the list updates. (There is no phone field in this form.)
- [ ] **2.9** Open **All Defenses** (empty for now; you will come back after Part 11).

---

## Part 3. Role switcher [1]

Sign out, then sign in as **faculty@test.local** (Test Faculty, the account with **three** roles:
Adviser, Panel Member and Coordinator). (The `faculty2@test.local` you registered in Part 1 has two roles.)

- [ ] **3.1** *You should see:* the menu shows an **"Acting as"** choice with **Adviser / Instructor**,
  **Panel Member** and **Coordinator**.
- [ ] **3.2** Note the menu for the current role, then switch to each of the other two roles in turn.
  *You should see:* each time, the menu, the page title and the home page change.
  - Adviser menu: Dashboard · My Student Groups · Review Papers · Consultations · Research Repository · Defense Schedule
  - Panel Member menu: Dashboard · My Defenses · Papers to Review · My Scores · Research Repository · Defense Schedule
  - Coordinator menu: Dashboard · Research Repository · Schedule Defenses
- [ ] **3.3** Refresh the browser (F5).
  *You should see:* you are still acting as the role you chose.
- [ ] **3.4** Sign in as coordinator@test.local and as leader@test.local.
  *You should see:* **no** "Acting as" choice for people with one role. **[1, 4]**
  - Coordinator menu: Dashboard · Research Repository · Schedule Defenses
  - Student menu: Dashboard · My Research · Research Repository · Defense Schedule

---

## Part 4. Profile and password

Signed in as any test account:

- [ ] **4.1** Press your name at the top right.
  *You should see:* "Profile & Settings" with name, email, role, department, program and account status.
- [ ] **4.2** **Change Password**: try the wrong current password (refused), then a new password under 8
  characters (refused), then a correct change (accepted). Sign out and sign in with the new password.
  *Also:* if the same person was signed in in another window, that window is signed out at its next action.
- [ ] **4.3** On the sign-in page, press **Forgot your password?** and enter the account's email.
  *You should see:* the same "If that email has an account…" message for **every** email, whether or not it has an
  account, and even if the email could not be sent.
  *Note:* the code is emailed, so this needs an account with a **real** email address (mail to @test.local is not
  delivered). Register one in Part 1, approve it, then try it. The sending Gmail account must be set up in
  `backend/.env` with a Google **App Password** (see the end of this guide). Check it with
  `cd backend; npm run test-email`. Enter the code and a new password. The old password stops working.

---

## Part 5. Student: adding the research [5, 6]

Sign in as **leader@test.local** (Test Group Leader).

- [ ] **5.1** Dashboard says "You have not added your research yet". Press **Add My Research**.
- [ ] **5.2** Step 1 fields: Research title, **Abstract**, Your adviser, Keywords.
  *You should see:* the field is called **Abstract**; the word "Summary" does not appear. **[5]**
- [ ] **5.3** Fill in: title `Manual Test Paper`, an abstract, adviser **Test Adviser One**, keywords
  `testing, web`. Press **Continue to Step 2**.
- [ ] **5.4** Step 2: in the group members box type `member1@test.local, notyet@test.local`.
  (`notyet` has not registered yet.) **[6]**
- [ ] **5.5** File type **Main document**, press **Choose a File** and pick your PDF.
  *You should see:* the file in "Files you added (1)". Try a `.txt` or image file too: it is refused.
- [ ] **5.6** Press **Send My Research Title**, then **Yes, Send My Research Title**.
  *You should see:* the dashboard shows the paper as **Submitted**. Under "Your research group" you see:
  you (Group leader), **member1** (Member) and **notyet@test.local** (Not signed up yet). **[6]**
- [ ] **5.7** Press **Open My Research**.
  *You should see:* "Version 1 (draft) — newest", the paper shown in the reader, and the "All versions sent" list.

---

## Part 6. Group members [6]

- [ ] **6.1** Sign in as **member1@test.local**.
  *You should see:* the same paper on their dashboard. They can open it, read it, and see its comments.
- [ ] **6.2** As member1, on **My Research** press **Send a New Version** and upload a PDF.
  *You should see:* it becomes **Version 2**. (Members, not only the leader, can send versions.)
- [ ] **6.3** As member1, on the Dashboard press **Edit Details**.
  *You should see:* title, abstract and keywords can be changed, but "Group members" is greyed out with
  "Only your group leader can change the group members." Press Cancel.
- [ ] **6.4** Register `notyet@test.local` as a Student and approve it as Admin. Sign in as notyet.
  *You should see:* the paper is already on their dashboard; nobody had to add them again.
- [ ] **6.5** Sign in as **leader@test.local**, press **Edit Details**, add `member2@test.local` to the member
  emails, **Save My Changes**.
  *You should see:* Test Group Member Two appears in "Your research group", and member2 now sees the paper.
- [ ] **6.6** Again in **Edit Details**, remove `notyet@test.local` and save.
  *You should see:* notyet disappears from the group and can no longer open the paper. Put them back the same way.
- [ ] **6.7** Sign in as **outsider@test.local** (not in the group).
  *You should see:* the outsider's dashboard does not show this paper, and they cannot open it.

---

## Part 7. Adviser: reviewing

Sign in as **adviser1@test.local** (Test Adviser One).

- [ ] **7.1** **Dashboard** shows the group's activity.
- [ ] **7.2** **My Student Groups**: choose the group.
  *You should see:* group details, the history, a "Chapter by chapter" table and "Your decision".
- [ ] **7.3** **Review Papers**: choose `Manual Test Paper`.
  *You should see:* the **newest** version opens; you can pick another version under "Shown now".
- [ ] **7.4** **Highlight comment:** in the paper, select (drag over) a sentence, type a comment, **Post Comment**.
  *You should see:* the sentence is highlighted and the comment is listed with your name and role.
- [ ] **7.5** Post a normal comment without highlighting anything.
- [ ] **7.6** **Consultations → Schedule a Meeting**. Open the **Student** list.
  *You should see:* only the students of your own groups (not the outsider).
  Pick a student, a date and time, and a topic → **Confirm Meeting**.
  *You should see:* "The meeting was set. The student has been told." The meeting is listed as **Approved** (an
  adviser's own meeting needs no approval), and there is no made-up meeting link. The student gets a notification.

---

## Part 8. Live updates [7]

Use **two windows** (Part 0.3): the **student leader** in a normal window, the **adviser** (adviser1@test.local) in a private window.

- [ ] **8.1** In the student window open **My Research** and leave it open. Do **not** refresh.
- [ ] **8.2** In the adviser window, post a comment on the newest version.
  *You should see, in the student window within a second or two:* the comment appears, the version's comment
  count goes up, and the notification bell shows a new notification. No refresh.
- [ ] **8.3** In the student window, reply to it (Part 9). The adviser's open page shows the reply without refreshing.
- [ ] **8.4** In a third sign-in (or after switching), have **member1** send a new version.
  *You should see:* the new version appears in the leader's "All versions sent" list without refreshing.

---

## Part 9. Comments: replies, versions, clicking [8, 9, 10, 11]

Signed in as the **student leader**, on **My Research**:

- [ ] **9.1** Under a comment press **Reply**, type an answer, **Send Reply**.
  *You should see:* the reply is indented **under** that comment, with your name, role and time. **[8]**
- [ ] **9.2** Press **Reply** on the same thread again (there is one Reply button per thread) and send a second answer.
  *You should see:* it also sits under the same top comment (one level of replies). **[8]**
- [ ] **9.3** The Comments box shows **"Version N only"** by default.
  *You should see:* only that version's comments. Press **All versions**: every comment, each labelled with its
  version. **[9]**
- [ ] **9.4** In "All versions sent", check that each version shows its own comment count. **[9]**
- [ ] **9.5** Press a comment that belongs to an **older** version (or its **Open Version N** button).
  *You should see:* that version opens, scrolled to the paper, with the highlighted text marked. **[10]**
- [ ] **9.6** Press the **notification bell**, then **Open the comment** on a comment notification.
  *You should see:* the paper opens on the right version at that comment. **[10]**
- [ ] **9.7** Use **Version shown** to pick an older version, or press **Open This Version** in the history.
  *You should see:* "Version N, an older version" with a notice that it is not the newest, and a
  **Go to the Newest Version** button that takes you back. **[11]**
- [ ] **9.8** On a highlighted comment, press **Show in the paper**: the reader jumps to the highlight.

---

## Part 10. Adviser decision

As **adviser1@test.local** → **Review Papers** → the paper → **Your decision**:

- [ ] **10.1** Choose **Ask for changes**, write a message, send, confirm.
  *You should see:* the student's paper shows **Revision Required**, and the student gets a notification.
- [ ] **10.2** Have the student send a new version, then choose **Approve** with a message.
  *You should see:* status **Approved by Adviser**. The message appears as a comment on the **newest** version.
- [ ] **10.3** (Optional, use a second paper) **Reject** shows the student that the paper was rejected.

---

## Part 11. Coordinator: defenses and announcements

Sign in as **coordinator@test.local**.

- [ ] **11.1** **Dashboard** shows "1 paper needs a defense date" with `Manual Test Paper`, plus counts
  (students, papers waiting, defenses scheduled, papers in the Repository).
- [ ] **11.2** **Post a new announcement**: Title, Message, Topic → **Post Announcement**.
  *You should see:* "The announcement was posted. Everyone can see it." and it under "Announcements you have posted".
  Sign out: it shows under **Announcements** on the sign-in page. Sign in as the leader and as panel1: it shows on
  their Dashboards too. Then, as the Coordinator, delete it (you are asked "Delete this announcement?").
- [ ] **11.3** **Schedule Defenses → Schedule a Defense**:
  Research paper `Manual Test Paper`, Type **Proposal Defense**, a date, start and end time, a Room,
  Adviser **Test Adviser One**, and exactly **3 panel members**: **Test Panel One**, **Test Panel Two** and
  **Test Faculty (Adviser + Panel + Coordinator)**. Leave **Test Panel Three** out. → **Save Defense Schedule**.
  *You should see:* when the form opens, **no** panel member is ticked ("0 of 3 chosen"). After saving: it on the
  **Month Calendar** and in **List of All Defenses**, the paper's status becomes **Scheduled**, and the students,
  the 3 panel members and the adviser are all notified.
- [ ] **11.4** Try to save with only 2 panel members, or with an end time before the start time.
  *You should see:* **Save Defense Schedule** stays disabled. For the time, "The end time must be later than the
  start time." shows under End time.
- [ ] **11.5** Book a second defense in the **same room at the same time**.
  *You should see:* a scheduling problem warning.
- [ ] **11.6** Open a defense → **Change Date or Details**, change the time, save.
  *You should see:* "The defense was saved." The **Status** list offers only Scheduled and Cancelled (a defense
  becomes Completed on its own when all 3 panel members have scored it). The group, panel and adviser are told
  about the new time.
- [ ] **11.7** **Title hearing:** choose a student marked "no research yet" (for example Test Outsider Student) with type
  **Title Hearing**. It saves without a paper.
- [ ] **11.8** **Cancel Defense** on the title hearing, then **Delete Defense** on it.
- [ ] **11.9** Use **Show room**, **Today** and the previous/next month arrows.

---

## Part 12. Panel Member: reviewing and scoring [12, 13]

Sign in as **panel1@test.local** (or faculty@test.local acting as **Panel Member**).

- [ ] **12.1** **My Defenses** lists the defense from 11.3.
- [ ] **12.2** **Papers to Review** shows `Manual Test Paper` with "Newest: Version N", the number of versions and
  adviser comments. Press **Open Newest Version**.
  *You should see:* the **newest** version opens first. **[13]**
- [ ] **12.3** *You should see:* the **adviser's comments** and the students' replies. **[12]**
- [ ] **12.4** Use **Version shown** to open an older version, then return to the newest. **[13]**
- [ ] **12.5** Post a comment as the panel member. The students see it (live, if their page is open).
- [ ] **12.6** Sign in as a panel member who is **not** on this defense (**panel3@test.local**). *You should see:* the paper is not in their "Papers to Review", and they have nothing to score.
- [ ] **12.7** Score the defense as **panel1**: **My Defenses** → **Score This Defense**.
  *You should see:* the four score boxes are **empty** and the recommendation says "Choose your recommendation…".
  Enter the four scores (Problem and background /20, Related studies and method /30, System design and
  database /30, Questions and presentation /20), choose a recommendation, add comments → **Review and Save Scores**
  → confirm.
  *You should see:* "Total: X out of 100" in the confirmation, then "Your scores were saved." and the score under
  **My Scores**. The defense still shows as **Scheduled**: the other 2 panel members have not scored yet.
- [ ] **12.8** Score it as **panel2** and as **faculty@test.local** (acting as Panel Member) too.
  *You should see:* after the **third** score the defense moves to **Finished**, and the students and the adviser
  get a "defense result" notification. The panel's decision is the recommendation most of them gave (if all three
  differ, the strictest one). For this **Proposal Defense**:
  - decision **Passed** → the paper goes back to **Under Review** (the group continues with their adviser toward
    the final defense);
  - any other decision → **Revision Required**.
  A passed **Final Defense** makes the paper **Completed**, which puts it in the Repository.
- [ ] **12.9** (Optional) Schedule a **Final Defense** for the same paper, have the 3 panel members pass it.
  *You should see:* the paper becomes **Completed** and now appears in the Research Repository.
- [ ] **12.10** As Admin, **Dashboard → All Defenses**: filter by department, date, adviser, panel member, room, status.

---

## Part 13. Research Repository

- [ ] **13.1** As **Admin** → **Research Repository** → **Add Paper to Repository**: fill title, abstract,
  department, program, school year, adviser, keywords and a PDF → **Publish**.
  *You should see:* the paper in the Repository.
- [ ] **13.2** As a **student**, open the Repository: search by title, keyword or abstract; filter by department,
  program, school year and keyword. Open/download the published PDF.
- [ ] **13.3** *You should see:* only **finished** papers are listed. `Manual Test Paper` does not appear while it
  is still in progress.
- [ ] **13.4** Sign in as a Student and check there is **no** "Add Paper to Repository" button.

---

## Part 14. Defense Schedule page (every role)

- [ ] **14.1** As the student, adviser and panel member, open **Defense Schedule**.
  *You should see:* tabs **Coming up / Finished / Cancelled** with counts and the "Type of defense" filter. The
  **search box** appears only when more than 4 defenses are listed, and the **Cards / Table** switch only for the
  Admin and the Coordinator (they see every defense). **Clear Search and Filters** resets them.

---

## Part 15. Notifications

- [ ] **15.1** For each of these, check that the right person gets a notification (bell count goes up):
  new comment, reply, new version, adviser decision, defense scheduled (students, the 3 panel members and the
  adviser), defense time changed, defense result, meeting set, account approved.
- [ ] **15.2** Open the bell and press a notification. It takes you to the related page (for a comment: **Open the comment**).

---

## Part 16. Security spot checks

- [ ] **16.1** A pending account cannot sign in (Part 1.9).
- [ ] **16.2** The outsider student cannot see or open the group's paper (Part 6.7).
- [ ] **16.3** A Student has no Manage Accounts, Schedule Defenses or Review Papers menu items.
- [ ] **16.4** Copy a file's address from the browser and open it in a private window without signing in.
  *You should see:* it does not open. Files are private and need a short-lived link.
- [ ] **16.5** Sign out. Press the browser's Back button. *You should see:* you are not signed in.
- [ ] **16.6** As **outsider@test.local**, open the Research Repository and the Defense Schedule.
  *You should see:* only finished papers; the group's paper that is still in progress is not listed anywhere.
- [ ] **16.7** The rules that no screen can show (for example, that an outsider's request to rename a paper or
  to score a defense is refused, and that a signed-out sign-in stops working) are checked by the automatic tests in
  Part 18.

---

## Part 17. ERD and database [14, 15]

- [ ] **17.1** Open `docs/ERD.svg` (double-click it, or open it in a browser).
  *You should see:* all tables in the normalized (3NF) design, **no crossing lines**, and the "reply to" link
  on RESEARCH_COMMENT drawn as an arc. **[14]**
- [ ] **17.2** Read `docs/ERD.md` for the explanation of each table and the 3NF choices. **[14]**
- [ ] **17.3** Check the real database without changing it (this uses the normal `.env`, so it reads Atlas; it changes nothing):
  ```powershell
  cd backend; npm run db:migrate
  ```
  *You should see:* "PREVIEW (nothing is changed)" and "Nothing to change: the data already matches the
  normalized design." **[15]** (The one leftover found in the December 10 test was cleaned up with
  `npm run db:migrate -- --apply`, after a backup.)
- [ ] **17.4** Optional overview of what is stored:
  ```powershell
  cd backend; npm run db:check
  ```

---

## Part 18. Automatic tests (optional)

```powershell
cd backend; npm run smoke-test
```
*You should see:* `ALL CHECKS PASSED` (222 checks). It uses its own temporary database.

```powershell
cd frontend; npm run lint
```
*You should see:* no errors.

---

## Part 19. Finishing

- Press **Ctrl+C** in both windows to stop the system.
- Everything you created stays in the database. To start over with only the 12 test accounts, ask for the
  database to be reset again (a backup is made first).
- Fill in the **Test record** page and keep it with your results.

## Known behaviour to expect (not errors in your test)
- **Forgot your password?** only delivers the code when the sending Gmail account works. On December 10 Gmail
  refused the saved sign-in (`EMAIL_USER` / `EMAIL_PASS` in `backend/.env`). To fix it, the owner of that Gmail
  account turns on 2-Step Verification, makes a new **App Password** (Google Account → Security → App passwords),
  puts the 16 letters in `EMAIL_PASS` (no spaces), restarts the backend, and checks with `npm run test-email`.
  The page never shows whether an email has an account, so the same message appears even while email is broken.
- After the December 10 update everyone must sign in again once.
