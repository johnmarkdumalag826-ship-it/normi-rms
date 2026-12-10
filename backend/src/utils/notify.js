const SystemNotification = require('../models/SystemNotification');
const realtime = require('./realtime');

// `link` (optional) says what the notification is about, so clicking it opens that paper,
// version and comment (requirement 10): { researchId, versionId, commentId }.
const cleanLink = (link) => {
  if (!link) return {};
  const out = {};
  for (const key of ['researchId', 'versionId', 'commentId']) if (link[key]) out[key] = link[key];
  return out;
};

const notify = async (userId, title, message, type = 'info', link) => {
  if (!userId) return null;
  const created = await SystemNotification.create({ userId, title, message, type, ...cleanLink(link) });
  realtime.notificationFor([userId]);
  return created;
};

const notifyMany = (userIds, title, message, type = 'info', link) =>
  Promise.all((userIds || []).map((id) => notify(id, title, message, type, link)));

module.exports = { notify, notifyMany };
