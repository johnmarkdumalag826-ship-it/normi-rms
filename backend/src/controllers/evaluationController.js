const Evaluation = require('../models/Evaluation');
const Schedule = require('../models/Schedule');
const Research = require('../models/Research');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const { notifyMany } = require('../utils/notify');
const User = require('../models/User');
const realtime = require('../utils/realtime');
const { isOverseer, connectedResearchIds } = require('../utils/access');

// The panel member's name comes from their account, not a stored copy (3NF).
async function evaluationViews(list) {
  const names = new Map((await User.find({ _id: { $in: list.map((e) => e.panelistId) } }).select('name').lean())
    .map((u) => [String(u._id), u.name]));
  return list.map((e) => ({
    ...e.toJSON(),
    panelistName: names.get(String(e.panelistId)) || e.panelistName || 'Former panel member',
    totalScore: (e.score1 || 0) + (e.score2 || 0) + (e.score3 || 0) + (e.score4 || 0),
  }));
}

// How the panel's scores decide what happens to the paper. Every panel member scores once; the
// defense is finished only when all of them have scored. Then the panel's decision is the
// recommendation most of them gave; if no two agree, the strictest one counts.
const STRICTNESS = ['Passed', 'Minor Revision', 'Major Revision', 'Failed'];
const panelDecision = (recommendations) => {
  const counts = new Map();
  for (const r of recommendations) counts.set(r, (counts.get(r) || 0) + 1);
  const [top, topCount] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
  if (topCount * 2 > recommendations.length) return top;
  return recommendations.reduce((worst, r) => (STRICTNESS.indexOf(r) > STRICTNESS.indexOf(worst) ? r : worst));
};
// What the decision does to the paper:
//   - a passed Final Defense finishes the paper (Completed, so it goes into the Repository)
//   - a passed Proposal Defense sends the group back to writing the rest with their adviser
//   - any other decision means the group must revise
//   - a title hearing does not move the paper along
const paperStatusAfter = (type, decision) => {
  if (type === 'title_hearing') return null;
  if (decision !== 'Passed') return 'Revision Required';
  return type === 'final' ? 'Completed' : 'Under Review';
};
const decisionWords = {
  Passed: 'passed', 'Minor Revision': 'passed with small changes',
  'Major Revision': 'needs big changes', Failed: 'did not pass',
};
const typeWords = { title_hearing: 'title hearing', proposal: 'proposal defense', final: 'final defense' };

// A panel member saves their scores for one defense (requirement 12/13 panel work).
const createEvaluation = async (req, res, next) => {
  const { scheduleId, score1, score2, score3, score4, comment, recommendation } = req.body;
  if (!scheduleId || !recommendation) return next(new AppError('Please give all four scores and a recommendation.', 400));
  if (!STRICTNESS.includes(recommendation)) return next(new AppError('Please choose a valid recommendation.', 400));

  const schedule = await Schedule.findById(scheduleId).catch(() => null);
  if (!schedule) return next(new AppError('Defense not found', 404));
  if (!schedule.panelistIds.some((id) => String(id) === String(req.user._id))) {
    return next(new AppError('Only the panel members of this defense can score it.', 403));
  }
  if (schedule.status !== 'scheduled') return next(new AppError('This defense is not open for scoring.', 409));
  if (await Evaluation.exists({ scheduleId, panelistId: req.user._id })) {
    return next(new AppError('You have already scored this defense. Scores cannot be changed after saving.', 409));
  }

  let evaluation;
  try {
    evaluation = await Evaluation.create({
      scheduleId, panelistId: req.user._id,
      score1, score2, score3, score4, comment, recommendation,
    });
  } catch (err) {
    if (err && err.code === 11000) return next(new AppError('You have already scored this defense.', 409));
    if (err && err.name === 'ValidationError') return next(new AppError('Each score must be a number from 0 up to its highest points.', 400));
    throw err;
  }
  const totalScore = evaluation.score1 + evaluation.score2 + evaluation.score3 + evaluation.score4;

  // When every panel member has scored, the defense is finished and the panel's decision is applied.
  const sheets = await Evaluation.find({ scheduleId }).select('recommendation');
  const everyoneScored = sheets.length >= schedule.panelistIds.length;
  let research = schedule.researchId ? await Research.findById(schedule.researchId) : null;
  if (everyoneScored) {
    const decision = panelDecision(sheets.map((e) => e.recommendation));
    schedule.status = 'completed';
    await schedule.save();
    const newStatus = paperStatusAfter(schedule.type, decision);
    if (research && newStatus) {
      research.status = newStatus;
      await research.save();
    }
    const audience = research ? research.studentIds : (schedule.studentId ? [schedule.studentId] : []);
    const link = research ? { researchId: research._id } : undefined;
    const what = typeWords[schedule.type] || 'defense';
    await notifyMany(audience, 'Your defense result', `The panel finished scoring your ${what}: it ${decisionWords[decision]}.`, decision === 'Failed' ? 'error' : 'success', link);
    if (research && research.adviserId) {
      await notifyMany([research.adviserId], 'Defense result', `The panel finished scoring the ${what} of "${research.title}": it ${decisionWords[decision]}.`, 'info', link);
    }
  }

  if (research) realtime.researchChanged(research);
  realtime.schedulesChanged();
  await logAction(req, 'LOCK_EVALUATION', `Panel member ${req.user.name} saved scores (${totalScore}/100) for defense ${schedule._id}`);
  res.status(201).json((await evaluationViews([evaluation]))[0]);
};

// Score sheets are only for the people connected to the defense: its panel members, the students
// and adviser of its paper, and Coordinators and Admins.
async function visibleScheduleIds(user) {
  if (isOverseer(user)) return null;
  const ids = await connectedResearchIds(user);
  const schedules = await Schedule.find({ $or: [
    { panelistIds: user._id }, { studentId: user._id }, { researchId: { $in: ids } },
  ] }).select('_id').lean();
  return schedules.map((s) => String(s._id));
}

const listEvaluationsForSchedule = async (req, res) => {
  const visible = await visibleScheduleIds(req.user);
  if (visible !== null && !visible.includes(String(req.params.scheduleId))) return res.json([]);
  res.json(await evaluationViews(await Evaluation.find({ scheduleId: req.params.scheduleId }).catch(() => [])));
};

const listAllEvaluations = async (req, res) => {
  const filter = {};
  if (req.query.panelistId) filter.panelistId = req.query.panelistId;
  const visible = await visibleScheduleIds(req.user);
  if (visible !== null) filter.scheduleId = { $in: visible };
  if (req.query.scheduleId) {
    if (visible !== null && !visible.includes(String(req.query.scheduleId))) return res.json([]);
    filter.scheduleId = req.query.scheduleId;
  }
  res.json(await evaluationViews(await Evaluation.find(filter).catch(() => [])));
};

module.exports = { createEvaluation, listEvaluationsForSchedule, listAllEvaluations };
