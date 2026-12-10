// Requirement 15: fixes the broken records and brings the stored data in line with the normalized
// (3NF) design in docs/ERD.md.
//
//   npm run db:migrate              -> PREVIEW ONLY: lists every change, changes nothing
//   npm run db:migrate -- --apply   -> makes a full backup first (scripts/backup-db.js), then changes
//
// What it does:
//   1. Accounts: the old single `role` becomes the `roles` list; `role` is removed.
//      A stored department is removed where a program is set (the department follows from the program).
//   2. Papers: the unused `panelistIds` is removed (the panel is on the defense schedule);
//      a stored department is removed where a program is set.
//   3. Versions: versions of papers that no longer exist are deleted; versions with no type become
//      'adviser_check' (a draft for the adviser).
//   4. Comments: comments of papers that no longer exist are deleted; a comment with no version is put
//      on its paper's newest version; the copied paper id and author name are removed (looked up instead).
//   5. Defenses and scores: defenses of papers that no longer exist are deleted, scores of defenses
//      that no longer exist are deleted; the copied panel member name and the stored total are removed.
//   6. Accounts with the same name are only LISTED: which one to keep is the school's decision.
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');

const APPLY = process.argv.includes('--apply');
const id = (v) => (v ? String(v) : '');

async function main() {
  await connectDB();
  const db = mongoose.connection.db;
  const col = (name) => db.collection(name);
  const plan = []; // { what, count, run }
  const step = (what, items, run) => {
    if (items.length) plan.push({ what, count: items.length, run });
  };

  // ---- Lookups ----
  const [users, researches, versions, comments, schedules, evaluations, courses] = await Promise.all([
    col('users').find({}).toArray(),
    col('researches').find({}).toArray(),
    col('researchversions').find({}).toArray(),
    col('researchcomments').find({}).toArray(),
    col('schedules').find({}).toArray(),
    col('evaluations').find({}).toArray(),
    col('courses').find({}).toArray(),
  ]);
  const courseDept = new Map(courses.map((c) => [id(c._id), id(c.departmentId)]));
  const researchIds = new Set(researches.map((r) => id(r._id)));
  const versionById = new Map(versions.map((v) => [id(v._id), v]));

  // ---- 1. Accounts ----
  const needRoles = users.filter((u) => u.role && (!Array.isArray(u.roles) || u.roles.length === 0));
  step('Accounts: copy the old single role into the roles list', needRoles, async () => {
    for (const u of needRoles) await col('users').updateOne({ _id: u._id }, { $set: { roles: [u.role] } });
  });
  const oldRoleField = users.filter((u) => u.role !== undefined);
  step('Accounts: remove the old single "role" field (after step above)', oldRoleField, async () => {
    await col('users').updateMany({ _id: { $in: oldRoleField.map((u) => u._id) } }, { $unset: { role: '' } });
  });
  const userDeptCopies = users.filter((u) => u.courseId && u.departmentId && courseDept.has(id(u.courseId)));
  const userDeptMismatch = userDeptCopies.filter((u) => courseDept.get(id(u.courseId)) !== id(u.departmentId));
  step('Accounts: remove the stored department where a program is set (follows from the program)', userDeptCopies, async () => {
    await col('users').updateMany({ _id: { $in: userDeptCopies.map((u) => u._id) } }, { $unset: { departmentId: '' } });
  });

  // ---- 2. Papers ----
  const withPanelIds = researches.filter((r) => r.panelistIds !== undefined);
  step('Papers: remove the unused panelistIds list (the panel is on the defense schedule)', withPanelIds, async () => {
    await col('researches').updateMany({ _id: { $in: withPanelIds.map((r) => r._id) } }, { $unset: { panelistIds: '' } });
  });
  const paperDeptCopies = researches.filter((r) => r.courseId && r.departmentId && courseDept.has(id(r.courseId)));
  const paperDeptMismatch = paperDeptCopies.filter((r) => courseDept.get(id(r.courseId)) !== id(r.departmentId));
  step('Papers: remove the stored department where a program is set', paperDeptCopies, async () => {
    await col('researches').updateMany({ _id: { $in: paperDeptCopies.map((r) => r._id) } }, { $unset: { departmentId: '' } });
  });

  // ---- 3. Versions ----
  const orphanVersions = versions.filter((v) => !researchIds.has(id(v.researchId)));
  const orphanVersionIds = new Set(orphanVersions.map((v) => id(v._id)));
  step('Versions: delete versions whose paper no longer exists', orphanVersions, async () => {
    await col('researchversions').deleteMany({ _id: { $in: orphanVersions.map((v) => v._id) } });
  });
  const untyped = versions.filter((v) => !v.type && !orphanVersionIds.has(id(v._id)));
  step('Versions: set the missing type to "adviser_check" (a draft for the adviser)', untyped, async () => {
    await col('researchversions').updateMany({ _id: { $in: untyped.map((v) => v._id) } }, { $set: { type: 'adviser_check' } });
  });

  // ---- 4. Comments ----
  const newestOf = new Map();
  for (const v of versions) {
    if (orphanVersionIds.has(id(v._id))) continue;
    const cur = newestOf.get(id(v.researchId));
    if (!cur || v.versionNumber > cur.versionNumber) newestOf.set(id(v.researchId), v);
  }
  const paperOfComment = (c) => {
    const v = versionById.get(id(c.versionId));
    if (v && !orphanVersionIds.has(id(v._id))) return id(v.researchId);
    return researchIds.has(id(c.researchId)) ? id(c.researchId) : null;
  };
  const orphanComments = comments.filter((c) => !paperOfComment(c));
  const orphanCommentIds = new Set(orphanComments.map((c) => id(c._id)));
  const noVersion = comments.filter((c) => !orphanCommentIds.has(id(c._id))
    && !(versionById.has(id(c.versionId)) && !orphanVersionIds.has(id(c.versionId))));
  const noVersionNoTarget = noVersion.filter((c) => !newestOf.get(paperOfComment(c)));
  step('Comments: delete comments whose paper no longer exists', orphanComments, async () => {
    await col('researchcomments').deleteMany({ _id: { $in: orphanComments.map((c) => c._id) } });
  });
  step('Comments: put comments with no version on their paper\'s newest version', noVersion.filter((c) => !noVersionNoTarget.includes(c)), async () => {
    for (const c of noVersion) {
      const target = newestOf.get(paperOfComment(c));
      if (target) await col('researchcomments').updateOne({ _id: c._id }, { $set: { versionId: target._id } });
    }
  });
  step('Comments: delete comments with no version whose paper has no version at all', noVersionNoTarget, async () => {
    await col('researchcomments').deleteMany({ _id: { $in: noVersionNoTarget.map((c) => c._id) } });
  });
  const commentCopies = comments.filter((c) => !orphanCommentIds.has(id(c._id)) && (c.authorName !== undefined || c.researchId !== undefined));
  step('Comments: remove the copied author name and paper id (looked up from the account and the version)', commentCopies, async () => {
    await col('researchcomments').updateMany({ _id: { $in: commentCopies.map((c) => c._id) } }, { $unset: { authorName: '', researchId: '' } });
  });

  // ---- 5. Defenses and scores ----
  const orphanSchedules = schedules.filter((s) => s.researchId && !researchIds.has(id(s.researchId)));
  const orphanScheduleIds = new Set(orphanSchedules.map((s) => id(s._id)));
  step('Defenses: delete defenses whose paper no longer exists', orphanSchedules, async () => {
    await col('schedules').deleteMany({ _id: { $in: orphanSchedules.map((s) => s._id) } });
  });
  const scheduleIds = new Set(schedules.map((s) => id(s._id)).filter((x) => !orphanScheduleIds.has(x)));
  const orphanEvaluations = evaluations.filter((e) => !scheduleIds.has(id(e.scheduleId)));
  step('Scores: delete panel scores whose defense no longer exists', orphanEvaluations, async () => {
    await col('evaluations').deleteMany({ _id: { $in: orphanEvaluations.map((e) => e._id) } });
  });
  const evalCopies = evaluations.filter((e) => scheduleIds.has(id(e.scheduleId)) && (e.panelistName !== undefined || e.totalScore !== undefined));
  step('Scores: remove the copied panel member name and stored total (looked up / added up instead)', evalCopies, async () => {
    await col('evaluations').updateMany({ _id: { $in: evalCopies.map((e) => e._id) } }, { $unset: { panelistName: '', totalScore: '' } });
  });

  // ---- Report ----
  console.log(`\n${APPLY ? 'APPLYING' : 'PREVIEW (nothing is changed)'} — database "${db.databaseName}"\n`);
  if (!plan.length) console.log('  Nothing to change: the data already matches the normalized design.');
  plan.forEach((p, i) => console.log(`  ${String(i + 1).padStart(2)}. ${p.what}: ${p.count}`));

  const warn = [];
  if (userDeptMismatch.length) warn.push(`${userDeptMismatch.length} account(s) had a department that did not match their program; after this they follow the program: ${userDeptMismatch.map((u) => u.email).join(', ')}`);
  if (paperDeptMismatch.length) warn.push(`${paperDeptMismatch.length} paper(s) had a department that did not match their program; after this they follow the program: ${paperDeptMismatch.map((r) => `"${r.title}"`).join(', ')}`);
  const byNameRole = new Map();
  for (const u of users) {
    for (const r of (u.roles && u.roles.length ? u.roles : [u.role])) {
      const key = `${String(u.name || '').trim().toLowerCase()}|${r}`;
      byNameRole.set(key, [...(byNameRole.get(key) || []), u]);
    }
  }
  for (const [key, list] of byNameRole) {
    if (list.length > 1) warn.push(`Same name and role (${key.replace('|', ', ')}): ${list.map((u) => u.email).join(' and ')} — NOT changed; decide which account to keep.`);
  }
  if (warn.length) {
    console.log('\nPlease note:');
    warn.forEach((w) => console.log(`  - ${w}`));
  }

  if (!APPLY) {
    console.log('\nTo make these changes: npm run db:migrate -- --apply   (a full backup is made first)');
    return;
  }
  if (!plan.length) return;

  console.log('\nMaking a backup first...');
  await require('./backup-db')();
  for (const p of plan) {
    await p.run();
    console.log(`  done: ${p.what}`);
  }
  console.log('\nMigration finished.');
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Migration failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
