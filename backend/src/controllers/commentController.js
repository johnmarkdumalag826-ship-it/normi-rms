const ResearchComment = require('../models/ResearchComment');
const Research = require('../models/Research');
const ResearchVersion = require('../models/ResearchVersion');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { notifyMany } = require('../utils/notify');
const { isConnected, connectedResearchIds, peopleConnectedTo } = require('../utils/access');
const realtime = require('../utils/realtime');

const num = (v) => typeof v === 'number' && Number.isFinite(v);

// A comment can point at highlighted text. Two shapes, checked here so odd data never gets stored:
//   PDF:  { kind: 'pdf',  page, rects: [{ x, y, w, h }], quote }   (rectangles as fractions of the page, 0 to 1)
//   Word: { kind: 'docx', start, end, quote }                       (character positions in the text)
const cleanAnchor = (a) => {
  if (a === undefined || a === null) return undefined;
  if (typeof a !== 'object') return null;
  const quote = String(a.quote || '').slice(0, 1000);
  if (a.kind === 'pdf') {
    if (!Number.isInteger(a.page) || a.page < 1 || !Array.isArray(a.rects) || a.rects.length === 0 || a.rects.length > 100) return null;
    const rects = a.rects.map((r) => ({ x: r?.x, y: r?.y, w: r?.w, h: r?.h }));
    if (!rects.every((r) => num(r.x) && num(r.y) && num(r.w) && num(r.h) && r.x >= -0.01 && r.y >= -0.01 && r.w >= 0 && r.h >= 0 && r.w <= 1.01 && r.h <= 1.01)) return null;
    return { kind: 'pdf', page: a.page, rects, quote };
  }
  if (a.kind === 'docx') {
    if (!Number.isInteger(a.start) || !Number.isInteger(a.end) || a.start < 0 || a.end <= a.start) return null;
    return { kind: 'docx', start: a.start, end: a.end, quote };
  }
  return null;
};

// What the website gets for each comment. The paper comes from the comment's version, and the
// author's name from their account (3NF): neither is stored twice.
async function commentViews(comments) {
  const versionIds = [...new Set(comments.map((c) => String(c.versionId)))];
  const authorIds = [...new Set(comments.map((c) => String(c.authorId)))];
  const [versions, authors] = await Promise.all([
    ResearchVersion.find({ _id: { $in: versionIds } }).select('researchId').lean(),
    User.find({ _id: { $in: authorIds } }).select('name').lean(),
  ]);
  const paperOf = new Map(versions.map((v) => [String(v._id), String(v.researchId)]));
  const nameOf = new Map(authors.map((u) => [String(u._id), u.name]));
  return comments.map((c) => {
    const json = c.toJSON();
    json.researchId = paperOf.get(String(c.versionId)) || (c.researchId ? String(c.researchId) : undefined);
    json.authorName = nameOf.get(String(c.authorId)) || c.authorName || 'Former user';
    json.parentId = c.parentId ? String(c.parentId) : null;
    return json;
  }).filter((c) => c.researchId);
}

async function commentsOfPapers(researchIds) {
  const filter = researchIds === null ? {} : { researchId: { $in: researchIds } };
  const versionIds = (await ResearchVersion.find(filter).select('_id').lean()).map((v) => v._id);
  return ResearchComment.find({ versionId: { $in: versionIds } }).sort({ commentAt: -1 });
}

// GET /api/research/:id/comments  (optionally ?versionId=... for one version: requirement 9)
const listCommentsForResearch = async (req, res, next) => {
  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));
  if (!(await isConnected(req.user, research))) return next(new AppError('You cannot see this paper’s comments', 403));
  let comments = await commentsOfPapers([research._id]);
  if (req.query.versionId) comments = comments.filter((c) => String(c.versionId) === String(req.query.versionId));
  res.json(await commentViews(comments));
};

// GET /api/comments — every comment on the papers this person is connected to.
const listAllComments = async (req, res) => {
  let ids = await connectedResearchIds(req.user);
  if (req.query.researchId) {
    if (ids !== null && !ids.includes(String(req.query.researchId))) return res.json([]);
    ids = [String(req.query.researchId)];
  }
  res.json(await commentViews(await commentsOfPapers(ids)));
};

// POST /api/research/:id/comments   body: { versionId, text, chapter?, anchor?, parentId? }
const createComment = async (req, res, next) => {
  const { chapter, text, anchor, parentId } = req.body;
  if (!text || !String(text).trim()) return next(new AppError('text is required', 400));

  const research = await Research.findById(req.params.id);
  if (!research) return next(new AppError('Research not found', 404));

  // Only people connected to this paper may comment: its group, its adviser, its panel members
  // (from the defense schedule) and Coordinators/Admins.
  if (!(await isConnected(req.user, research))) return next(new AppError('You cannot comment on this paper', 403));

  // A reply belongs to the same version as the comment it answers (requirement 8). Replies are one
  // level deep: answering a reply attaches to its top comment.
  let parent = null;
  let versionId = req.body.versionId;
  if (parentId) {
    parent = await ResearchComment.findById(parentId).catch(() => null);
    if (!parent) return next(new AppError('The comment you are replying to no longer exists', 404));
    if (parent.parentId) parent = await ResearchComment.findById(parent.parentId);
    versionId = parent.versionId;
  }

  // Every comment belongs to one version (requirement 9). Without one, it goes on the newest version.
  const version = versionId
    ? await ResearchVersion.findOne({ _id: versionId, researchId: research._id }).catch(() => null)
    : await ResearchVersion.findOne({ researchId: research._id }).sort({ versionNumber: -1 });
  if (!version) return next(new AppError(versionId ? 'That version does not belong to this paper' : 'This paper has no version to comment on yet', 400));

  const safeAnchor = parent ? undefined : cleanAnchor(anchor);
  if (safeAnchor === null) return next(new AppError('The highlighted text is not valid', 400));

  const comment = await ResearchComment.create({
    versionId: version._id, parentId: parent ? parent._id : null,
    chapter: parent ? parent.chapter : (chapter || 'general'), text: String(text).trim(), anchor: safeAnchor,
    authorId: req.user._id, authorRole: req.user.role,
  });

  // Tell everyone else on the paper, with a link straight to this comment (requirement 10).
  const others = (await peopleConnectedTo(research)).filter((id) => id !== String(req.user._id));
  await notifyMany(
    others,
    parent ? 'New reply' : 'New comment',
    `${req.user.name} ${parent ? 'replied to a comment' : 'commented'} on Version ${version.versionNumber} of "${research.title}".`,
    'info',
    { researchId: research._id, versionId: version._id, commentId: comment._id },
  );
  realtime.commentsChanged(research);

  const [view] = await commentViews([comment]);
  res.status(201).json(view);
};

const resolveComment = async (req, res, next) => {
  const comment = await ResearchComment.findById(req.params.id);
  if (!comment) return next(new AppError('Comment not found', 404));
  const version = await ResearchVersion.findById(comment.versionId).select('researchId');
  const research = version && (await Research.findById(version.researchId));
  if (!(await isConnected(req.user, research))) return next(new AppError('You cannot change this comment', 403));
  comment.resolved = true;
  comment.resolvedBy = req.user._id;
  await comment.save();
  realtime.commentsChanged(research);
  const [view] = await commentViews([comment]);
  res.json(view);
};

module.exports = { listCommentsForResearch, listAllComments, createComment, resolveComment, commentViews };
