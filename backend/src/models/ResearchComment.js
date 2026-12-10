const mongoose = require('mongoose');

// A comment always belongs to exactly one version of a paper (requirement 9). A reply points at
// the comment it answers (requirement 8) and always sits on the same version as that comment.
// The paper is reached through the version (3NF): the API still answers with `researchId`,
// looked up from the version. `researchId` stays here only so older records can be read until
// the migration removes it.
const researchCommentSchema = new mongoose.Schema({
  researchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Research' },
  versionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResearchVersion', required: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResearchComment', default: null },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // The role the author was acting as when they wrote it (someone may hold several roles). The
  // author's name is NOT stored: it is looked up from the account (3NF). `authorName` stays only
  // so older records can be read until the migration removes it.
  authorRole: { type: String, enum: ['student', 'adviser', 'coordinator', 'panelist', 'admin'], required: true },
  authorName: { type: String },
  chapter: { type: String, enum: ['chapter1', 'chapter2', 'chapter3', 'chapter4', 'chapter5', 'general'], required: true },
  text: { type: String, required: true },
  // Where in the paper the comment points: a highlighted piece of text (see commentController for the shape)
  anchor: { type: mongoose.Schema.Types.Mixed },
  resolved: { type: Boolean, default: false },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: { createdAt: 'commentAt', updatedAt: true } });

researchCommentSchema.index({ versionId: 1, commentAt: 1 });
researchCommentSchema.index({ parentId: 1 });

module.exports = mongoose.model('ResearchComment', researchCommentSchema);
