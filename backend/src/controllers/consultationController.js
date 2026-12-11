const Consultation = require('../models/Consultation');
const Research = require('../models/Research');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const { notify } = require('../utils/notify');
const { isOverseer } = require('../utils/access');

// Meetings between an adviser and a student of one of their groups.
//   - Each person sees only their own meetings; Coordinators and Admins see all of them.
//   - An adviser sets a meeting with a student of their own groups: it is approved at once.
//   - A student asks their own adviser for a meeting: it waits for the adviser's approval.
//   - Only the adviser approves or completes a meeting; either of them can cancel it.
// The system does not make up a meeting link: the adviser may add a real one.

const sameId = (a, b) => String(a) === String(b);
const advisesStudent = (adviserId, studentId) => Research.exists({ adviserId, studentIds: studentId });

const cleanLink = (value) => {
  if (value === undefined || value === null || value === '') return undefined;
  const text = String(value).trim();
  if (!/^https:\/\/\S+$/i.test(text) || text.length > 300) throw new AppError('The meeting link must be a full https:// address.', 400);
  return text;
};

const listConsultations = async (req, res) => {
  const filter = {};
  if (req.query.adviserId) filter.adviserId = req.query.adviserId;
  if (req.query.studentId) filter.studentId = req.query.studentId;
  if (!isOverseer(req.user)) filter.$or = [{ adviserId: req.user._id }, { studentId: req.user._id }];
  res.json(await Consultation.find(filter).sort({ dateTime: -1 }).catch(() => []));
};

const createConsultation = async (req, res, next) => {
  const { adviserId, studentId, dateTime, topic, meetLink } = req.body || {};
  if (!dateTime || Number.isNaN(Date.parse(dateTime)) || !topic || !String(topic).trim()) {
    return next(new AppError('Please choose a date and time and say what the meeting is about.', 400));
  }
  let data;
  if (req.user.role === 'adviser') {
    if (!studentId || !(await advisesStudent(req.user._id, studentId).catch(() => null))) {
      return next(new AppError('You can only set meetings with students of your own groups.', 403));
    }
    data = { adviserId: req.user._id, studentId, status: 'approved' };
  } else if (req.user.role === 'student') {
    if (!adviserId || !(await advisesStudent(adviserId, req.user._id).catch(() => null))) {
      return next(new AppError('You can only ask your own adviser for a meeting.', 403));
    }
    data = { adviserId, studentId: req.user._id, status: 'pending' };
  } else {
    return next(new AppError('Only advisers and students can set meetings.', 403));
  }

  const consultation = await Consultation.create({
    ...data, dateTime, topic: String(topic).trim().slice(0, 200), meetLink: cleanLink(meetLink),
  });
  const other = req.user.role === 'adviser' ? consultation.studentId : consultation.adviserId;
  await notify(other,
    req.user.role === 'adviser' ? 'New meeting with your adviser' : 'A student asked for a meeting',
    `${req.user.name}: "${consultation.topic}" on ${new Date(consultation.dateTime).toLocaleString('en-PH')}.`,
    'info');
  await logAction(req, 'ADD_CONSULTATION', `${req.user.name} set a meeting: "${consultation.topic}"`);
  res.status(201).json(consultation);
};

const updateConsultation = async (req, res, next) => {
  const consultation = await Consultation.findById(req.params.id).catch(() => null);
  if (!consultation) return next(new AppError('Consultation not found', 404));
  const isItsAdviser = sameId(consultation.adviserId, req.user._id);
  const isItsStudent = sameId(consultation.studentId, req.user._id);
  if (!isItsAdviser && !isItsStudent) return next(new AppError('This is not your meeting.', 403));

  const { status, meetLink } = req.body || {};
  if (status !== undefined && status !== consultation.status) {
    if (!['approved', 'completed', 'cancelled'].includes(status)) return next(new AppError('Please choose a valid status.', 400));
    if (status !== 'cancelled' && !isItsAdviser) return next(new AppError('Only the adviser can approve or finish a meeting.', 403));
    if (consultation.status === 'cancelled' || consultation.status === 'completed') {
      return next(new AppError('This meeting is already closed.', 409));
    }
    consultation.status = status;
  }
  if (meetLink !== undefined) {
    if (!isItsAdviser) return next(new AppError('Only the adviser can set the meeting link.', 403));
    consultation.meetLink = cleanLink(meetLink);
  }
  await consultation.save();

  const other = isItsAdviser ? consultation.studentId : consultation.adviserId;
  if (status !== undefined) {
    const words = { approved: 'approved', completed: 'marked done', cancelled: 'cancelled' }[consultation.status];
    await notify(other, 'Meeting update', `${req.user.name} ${words} the meeting "${consultation.topic}".`, 'info');
  }
  await logAction(req, 'UPDATE_CONSULTATION', `${req.user.name} updated meeting "${consultation.topic}" (${consultation.status}).`);
  res.json(consultation);
};

module.exports = { listConsultations, createConsultation, updateConsultation };
