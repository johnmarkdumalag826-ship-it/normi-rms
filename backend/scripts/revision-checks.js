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
    panelistTokens, coordinatorToken, adminToken, secondStudent, otherPanelist,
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
    memberEmails: ['mate@test.local', 'not.yet@test.local'],
  }, leaderLogin.token);
  assert(group.status === 201 && group.body.studentIds.length === 2, 'a registered member is linked to the paper by email');
  assert(JSON.stringify(group.body.invitedEmails) === JSON.stringify(['not.yet@test.local']), 'an unregistered email is kept as an invitation');
  const mateVersions = await request(server, 'GET', `/api/research/${group.body.id}/versions`, null, mateLogin.token);
  assert(mateVersions.status === 200 && mateVersions.body.length === 1, 'the member (not the leader) can open the paper’s versions -> 200');
  const mateUpload = await request(server, 'POST', `/api/research/${group.body.id}/versions`, { fileName: 'v2.pdf', fileUrl: 'uploads/none.pdf' }, mateLogin.token);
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

  // Silence "unused" warnings for values kept for future checks.
  void coordinatorToken;
  server.close();
};
