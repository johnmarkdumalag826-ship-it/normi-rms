const Research = require('../models/Research');
const ResearchVersion = require('../models/ResearchVersion');
const ResearchComment = require('../models/ResearchComment');
const Schedule = require('../models/Schedule');
const Evaluation = require('../models/Evaluation');
const User = require('../models/User');
const Course = require('../models/Course');
const SchoolYear = require('../models/SchoolYear');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const { notify, notifyMany } = require('../utils/notify');
const { departmentOf } = require('../utils/departments');
const { rolesOf } = require('../utils/userView');
const { isOverseer, isMember, isAdviser, isConnected, connectedResearchIds } = require('../utils/access');
const { assertOwnUploads } = require('../utils/files');
const realtime = require('../utils/realtime');

const blankChapters = () => ({
  chapter1: { status: 'Pending' },
  chapter2: { status: 'Pending' },
  chapter3: { status: 'Pending' },
  chapter4: { status: 'Not Submitted' },
  chapter5: { status: 'Not Submitted' },
});

const MAX_MEMBERS = 20;
const emailPattern = /^\S+@\S+\.\S+$/;

// What the website gets for one paper. The department is looked up from the program (3NF), and the
// emails of members who have not registered yet are only shown to people connected to the paper.
async function researchView(research, user, connected) {
  const json = research.toJSON();
  json.departmentId = await departmentOf(research);
  if (!connected) delete json.invitedEmails;
  return json;
}

// Finished papers are in the Repository, so everyone signed in may see them.
const PUBLISHED = ['Completed', 'Archived'];
const isPublished = (research) => PUBLISHED.includes(research.status);

const listResearch = async (req, res) => {
  const filter = {};
  if (req.query.studentId) filter.studentIds = req.query.studentId;
  if (req.query.adviserId) filter.adviserId = req.query.adviserId;
  if (req.query.status) filter.status = req.query.status;
  // A paper that is still in progress is only listed for the people connected to it (requirement 6):
  // its group, its adviser, its panel members, and the Coordinators and Admins. Everyone else sees
  // only the finished papers that are in the Repository.
  const ids = await connectedResearchIds(req.user);
  if (ids !== null) filter.$or = [{ _id: { $in: ids } }, { status: { $in: PUBLISHED } }];
  const list = await Research.find(filter).sort({ createdAt: -1 });
  const mine = new Set(ids || []);
  res.json(await Promise.all(list.map(async (r) =>
    researchView(r, req.user, ids === null || mine.has(String(r._id))))));
};

const getResearch = async (req, res, next) => {
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  const connected = await isConnected(req.user, research);
  if (!connected && !isPublished(research)) return next(new AppError('You cannot see this paper.', 403));
  res.json(await researchView(research, req.user, connected));
};

// Requirement 6: the leader lists the other members by their registered email. Students who
// already have an account are linked at once; the others are kept as invitations and linked
// when they register with that email.
async function resolveMembers(emails, leader, researchId) {
  const clean = [...new Set((Array.isArray(emails) ? emails : [])
    .map((e) => String(e).trim().toLowerCase())
    .filter(Boolean))];
  if (clean.length > MAX_MEMBERS) throw new AppError(`A group can have at most ${MAX_MEMBERS} other members.`, 400);

  const linked = [];
  const invited = [];
  for (const email of clean) {
    if (!emailPattern.test(email)) throw new AppError(`"${email}" is not a valid email address.`, 400);
    if (leader && email === leader.email) continue; // the leader is always in the group
    const account = await User.findOne({ email });
    if (!account) {
      invited.push(email);
      continue;
    }
    if (!rolesOf(account).includes('student')) {
      throw new AppError(`${email} is not a student account, so it cannot be a group member.`, 400);
    }
    const elsewhere = await Research.findOne({ studentIds: account._id, _id: { $ne: researchId } }).select('title');
    if (elsewhere) {
      throw new AppError(`${account.name} (${email}) is already a member of another research group: "${elsewhere.title}".`, 409);
    }
    linked.push(account._id);
  }
  return { linked, invited };
}

// Called when a student registers (authController): joins any group that invited their email.
async function linkInvitedStudent(user) {
  const papers = await Research.find({ invitedEmails: user.email });
  for (const paper of papers) {
    if (!(paper.studentIds || []).some((id) => String(id) === String(user._id))) paper.studentIds.push(user._id);
    paper.invitedEmails = (paper.invitedEmails || []).filter((e) => e !== user.email);
    await paper.save();
  }
}

