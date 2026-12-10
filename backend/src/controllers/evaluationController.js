const Evaluation = require('../models/Evaluation');
const Schedule = require('../models/Schedule');
const Research = require('../models/Research');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const { notifyMany } = require('../utils/notify');
const User = require('../models/User');
const realtime = require('../utils/realtime');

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

// Panelist submits a grade sheet (handleAddEvaluation)
const createEvaluation = async (req, res, next) => {
  const { scheduleId, score1, score2, score3, score4, comment, recommendation } = req.body;
  if (!scheduleId || !recommendation) return next(new AppError('scheduleId and recommendation are required', 400));

  const totalScore = [score1, score2, score3, score4].reduce((sum, s) => sum + (Number(s) || 0), 0);

  const evaluation = await Evaluation.create({
    scheduleId, panelistId: req.user._id,
    score1, score2, score3, score4, comment, recommendation,
  });

  const schedule = await Schedule.findByIdAndUpdate(scheduleId, { status: 'completed' }, { returnDocument: 'after' });
  if (schedule) {
    // A title hearing held for a student who has not added research yet has no paper to update.
    const research = schedule.researchId
      ? await Research.findByIdAndUpdate(
        schedule.researchId,
        { status: recommendation === 'Passed' ? 'Completed' : 'Revision Required' },
        { returnDocument: 'after' },
      )
      : null;
    const audience = research ? research.studentIds : (schedule.studentId ? [schedule.studentId] : []);
    if (audience.length) {
      await notifyMany(
        audience,
        'Jury Recommendation Published',
        `Panelist evaluated defense with recommendation: ${recommendation} (Score: ${totalScore}/100)`,
        recommendation === 'Failed' ? 'error' : 'success',
        research ? { researchId: research._id } : undefined,
      );
    }
    if (research) realtime.researchChanged(research);
    realtime.schedulesChanged();
  }

  await logAction(req, 'LOCK_EVALUATION', `Jury member ${req.user.name} submitted grade evaluation out of 100: ${totalScore}`);
  res.status(201).json((await evaluationViews([evaluation]))[0]);
};

const listEvaluationsForSchedule = async (req, res) => {
  res.json(await evaluationViews(await Evaluation.find({ scheduleId: req.params.scheduleId })));
};

const listAllEvaluations = async (req, res) => {
  const filter = {};
  if (req.query.scheduleId) filter.scheduleId = req.query.scheduleId;
  if (req.query.panelistId) filter.panelistId = req.query.panelistId;
  res.json(await evaluationViews(await Evaluation.find(filter)));
};

module.exports = { createEvaluation, listEvaluationsForSchedule, listAllEvaluations };
