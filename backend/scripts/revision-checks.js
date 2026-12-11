// Checks for the Final Defense revisions (October 16, 2026, Group 10). Run as part of
// `npm run smoke-test` (see smoke-test.js), against a throwaway in-memory database.
// Models are loaded inside the function: they must be loaded after src/config/db.js has registered
// the plugin that gives every record an `id`.
module.exports = async function revisionChecks(ctx) {
  const User = require('../src/models/User');
  const Research = require('../src/models/Research');
  const ResearchVersion = require('../src/models/ResearchVersion');
  const ResearchComment = require('../src/models/ResearchComment');
  const SystemNotification = require('../src/models/SystemNotification');
  const {
    request, assert, dept, course, adviserToken, studentToken, researchId, draftId,
    panelistTokens, coordinatorToken, adminToken, secondStudent, otherPanelist, uploadAs, mainDocFor,
  } = ctx;
  // Sign-ups are limited to 10 per hour per address, and the main test has already used some. These
  // checks run on a second copy of the server (same database), which starts with its own fresh limit.
  for (const file of ['../src/server', '../src/routes/authRoutes']) delete require.cache[require.resolve(file)];
  const server = require('http').createServer(require('../src/server'));
  await new Promise((resolve) => server.listen(0, resolve));
  const login = async (email, password) => (await request(server, 'POST', '/api/auth/login', { email, password })).body;
  const activate = (email) => User.updateOne({ email }, { status: 'active' });

  console.log('\n--- Req 2, 3, 4: registration with role checkboxes, one account per email ---');
  const multi = await request(server, 'POST', '/api/auth/register', {
    name: 'Multi Role Faculty', email: 'multi@test.local', password: 'multi-pass-1',
    roles: ['panelist', 'coordinator'], departmentId: dept._id,
  });
  assert(multi.status === 201, 'a person registers as both Panel Member and Coordinator -> 201');
  const multiUser = await User.findOne({ email: 'multi@test.local' });
  assert(JSON.stringify(multiUser.roles) === JSON.stringify(['panelist', 'coordinator']), 'both ticked roles are saved on the one account');
  const mixed = await request(server, 'POST', '/api/auth/register', {
    name: 'Mixed', email: 'mixed@test.local', password: 'mixed-pass-1', roles: ['student', 'panelist'], departmentId: dept._id, courseId: course._id,
  });
  assert(mixed.status === 400, 'Student cannot be combined with another role -> 400');
  const duplicate = await request(server, 'POST', '/api/auth/register', {
    name: 'Multi Again', email: 'MULTI@test.local', password: 'multi-pass-2', roles: ['adviser'], departmentId: dept._id, courseId: course._id,
  });
  assert(duplicate.status === 409 && /only one account/i.test(duplicate.body.message), 'the same email (any capitals) is refused with a clear message -> 409');
  const instructor = await request(server, 'POST', '/api/auth/register', {
    name: 'An Instructor', email: 'instructor@test.local', password: 'instr-pass-1', roles: ['adviser'], departmentId: dept._id, courseId: course._id,
  });
  assert(instructor.status === 201, 'an Instructor (the Adviser role) can register -> 201');

  console.log('\n--- Req 1: one account, several roles, switch between them ---');
  await activate('multi@test.local');
  const multiLogin = await login('multi@test.local', 'multi-pass-1');
  assert(multiLogin.user.role === 'panelist' && multiLogin.user.roles.length === 2, 'after sign-in the person acts as their first role and sees both roles');
  const asPanelist = await request(server, 'PATCH', `/api/research/${researchId}/status`, { status: 'Scheduled' }, multiLogin.token);
  assert(asPanelist.status === 403, 'acting as Panel Member, a coordinator-only action is refused -> 403');
  const switched = await request(server, 'POST', '/api/auth/switch-role', { role: 'coordinator' }, multiLogin.token);
  assert(switched.status === 200 && switched.body.user.role === 'coordinator' && switched.body.token, 'switching to Coordinator gives a new token -> 200');
  const asCoordinator = await request(server, 'PATCH', `/api/research/${researchId}/status`, { status: 'Scheduled' }, switched.body.token);
  assert(asCoordinator.status === 200, 'acting as Coordinator, the same action is allowed -> 200');
  const notMine = await request(server, 'POST', '/api/auth/switch-role', { role: 'admin' }, multiLogin.token);
  assert(notMine.status === 403, 'nobody can switch to a role they do not hold -> 403');
  const meAfter = await request(server, 'GET', '/api/auth/me', null, switched.body.token);
  assert(meAfter.body.user.role === 'coordinator', 'the chosen role is remembered by the token');
  await request(server, 'PATCH', `/api/users/${multiUser._id}`, { roles: ['panelist'] }, adminToken);
  const removedRole = await request(server, 'GET', '/api/auth/me', null, switched.body.token);
  assert(removedRole.body.user.role === 'panelist', 'when the Admin takes a role away, an older token falls back to a role still held');

  console.log('\n--- Req 6: every group member can open the research ---');
  const leader = await request(server, 'POST', '/api/auth/register', {
    name: 'Group Leader', email: 'leader@test.local', password: 'leader-pass-1', roles: ['student'], departmentId: dept._id, courseId: course._id,
  });
  const mate = await request(server, 'POST', '/api/auth/register', {
    name: 'Group Mate', email: 'mate@test.local', password: 'mate-pass-1', roles: ['student'], departmentId: dept._id, courseId: course._id,
  });
  assert(leader.status === 201 && mate.status === 201, 'two students register');
  await activate('leader@test.local');
  await activate('mate@test.local');
  const leaderLogin = await login('leader@test.local', 'leader-pass-1');
  const mateLogin = await login('mate@test.local', 'mate-pass-1');
  const adviser = await User.findOne(User.roleFilter('adviser'));
  const group = await request(server, 'POST', '/api/research', {
    title: 'Group Access Test', abstract: 'Checks that members are linked.', adviserId: String(adviser._id),
    memberEmails: ['mate@test.local', 'not.yet@test.local'], proposalFiles: await mainDocFor(leaderLogin.token, 'group.pdf'),
  }, leaderLogin.token);
  assert(group.status === 201 && group.body.studentIds.length === 2, 'a registered member is linked to the paper by email');
  assert(JSON.stringify(group.body.invitedEmails) === JSON.stringify(['not.yet@test.local']), 'an unregistered email is kept as an invitation');
  const mateVersions = await request(server, 'GET', `/api/research/${group.body.id}/versions`, null, mateLogin.token);
  assert(mateVersions.status === 200 && mateVersions.body.length === 1, 'the member (not the leader) can open the paper’s versions -> 200');
  const mateUpload = await request(server, 'POST', `/api/research/${group.body.id}/versions`, { fileName: 'v2.pdf', fileUrl: (await uploadAs(mateLogin.token, 'v2.pdf', '%PDF-1.4 v2')).body.url }, mateLogin.token);
  assert(mateUpload.status === 201 && mateUpload.body.versionNumber === 2, 'the member can send a new version -> 201');
  await request(server, 'POST', '/api/auth/register', {
    name: 'Not Yet', email: 'not.yet@test.local', password: 'notyet-pass-1', roles: ['student'], departmentId: dept._id, courseId: course._id,
  });
  const linkedLater = await Research.findById(group.body.id);
  assert(linkedLater.studentIds.length === 3 && linkedLater.invitedEmails.length === 0, 'an invited student is linked when they register with that email');

  console.log('\n--- Req 8, 9, 12: panel comments, replies, comments by version ---');
  const panelComment = await request(server, 'POST', `/api/research/${researchId}/comments`, { versionId: draftId, text: 'Panel question about chapter 3' }, panelistTokens[0].token);
  assert(panelComment.status === 201 && panelComment.body.authorRole === 'panelist', 'a panel member of this defense can comment (this used to fail) -> 201');
  const strangerPanel = await request(server, 'POST', `/api/research/${researchId}/comments`, { versionId: draftId, text: 'hi' }, otherPanelist.token);
  assert(strangerPanel.status === 403, 'a panel member not on this defense cannot comment -> 403');
  const reply = await request(server, 'POST', `/api/research/${researchId}/comments`, { parentId: panelComment.body.id, text: 'We will fix it' }, studentToken);
  assert(reply.status === 201 && reply.body.parentId === panelComment.body.id && reply.body.versionId === draftId, 'a student replies; the reply sits under the comment, on the same version');
  assert(reply.body.authorName && reply.body.commentAt, 'a reply shows its author and time');
  const replyToReply = await request(server, 'POST', `/api/research/${researchId}/comments`, { parentId: reply.body.id, text: 'Thanks' }, panelistTokens[0].token);
  assert(replyToReply.body.parentId === panelComment.body.id, 'answering a reply attaches to the top comment (one level of replies)');
  const panelReads = await request(server, 'GET', `/api/comments?researchId=${researchId}`, null, panelistTokens[0].token);
  assert(panelReads.status === 200 && panelReads.body.some((c) => c.authorRole === 'adviser'), 'the panel member sees the adviser’s comments');
  const panelVersions = await request(server, 'GET', `/api/research/${researchId}/versions`, null, panelistTokens[0].token);
  assert(panelVersions.status === 200 && panelVersions.body.some((v) => v.type === 'adviser_check'), 'the panel member sees every version, drafts included (newest first)');
  assert(panelVersions.body[0].versionNumber >= panelVersions.body[panelVersions.body.length - 1].versionNumber, 'versions come newest first');
  const v1 = panelVersions.body.find((v) => v.versionNumber === 1);
  if (v1) {
    await request(server, 'POST', `/api/research/${researchId}/comments`, { versionId: v1.id, text: 'On version 1 only' }, adviserToken);
    const onlyV1 = await request(server, 'GET', `/api/research/${researchId}/comments?versionId=${v1.id}`, null, studentToken);
    assert(onlyV1.status === 200 && onlyV1.body.length > 0 && onlyV1.body.every((c) => c.versionId === v1.id), 'the list for one version shows only that version’s comments');
  }
  const strangerList = await request(server, 'GET', `/api/research/${researchId}/comments`, null, secondStudent.token);
  assert(strangerList.status === 403, 'someone not connected to the paper cannot read its comments -> 403');
  const strangerAll = await request(server, 'GET', '/api/comments', null, secondStudent.token);
  assert(strangerAll.body.every((c) => c.researchId !== researchId), 'the full comment list leaves out papers you are not connected to');

  console.log('\n--- Req 10: notifications link to the comment ---');
  const note = await SystemNotification.findOne({ commentId: panelComment.body.id });
  assert(note && String(note.researchId) === researchId && String(note.versionId) === draftId, 'the notification about a comment points at its paper, version and comment');

  console.log('\n--- Bug: an adviser’s approval note is saved on the newest version ---');
  const approveWithNote = await request(server, 'POST', `/api/research/${group.body.id}/approve`, { decision: 'Revision', feedback: 'Please fix chapter 2' }, adviserToken);
  const otherAdviserPaper = approveWithNote.status === 403; // only if the first adviser is not this paper's adviser
  if (!otherAdviserPaper) {
    assert(approveWithNote.status === 200, 'approval with a note succeeds (this used to fail) -> 200');
    const savedNote = await ResearchComment.findOne({ text: 'Please fix chapter 2' });
    const newest = await ResearchVersion.findOne({ researchId: group.body.id }).sort({ versionNumber: -1 });
    assert(savedNote && String(savedNote.versionId) === String(newest._id), 'the note is a comment on the newest version');
  }

  console.log('\n--- Req 15: deleting a paper leaves nothing behind ---');
  const del = await request(server, 'DELETE', `/api/research/${group.body.id}`, null, adminToken);
  assert(del.status === 204, 'admin deletes the paper -> 204');
  const leftovers = await ResearchVersion.countDocuments({ researchId: group.body.id });
  assert(leftovers === 0, 'its versions are deleted with it');
  const leftComments = await ResearchComment.countDocuments({ text: 'Please fix chapter 2' });
  assert(leftComments === 0, 'its comments are deleted with it');

  console.log('\n--- Fixes after the full test (December 2026): who may change a paper ---');
  const Room = require('../src/models/Room');
  const Schedule = require('../src/models/Schedule');
  const Consultation = require('../src/models/Consultation');
  const mailer = require('../src/utils/mailer');
  const room = await Room.findOne();
  const outsiderReg = await request(server, 'POST', '/api/auth/register', {
    name: 'Out Sider', email: 'outsider2@test.local', password: 'outsider-pass-1', roles: ['student'], departmentId: dept._id, courseId: course._id,
  });
  assert(outsiderReg.status === 201, 'an outside student registers');
  await activate('outsider2@test.local');
  const outsider = await login('outsider2@test.local', 'outsider-pass-1');

  const before = await request(server, 'GET', `/api/research/${researchId}`, null, studentToken);
  const renameByOutsider = await request(server, 'PATCH', `/api/research/${researchId}`, { title: 'hacked' }, outsider.token);
  assert(renameByOutsider.status === 403, 'someone outside the group cannot change a paper’s title -> 403');
  const renameByPanel = await request(server, 'PATCH', `/api/research/${researchId}`, { title: 'hacked' }, panelistTokens[0].token);
  assert(renameByPanel.status === 403, 'a panel member cannot change a paper’s title -> 403');
  const sneaky = await request(server, 'PATCH', `/api/research/${researchId}`, {
    title: 'Renamed By Member', status: 'Archived', studentIds: [], adviserId: String(outsider.user.id), departmentId: String(dept._id),
  }, studentToken);
  assert(sneaky.status === 200 && sneaky.body.title === 'Renamed By Member', 'a group member can change the title -> 200');
  assert(sneaky.body.status === before.body.status && sneaky.body.studentIds.length === before.body.studentIds.length
    && sneaky.body.adviserId === before.body.adviserId, 'but status, members and adviser sent with it are ignored');
  const stored = await Research.findById(researchId).lean();
  assert(!stored.departmentId, 'the department is not stored on the paper (it comes from the program)');
  const blankTitle = await request(server, 'PATCH', `/api/research/${researchId}`, { title: '   ' }, studentToken);
  assert(blankTitle.status === 400, 'an empty title is refused -> 400');
  await request(server, 'PATCH', `/api/research/${researchId}`, { title: before.body.title }, studentToken);

  console.log('\n--- Fixes: a paper in progress is only for its own people ---');
  const outsiderList = await request(server, 'GET', '/api/research', null, outsider.token);
  assert(outsiderList.status === 200 && outsiderList.body.every((r) => ['Completed', 'Archived'].includes(r.status)), 'an outsider’s list has only finished (Repository) papers');
  assert(outsiderList.body.length > 0, 'the Repository papers are still listed for everyone');
  const outsiderOpen = await request(server, 'GET', `/api/research/${researchId}`, null, outsider.token);
  assert(outsiderOpen.status === 403 || ['Completed', 'Archived'].includes(outsiderOpen.body.status), 'an outsider cannot open a paper still in progress -> 403');
  const panelList = await request(server, 'GET', '/api/research', null, panelistTokens[0].token);
  assert(panelList.body.some((r) => r.id === researchId), 'a panel member still sees the paper they are scheduled for');
  const coordList = await request(server, 'GET', '/api/research', null, coordinatorToken);
  assert(coordList.body.some((r) => !['Completed', 'Archived'].includes(r.status)), 'the Coordinator still sees every paper');

  console.log('\n--- Fixes: a new version must be a real file of the sender ---');
  const noFile = await request(server, 'POST', `/api/research/${researchId}/versions`, { fileName: 'x.pdf', fileUrl: '' }, studentToken);
  assert(noFile.status === 400, 'a version with no file is refused -> 400');
  const outsiderFile = await uploadAs(outsider.token, 'outsider.pdf', '%PDF-1.4 outsider');
  const borrowed = await request(server, 'POST', `/api/research/${researchId}/versions`, { fileName: 'o.pdf', fileUrl: outsiderFile.body.url }, studentToken);
  assert(borrowed.status === 403, 'a version cannot use a file someone else uploaded -> 403');
  const notMember = await request(server, 'POST', `/api/research/${researchId}/versions`, { fileName: 'o.pdf', fileUrl: outsiderFile.body.url }, outsider.token);
  assert(notMember.status === 403, 'someone outside the group cannot send a version -> 403');
  const madeUp = await request(server, 'POST', `/api/research/${researchId}/versions`, { fileName: 'n.pdf', fileUrl: 'uploads/none.pdf' }, studentToken);
  assert(madeUp.status === 403, 'a made-up file address is refused -> 403');

  console.log('\n--- Fixes: defense times and panel ---');
  const finalReg = await request(server, 'POST', '/api/auth/register', {
    name: 'Final Student', email: 'final1@test.local', password: 'final-pass-1', roles: ['student'], departmentId: dept._id, courseId: course._id,
  });
  assert(finalReg.status === 201, 'a student for the final-defense checks registers');
  await activate('final1@test.local');
  const finalStudent = await login('final1@test.local', 'final-pass-1');
  const finalPaper = await request(server, 'POST', '/api/research', {
    title: 'Final Defense Paper', abstract: 'For the scoring checks.', adviserId: String(ctx.adviserId),
    proposalFiles: await mainDocFor(finalStudent.token, 'final.pdf'),
  }, finalStudent.token);
  assert(finalPaper.status === 201, 'the paper is started with its main document -> 201');
  const noMainDoc = await request(server, 'POST', '/api/research', { title: 'x', abstract: 'y', adviserId: String(ctx.adviserId) }, outsider.token);
  assert(noMainDoc.status === 400, 'a paper cannot be started without its main document -> 400');
  const panelIds = panelistTokens.map((p) => p.id);
  const slot = (extra) => request(server, 'POST', '/api/schedules', {
    researchId: finalPaper.body.id, date: '2026-09-10', startTime: '13:00', endTime: '14:00', roomId: String(room._id),
    panelistIds: panelIds, type: 'final', ...extra,
  }, coordinatorToken);
  assert((await slot({ startTime: '14:00', endTime: '13:00' })).status === 400, 'an end time before the start time is refused -> 400');
  assert((await slot({ startTime: '13:00', endTime: '13:00' })).status === 400, 'an end time equal to the start time is refused -> 400');
  assert((await slot({ panelistIds: [...panelIds, ctx.otherPanelist.id] })).status === 400, 'more than 3 panel members is refused -> 400');
  assert((await slot({ panelistIds: [panelIds[0], panelIds[0], panelIds[1]] })).status === 400, 'the same panel member twice is refused -> 400');
  assert((await slot({ panelistIds: [panelIds[0], panelIds[1], finalStudent.user.id] })).status === 400, 'a student cannot be put on a panel -> 400');
  await SystemNotification.deleteMany({});
  const finalSched = await slot({});
  assert(finalSched.status === 201, 'a valid final defense is scheduled -> 201');
  const panelNote = await SystemNotification.findOne({ userId: panelIds[1], title: 'New defense to attend' });
  const adviserNote = await SystemNotification.findOne({ userId: ctx.adviserId, title: 'New defense to attend' });
  assert(!!panelNote && !!adviserNote, 'the panel members and the adviser are told about the new defense');
  const badEdit = await request(server, 'PATCH', `/api/schedules/${finalSched.body.id}`, { endTime: '12:00' }, coordinatorToken);
  assert(badEdit.status === 400, 'changing a defense to end before it starts is refused -> 400');
  const sneakEdit = await request(server, 'PATCH', `/api/schedules/${finalSched.body.id}`, { researchId: researchId, startTime: '13:30', endTime: '14:30' }, coordinatorToken);
  assert(sneakEdit.status === 200 && sneakEdit.body.researchId === finalPaper.body.id && sneakEdit.body.startTime === '13:30', 'changing the time works, and the paper it is for cannot be swapped');
  const forceDone = await request(server, 'PATCH', `/api/schedules/${finalSched.body.id}`, { status: 'completed' }, coordinatorToken);
  assert(forceDone.status === 400, 'a defense cannot be marked done by hand before all 3 have scored -> 400');

  console.log('\n--- Fixes: scoring (panel only, once each, decided by all 3) ---');
  const sheet = (rec) => ({ scheduleId: finalSched.body.id, score1: 15, score2: 25, score3: 25, score4: 15, comment: 'ok', recommendation: rec });
  const byOutsider = await request(server, 'POST', '/api/evaluations', sheet('Passed'), ctx.otherPanelist.token);
  assert(byOutsider.status === 403, 'a panel member who is not on this defense cannot score it -> 403');
  const byStudent = await request(server, 'POST', '/api/evaluations', sheet('Passed'), finalStudent.token);
  assert(byStudent.status === 403, 'a student cannot score a defense -> 403');
  const noRec = await request(server, 'POST', '/api/evaluations', { ...sheet('Passed'), recommendation: undefined }, panelistTokens[0].token);
  assert(noRec.status === 400, 'scores without a recommendation are refused -> 400');
  const first = await request(server, 'POST', '/api/evaluations', sheet('Failed'), panelistTokens[0].token);
  assert(first.status === 201, 'the first panel member scores -> 201');
  const again = await request(server, 'POST', '/api/evaluations', sheet('Passed'), panelistTokens[0].token);
  assert(again.status === 409, 'the same panel member cannot score twice -> 409');
  const afterFirst = await Schedule.findById(finalSched.body.id);
  assert(afterFirst.status === 'scheduled', 'after one score the defense stays open for the others');
  assert((await Research.findById(finalPaper.body.id)).status === 'Scheduled', 'after one score the paper does not move yet');
  await request(server, 'POST', '/api/evaluations', sheet('Passed'), panelistTokens[1].token);
  assert((await Schedule.findById(finalSched.body.id)).status === 'scheduled', 'after two scores the defense is still open');
  const removeScorer = await request(server, 'PATCH', `/api/schedules/${finalSched.body.id}`, { panelistIds: [panelIds[1], panelIds[2], ctx.otherPanelist.id] }, coordinatorToken);
  assert(removeScorer.status === 409, 'a panel member who already scored cannot be taken off the panel -> 409');
  await request(server, 'POST', '/api/evaluations', sheet('Passed'), panelistTokens[2].token);
  assert((await Schedule.findById(finalSched.body.id)).status === 'completed', 'after all 3 scores the defense is completed');
  assert((await Research.findById(finalPaper.body.id)).status === 'Completed', 'most of the panel passed the FINAL defense, so the paper is Completed');
  const resultNote = await SystemNotification.findOne({ userId: finalStudent.user.id, title: 'Your defense result' });
  assert(!!resultNote, 'the students are told the result');
  const late = await request(server, 'POST', '/api/evaluations', sheet('Passed'), panelistTokens[0].token);
  assert(late.status === 409, 'a finished defense cannot be scored again -> 409');

  const outsiderSheets = await request(server, 'GET', '/api/evaluations', null, outsider.token);
  assert(outsiderSheets.status === 200 && outsiderSheets.body.length === 0, 'an outsider sees no score sheets');
  const studentSheets = await request(server, 'GET', '/api/evaluations', null, finalStudent.token);
  assert(studentSheets.body.length === 3 && studentSheets.body.every((e) => e.scheduleId === finalSched.body.id), 'the group sees only the score sheets of its own defense');
  const otherPanelSheets = await request(server, 'GET', '/api/evaluations', null, ctx.otherPanelist.token);
  assert(otherPanelSheets.body.every((e) => e.scheduleId !== finalSched.body.id), 'a panel member not on that defense does not see its scores');

  console.log('\n--- Fixes: cancelling a defense from the edit form moves the paper back ---');
  const cancelPaperReg = await request(server, 'POST', '/api/auth/register', {
    name: 'Cancel Student', email: 'cancel1@test.local', password: 'cancel-pass-1', roles: ['student'], departmentId: dept._id, courseId: course._id,
  });
  void cancelPaperReg;
  await activate('cancel1@test.local');
  const cancelStudent = await login('cancel1@test.local', 'cancel-pass-1');
  const cancelPaper = await request(server, 'POST', '/api/research', {
    title: 'Cancel Paper', abstract: 'x', adviserId: String(ctx.adviserId), proposalFiles: await mainDocFor(cancelStudent.token, 'c.pdf'),
  }, cancelStudent.token);
  const cancelSched = await request(server, 'POST', '/api/schedules', {
    researchId: cancelPaper.body.id, date: '2026-09-11', startTime: '08:00', endTime: '09:00', roomId: String(room._id), panelistIds: panelIds, type: 'proposal',
  }, coordinatorToken);
  assert((await Research.findById(cancelPaper.body.id)).status === 'Scheduled', 'the paper is Scheduled');
  await request(server, 'PATCH', `/api/schedules/${cancelSched.body.id}`, { status: 'cancelled' }, coordinatorToken);
  assert((await Research.findById(cancelPaper.body.id)).status === 'Approved by Adviser', 'setting the defense to Cancelled moves the paper back to Approved by Adviser');
  const cancelledScore = await request(server, 'POST', '/api/evaluations', { ...sheet('Passed'), scheduleId: cancelSched.body.id }, panelistTokens[0].token);
  assert(cancelledScore.status === 409, 'a cancelled defense cannot be scored -> 409');

  console.log('\n--- Fixes: meetings between an adviser and their own students ---');
  const outsiderMeetings = await request(server, 'GET', '/api/consultations', null, outsider.token);
  assert(outsiderMeetings.status === 200 && outsiderMeetings.body.length === 0, 'an outsider sees no meetings');
  const notMyStudent = await request(server, 'POST', '/api/consultations', { studentId: outsider.user.id, dateTime: '2026-09-15T09:00', topic: 'x' }, adviserToken);
  assert(notMyStudent.status === 403, 'an adviser cannot set a meeting with a student outside their groups -> 403');
  const meeting = await request(server, 'POST', '/api/consultations', { studentId: finalStudent.user.id, dateTime: '2026-09-15T09:00', topic: 'Chapter 4' }, adviserToken);
  assert(meeting.status === 201 && meeting.body.status === 'approved', 'an adviser sets a meeting with their own student; it is approved at once');
  assert(!meeting.body.meetLink, 'no made-up meeting link is added');
  const ask = await request(server, 'POST', '/api/consultations', { adviserId: String(ctx.adviserId), dateTime: '2026-09-16T10:00', topic: 'Help please' }, finalStudent.token);
  assert(ask.status === 201 && ask.body.status === 'pending', 'a student asks their own adviser; it waits for approval');
  const selfApprove = await request(server, 'PATCH', `/api/consultations/${ask.body.id}`, { status: 'approved' }, finalStudent.token);
  assert(selfApprove.status === 403, 'a student cannot approve their own request -> 403');
  const strangerApprove = await request(server, 'PATCH', `/api/consultations/${ask.body.id}`, { status: 'approved' }, outsider.token);
  assert(strangerApprove.status === 403, 'someone else cannot change the meeting -> 403');
  const adviserApprove = await request(server, 'PATCH', `/api/consultations/${ask.body.id}`, { status: 'approved' }, adviserToken);
  assert(adviserApprove.status === 200 && adviserApprove.body.status === 'approved' && !adviserApprove.body.meetLink, 'the adviser approves it (no made-up link) -> 200');
  const studentCancel = await request(server, 'PATCH', `/api/consultations/${meeting.body.id}`, { status: 'cancelled' }, finalStudent.token);
  assert(studentCancel.status === 200 && studentCancel.body.status === 'cancelled', 'the student can cancel their own meeting -> 200');
  const mine = await request(server, 'GET', '/api/consultations', null, finalStudent.token);
  assert(mine.body.length === 2 && mine.body.every((c) => c.studentId === finalStudent.user.id), 'the student sees only their own meetings');
  void Consultation;

  console.log('\n--- Fixes: Sign Out really ends the sign-in ---');
  const signOut = await request(server, 'POST', '/api/auth/logout', null, outsider.token);
  assert(signOut.status === 204, 'signing out -> 204');
  const afterSignOut = await request(server, 'GET', '/api/auth/me', null, outsider.token);
  assert(afterSignOut.status === 401, 'the signed-out token no longer works -> 401');
  const signBackIn = await login('outsider2@test.local', 'outsider-pass-1');
  const fresh = await request(server, 'GET', '/api/auth/me', null, signBackIn.token);
  assert(fresh.status === 200, 'signing in again gives a working token');

  console.log('\n--- Fixes: Forgot Password never shows whether an email has an account ---');
  const realSend = mailer.sendMail;
  mailer.sendMail = async () => { throw new Error('mail server refused the login'); };
  const failing = await request(server, 'POST', '/api/auth/forgot-password', { email: 'outsider2@test.local' });
  const unknown = await request(server, 'POST', '/api/auth/forgot-password', { email: 'nobody-at-all@test.local' });
  mailer.sendMail = realSend;
  assert(failing.status === 200 && unknown.status === 200 && failing.body.message === unknown.body.message,
    'even when the email cannot be sent, the reply is the same as for an unknown email');

  console.log('\n--- Fixes: a new account is told when it is approved ---');
  // Made directly: sign-ups are limited to 10 per hour per address, and these checks used them up.
  const waiting = await User.create({ name: 'Waiting Person', email: 'waiting@test.local', password: 'waiting-pass-1', roles: ['student'], courseId: course._id, status: 'pending' });
  const approveAcct = await request(server, 'PATCH', `/api/users/${waiting._id}`, { status: 'active' }, adminToken);
  assert(approveAcct.status === 200, 'the Admin approves the account -> 200');
  assert(!!(await SystemNotification.findOne({ userId: waiting._id, title: 'Welcome to NORMI RMS' })), 'the person gets a notification that the account was approved');

  console.log('\n--- Fixes: announcements keep only their own fields ---');
  const ann = await request(server, 'POST', '/api/announcements', { title: 'Hello', content: 'Everyone', category: 'general', authorName: 'Someone Else' }, coordinatorToken);
  assert(ann.status === 201 && ann.body.authorName !== 'Someone Else', 'the author is always the person who posted it');
  const publicAnn = await request(server, 'GET', '/api/announcements');
  assert(publicAnn.status === 200 && publicAnn.body.some((a) => a.title === 'Hello'), 'announcements can be read before signing in');

  // Silence "unused" warnings for values kept for future checks.
  void coordinatorToken;
  server.close();
};