// Student submits a new title proposal (handleCreateTitleProposal)
const createResearch = async (req, res, next) => {
  const { title, abstract, keywords, adviserId, fileName, proposalFiles, memberEmails, members } = req.body;
  if (!title || !abstract || !adviserId) {
    return next(new AppError('title, abstract, and adviserId are required', 400));
  }

  const user = req.user;
  if (await Research.exists({ studentIds: user._id })) {
    return next(new AppError('You are already in a research group. Each student belongs to one group.', 409));
  }
  const adviser = await User.findById(adviserId).catch(() => null);
  if (!adviser || !rolesOf(adviser).includes('adviser')) return next(new AppError('Please choose a valid adviser.', 400));

  // Version 1 is the main document, so a paper cannot start without one, and every file must be
  // the student's own upload.
  const files = Array.isArray(proposalFiles) ? proposalFiles : [];
  if (!files.some((f) => f && f.category === 'proposal_document' && f.url)) {
    return next(new AppError('Please add your main document.', 400));
  }
  await assertOwnUploads(user, files.map((f) => f && f.url));

  const { linked, invited } = await resolveMembers(memberEmails, user, null);
  // Older clients sent typed names; keep them for display only.
  const memberNames = (Array.isArray(members) ? members : [])
    .map((m) => String(m).trim().slice(0, 100)).filter(Boolean).slice(0, MAX_MEMBERS);

  const courseId = user.courseId || (await Course.findOne().sort({ name: 1 }))?._id;
  const currentYear = await SchoolYear.findOne({ isCurrent: true }) || (await SchoolYear.findOne().sort({ name: -1 }));

  const research = await Research.create({
    title, abstract, keywords: keywords || [],
    courseId, schoolYearId: currentYear?._id,
    studentIds: [user._id, ...linked], invitedEmails: invited, memberNames, adviserId,
    status: 'Submitted', viewCount: 0, downloadCount: 0,
    proposalFiles: proposalFiles || [],
  });

  // Version 1's file is the same real, already-uploaded main document — never a fabricated
  // path built from just a name (that file would never exist on the server).
  const mainDoc = (proposalFiles || []).find((f) => f.category === 'proposal_document');
  await ResearchVersion.create({
    researchId: research._id, versionNumber: 1, title, abstract,
    fileUrl: mainDoc?.url, fileName: mainDoc?.name || fileName,
    submittedBy: user._id, type: 'adviser_check', chapters: blankChapters(),
  });

  await notify(adviserId, 'New Research Title Proposal', `Student group submitted a new Research Proposal: "${title}"`, 'info', { researchId: research._id });
  if (linked.length) {
    await notifyMany(linked, 'You were added to a research group', `${user.name} added you to the group for "${title}".`, 'info', { researchId: research._id });
  }
  await logAction(req, 'SUBMIT_PROPOSAL', `Student team submitted new Research Proposal Form: "${title}"`);
  realtime.researchChanged(research);

  res.status(201).json(await researchView(research, user, true));
};

// The group leader (or a Coordinator/Admin) changes the group's members (requirement 6).
const updateMembers = async (req, res, next) => {
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  const leaderId = research.studentIds?.[0];
  const isLeader = leaderId && String(leaderId) === String(req.user._id);
  if (!isLeader && !isOverseer(req.user)) {
    return next(new AppError('Only the group leader can change the group members.', 403));
  }

  const leader = leaderId ? await User.findById(leaderId) : null;
  const { linked, invited } = await resolveMembers(req.body.memberEmails, leader, research._id);
  const before = new Set((research.studentIds || []).map(String));
  research.studentIds = [...(leaderId ? [leaderId] : []), ...linked];
  research.invitedEmails = invited;
  await research.save();

  const added = linked.filter((id) => !before.has(String(id)));
  if (added.length) {
    await notifyMany(added, 'You were added to a research group', `You are now a member of the group for "${research.title}".`, 'info', { researchId: research._id });
  }
  await logAction(req, 'UPDATE_GROUP_MEMBERS', `Group members of "${research.title}" were updated.`);
  realtime.researchChanged(research);
  res.json(await researchView(research, req.user, true));
};

// Admin directly archives a manuscript into the repository (handleAddRepositoryPaper) —
// distinct from createResearch: no student submitter, no version record, status is
// set directly rather than starting the Submitted -> ... pipeline.
const createArchivedResearch = async (req, res, next) => {
  const { title, abstract, courseId, schoolYearId, adviserId, keywords, status, proposalFiles } = req.body;
  if (!title || !abstract || !courseId || !schoolYearId || !adviserId) {
    return next(new AppError('title, abstract, courseId, schoolYearId, and adviserId are required', 400));
  }
  const course = await Course.findById(courseId).catch(() => null);
  if (!course) return next(new AppError('Please choose a valid program.', 400));
  if (req.body.departmentId && String(course.departmentId) !== String(req.body.departmentId)) {
    return next(new AppError('That program does not belong to the chosen department.', 400));
  }
  // A paper added this way goes straight into the Repository, so it can only be a finished paper.
  if (status && !PUBLISHED.includes(status)) {
    return next(new AppError('A paper added to the Repository must be Completed or Archived.', 400));
  }
  const files = Array.isArray(proposalFiles) ? proposalFiles : [];
  await assertOwnUploads(req.user, files.map((f) => f && f.url));

  const research = await Research.create({
    title, abstract, courseId, schoolYearId, adviserId,
    keywords: keywords || [], studentIds: [],
    proposalFiles: files,
    status: status || 'Archived', viewCount: 0, downloadCount: 0,
  });

  await logAction(req, 'ADD_REPOSITORY_MANUSCRIPT', `Super Admin archived new manuscript: "${research.title}"`);
  realtime.researchChanged(research);
  res.status(201).json(await researchView(research, req.user, true));
};

