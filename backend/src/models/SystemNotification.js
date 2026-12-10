const mongoose = require('mongoose');

const systemNotificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ['info', 'success', 'warning', 'error'], default: 'info' },
  read: { type: Boolean, default: false },
  // What the notification is about, so clicking it opens the right paper, version and comment
  // (requirement 10). All optional.
  researchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Research' },
  versionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResearchVersion' },
  commentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResearchComment' },
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = mongoose.model('SystemNotification', systemNotificationSchema);
