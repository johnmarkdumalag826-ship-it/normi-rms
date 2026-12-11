const ResearchVersion = require('../models/ResearchVersion');
const Research = require('../models/Research');
const ResearchComment = require('../models/ResearchComment');
const Schedule = require('../models/Schedule');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const { notify, notifyMany } = require('../utils/notify');
const { isAdviser, isMember, isConnected, connectedResearchIds } = require('../utils/access');
const { assertOwnUploads } = require('../utils/files');
const realtime = require('../utils/realtime');

const blankChapters = () => ({
  chapter1: { status: 'Pending' },
  chapter2: { status: 'Pending' },
  chapter3: { status: 'Pending' },
  chapter4: { status: 'Not Submitted' },
  chapter5: { status: 'Not Submitted' },
});

// Student upload revision / defense manuscript (handleStudentUploadRevision).
// Every older version stays as it was, so it can still be opened (requirement 11).
const addVersion = async (req, res, next) => {
  const researchId = req.params.id;
  const { title, abstract, fileName, fileUrl, type } = req.body;
  const research = await Research.findById(researchId).catch(() => null);
  if (!research) return next(new AppError('Research not found', 404));
  // Only the group's own members send versions (requirement 6), and every version is a real file
  // that the sender uploaded (requirement 11: an old version must still open).
  if (!isMember(req.user, research)) return next(new AppError('Only the group’s members can send a new version.', 403));
  if (!fileUrl || !fileName) return next(new AppError('Please choose the file to send.', 400));
  await assertOwnUploads(req.user, [fileUrl]);

  const last = await ResearchVersion.findOne({ researchId }).sort({ versionNumber: -1 }).select('versionNumber');
  const versionType = type === 'defense_manuscript' ? 'defense_manuscript' : 'adviser_check';

  const version = await ResearchVersion.create({
    researchId, versionNumber: (last?.versionNumber || 0) + 1, title: title || research.title, abstract: abstract || research.abstract,
    fileUrl, fileName,
    submittedBy: req.user._id, type: versionType, chapters: blankChapters(),
  });

  research.title = title || research.title;
  research.abstract = abstract || research.abstract;
  if (versionType === 'adviser_check') research.status = 'Submitted';
  await research.save();

  const link = { researchId: research._id, versionId: version._id };
  if (versionType === 'defense_manuscript') {
    const schedules = await Schedule.find({ researchId }).select('panelistIds');
    const panel = [...new Set(schedules.flatMap((s) => s.panelistIds.map(String)))];
    if (panel.length) {
      await notifyMany(panel, 'Defense Manuscript Submitted', `Student group submitted presentation manuscript for your reception & evaluation: ${fileName}`, 'info', link);
    }
    await logAction(req, 'UPLOAD_REVISION', `Student uploaded Version ${version.versionNumber} defense manuscript for panel reception: ${fileName}`);
  } else {
    await notify(research.adviserId, 'New Manuscript Upload', `Your student group submitted Version ${version.versionNumber} Draft: ${fileName}`, 'info', link);
    await logAction(req, 'UPLOAD_REVISION', `Student uploaded Version ${version.versionNumber} draft proposal for adviser checking: ${fileName}`);
  }
  // The other group members hear about it too.
  const otherMembers = (research.studentIds || []).map(String).filter((id) => id !== String(req.user._id));
  if (otherMembers.length) {
    await notifyMany(otherMembers, 'New version sent', `${req.user.name} sent Version ${version.versionNumber} of your paper.`, 'info', link);
  }

  realtime.versionsChanged(research);
  realtime.researchChanged(research);
  res.status(201).json(version);
};

// Adviser marks a chapter status (handleUpdateChapterStatus)
const updateChapterStatus = async (req, res, next) => {
  const { versionId, chapter } = req.params;
  const { status, feedback } = req.body;
  const validChapters = ['chapter1', 'chapter2', 'chapter3', 'chapter4', 'chapter5'];
  if (!validChapters.includes(chapter)) return next(new AppError('Invalid chapter', 400));

  const version = await ResearchVersion.findById(versionId);
  if (!version) return next(new AppError('Version not found', 404));
  const research = await Research.findById(version.researchId);
  if (!research || !isAdviser(req.user, research)) return next(new AppError('Only this paper’s adviser can mark its chapters.', 403));

  version.chapters[chapter] = { status, feedback, lastUpdated: new Date() };
  await version.save();

  let note = null;
  if (status === 'Revision Required') {
    research.status = 'Revision Required';
    await research.save();
    if (feedback && String(feedback).trim()) {
      note = await ResearchComment.create({
        versionId: version._id, authorId: req.user._id, authorRole: 'adviser', chapter, text: String(feedback).trim(),
      });
    }
  }
  await notifyMany(
    research.studentIds,
    'Chapter Status Updated',
    `${req.user.name} updated ${chapter.toUpperCase()} to: ${status}`,
    status === 'Approved' ? 'success' : 'warning',
    { researchId: research._id, versionId: version._id, commentId: note?._id },
  );

  await logAction(req, 'UPDATE_CHAPTER_STATUS', `Supervisor ${req.user.name} marked ${chapter.toUpperCase()} as ${status}.`);
  realtime.versionsChanged(research);
  realtime.researchChanged(research);
  if (note) realtime.commentsChanged(research);
  res.json(version);
};

// Every version of one paper, newest first — for the people connected to it. Panel members see
// every version too, drafts included, so they can read the adviser's comments (requirements 12, 13).
const listVersionsForResearch = async (req, res, next) => {
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  if (!(await isConnected(req.user, research))) return next(new AppError('You cannot see this paper’s versions', 403));
  res.json(await ResearchVersion.find({ researchId: research._id }).sort({ versionNumber: -1 }));
};

// Every version of every paper this person is connected to.
const listAllVersions = async (req, res) => {
  const ids = await connectedResearchIds(req.user);
  const filter = ids === null ? {} : { researchId: { $in: ids } };
  if (req.query.researchId) {
    if (ids !== null && !ids.includes(String(req.query.researchId))) return res.json([]);
    filter.researchId = req.query.researchId;
  }
  res.json(await ResearchVersion.find(filter).sort({ versionNumber: -1 }));
};

// Adviser attaches a marked-up annotation file (fileUrl/fileName come from POST /api/uploads)
const annotateVersion = async (req, res, next) => {
  const { annotatedFileUrl, annotatedFileName } = req.body;
  const version = await ResearchVersion.findById(req.params.versionId);
  if (!version) return next(new AppError('Version not found', 404));
  const research = await Research.findById(version.researchId);
  if (!research || !isAdviser(req.user, research)) return next(new AppError('Only this paper’s adviser can attach a marked-up file.', 403));
  if (!annotatedFileUrl) return next(new AppError('Please choose the marked-up file.', 400));
  await assertOwnUploads(req.user, [annotatedFileUrl], [version.annotatedFileUrl].filter(Boolean));
  version.annotatedFileUrl = annotatedFileUrl;
  version.annotatedFileName = annotatedFileName;
  await version.save();
  realtime.versionsChanged(research);
  res.json(version);
};

module.exports = { addVersion, updateChapterStatus, listVersionsForResearch, listAllVersions, annotateVersion };