// Changing a paper's details. Only these people, and only these fields:
//   - a member of the group: the title, abstract and keywords (requirement 6)
//   - an Admin, editing a paper in the Repository: also its program, school year, adviser and files
// Everything else has its own checked route: members (/members), status (/status), adviser
// (/adviser), versions (/versions). Nothing else sent here is saved.
const updateResearch = async (req, res, next) => {
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  const asAdmin = req.user.role === 'admin';
  const asMember = req.user.role === 'student' && isMember(req.user, research);
  if (!asAdmin && !asMember) return next(new AppError('Only the group’s members can change this paper’s details.', 403));

  const body = req.body || {};
  const text = (value, label) => {
    if (typeof value !== 'string' || !value.trim()) throw new AppError(`Please enter the ${label}.`, 400);
    return value.trim();
  };
  if (body.title !== undefined) research.title = text(body.title, 'research title');
  if (body.abstract !== undefined) research.abstract = text(body.abstract, 'abstract');
  if (body.keywords !== undefined) {
    if (!Array.isArray(body.keywords)) return next(new AppError('Keywords must be a list.', 400));
    research.keywords = body.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 30);
  }

  if (asAdmin) {
    if (body.courseId !== undefined) {
      const course = await Course.findById(body.courseId).catch(() => null);
      if (!course) return next(new AppError('Please choose a valid program.', 400));
      research.courseId = course._id;
      research.departmentId = undefined; // the department comes from the program (3NF)
    }
    if (body.schoolYearId !== undefined) {
      if (!(await SchoolYear.exists({ _id: body.schoolYearId }).catch(() => null))) {
        return next(new AppError('Please choose a valid school year.', 400));
      }
      research.schoolYearId = body.schoolYearId;
    }
    if (body.adviserId !== undefined) {
      const adviser = await User.findById(body.adviserId).catch(() => null);
      if (!adviser || !rolesOf(adviser).includes('adviser')) return next(new AppError('Please choose a valid adviser.', 400));
      research.adviserId = adviser._id;
    }
    if (body.proposalFiles !== undefined) {
      if (!Array.isArray(body.proposalFiles)) return next(new AppError('Files must be a list.', 400));
      await assertOwnUploads(req.user, body.proposalFiles.map((f) => f && f.url), (research.proposalFiles || []).map((f) => f.url));
      research.proposalFiles = body.proposalFiles;
    }
  }

  await research.save();
  await logAction(req, 'UPDATE_RESEARCH_METADATA', `Updated metadata for capstone: "${research.title}"`);
  realtime.researchChanged(research);
  res.json(await researchView(research, req.user, true));
};

