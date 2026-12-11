const mongoose = require('mongoose');

const evaluationSchema = new mongoose.Schema({
  scheduleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Schedule', required: true },
  panelistId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // The panel member's name is looked up from their account (3NF); this stays only so older
  // records can be read until the migration removes it.
  panelistName: { type: String },
  score1: { type: Number, required: true, min: 0, max: 20 },
  score2: { type: Number, required: true, min: 0, max: 30 },
  score3: { type: Number, required: true, min: 0, max: 30 },
  score4: { type: Number, required: true, min: 0, max: 20 },
  // The total is the sum of the four scores, so it is worked out when read, not stored (3NF).
  // This stays only so older records can be read until the migration removes it.
  totalScore: { type: Number, min: 0, max: 100 },
  comment: String,
  recommendation: { type: String, enum: ['Passed', 'Minor Revision', 'Major Revision', 'Failed'], required: true },
}, { timestamps: { createdAt: 'evaluatedAt', updatedAt: false } });

// Each panel member scores a defense once.
evaluationSchema.index({ scheduleId: 1, panelistId: 1 }, { unique: true });

module.exports = mongoose.model('Evaluation', evaluationSchema);