// Deleting a paper also deletes everything that belongs to it, so nothing is left pointing
// at a paper that no longer exists (requirement 15).
const deleteResearch = async (req, res, next) => {
  const research = await Research.findByIdAndDelete(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  const schedules = await Schedule.find({ researchId: research._id }).select('_id');
  const versionIds = (await ResearchVersion.find({ researchId: research._id }).select('_id')).map((v) => v._id);
  await Promise.all([
    ResearchVersion.deleteMany({ researchId: research._id }),
    ResearchComment.deleteMany({ $or: [{ versionId: { $in: versionIds } }, { researchId: research._id }] }),
    Evaluation.deleteMany({ scheduleId: { $in: schedules.map((s) => s._id) } }),
    Schedule.deleteMany({ researchId: research._id }),
  ]);
  await logAction(req, 'DELETE_REPOSITORY_MANUSCRIPT', `Super Admin deleted manuscript of ID: ${req.params.id}`);
  realtime.researchChanged(research);
  res.status(204).send();
};

// Adviser approve/revision/reject (handleApproveManuscript)
const approveManuscript = async (req, res, next) => {
  const { decision, feedback } = req.body; // decision: true|'Approve' | 'Revision' | 'Reject'
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  if (req.user.role === 'adviser' && !isAdviser(req.user, research)) {
    return next(new AppError('Only this paper’s adviser can approve it.', 403));
  }

  const isApproved = decision === true || decision === 'Approve';
  const newStatus = isApproved ? 'Approved by Adviser' : 'Revision Required';

  // The note is a comment on the newest version (every comment belongs to a version: requirement 9).
  // It is checked before anything is saved, so a failed note never leaves a half-done decision.
  const latest = await ResearchVersion.findOne({ researchId: research._id }).sort({ versionNumber: -1 });
  if (feedback && !latest) return next(new AppError('This paper has no version to attach the note to.', 400));

  research.status = newStatus;
  await research.save();

  let note = null;
  if (feedback) {
    note = await ResearchComment.create({
      versionId: latest._id, authorId: req.user._id,
      authorRole: req.user.role, chapter: 'general', text: String(feedback).trim(),
    });
  }

  await notifyMany(
    research.studentIds,
    isApproved ? 'Draft approved' : 'Revisions requested',
    isApproved
      ? 'Your adviser approved your draft. The Coordinator will set your defense date.'
      : 'Your adviser asked for changes. Open your paper to read the comments.',
    isApproved ? 'success' : 'warning',
    { researchId: research._id, versionId: latest?._id, commentId: note?._id },
  );

  await logAction(req, isApproved ? 'APPROVE_MANUSCRIPT' : 'REQUEST_REVISIONS', `Research supervisor ${req.user.name} set status for ID ${research._id} to: ${newStatus}`);
  realtime.researchChanged(research);
  if (note) realtime.commentsChanged(research);
  res.json(await researchView(research, req.user, true));
};

// Coordinator Kanban board (handleUpdateResearchStatus)
const updateStatus = async (req, res, next) => {
  const { status } = req.body;
  if (!status) return next(new AppError('status is required', 400));
  const research = await Research.findByIdAndUpdate(req.params.id, { status }, { returnDocument: 'after', runValidators: true });
  if (!research) return next(new AppError('Research not found', 404));
  await logAction(req, 'UPDATE_RESEARCH_STATUS', `Coordinator updated research status of ID ${research._id} to ${status}`);
  realtime.researchChanged(research);
  res.json(await researchView(research, req.user, true));
};

// Coordinator reassigns adviser (handleUpdateResearchAdviser)
const updateAdviser = async (req, res, next) => {
  const { adviserId } = req.body;
  if (!adviserId) return next(new AppError('adviserId is required', 400));
  const adviser = await User.findById(adviserId).catch(() => null);
  if (!adviser || !rolesOf(adviser).includes('adviser')) return next(new AppError('Please choose a valid adviser.', 400));
  const research = await Research.findByIdAndUpdate(req.params.id, { adviserId }, { returnDocument: 'after' });
  if (!research) return next(new AppError('Research not found', 404));
  await logAction(req, 'UPDATE_ADVISER', `Coordinator reassigned adviser ID ${adviserId} to research group ID ${research._id}`);
  realtime.researchChanged(research);
  res.json(await researchView(research, req.user, true));
};

// Repository view/download counters (handleIncrementRepositoryCounts)
const incrementCounts = async (req, res, next) => {
  const { type } = req.body; // 'view' | 'download'
  const field = type === 'download' ? { downloadCount: 1 } : { viewCount: 1 };
  // The counters belong to the Repository, so only finished papers count views and downloads.
  const research = await Research.findOneAndUpdate(
    { _id: req.params.id, status: { $in: PUBLISHED } }, { $inc: field }, { returnDocument: 'after' },
  ).catch(() => null);
  if (!research) return next(new AppError('Research not found in the Repository', 404));
  res.json(await researchView(research, req.user, await isConnected(req.user, research)));
};

// Student attachments (handleUpdateProposalFiles) — only the group's own members.
const updateProposalFiles = async (req, res, next) => {
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  if (!isMember(req.user, research)) return next(new AppError('Only the group’s members can change its files.', 403));
  if (!Array.isArray(req.body.proposalFiles)) return next(new AppError('Files must be a list.', 400));
  await assertOwnUploads(req.user, req.body.proposalFiles.map((f) => f && f.url), (research.proposalFiles || []).map((f) => f.url));
  research.proposalFiles = req.body.proposalFiles;
  await research.save();
  await logAction(req, 'UPDATE_PROPOSAL_FILES', `Student updated proposal files/attachments list for Research ID: ${research._id}`);
  realtime.researchChanged(research);
  res.json(await researchView(research, req.user, true));
};

module.exports = {
  listResearch, getResearch, createResearch, createArchivedResearch, updateResearch, deleteResearch,
  approveManuscript, updateStatus, updateAdviser, incrementCounts, updateProposalFiles, updateMembers,
  linkInvitedStudent,
};
