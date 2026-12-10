const AuditLog = require('../models/AuditLog');
const { rolesOf } = require('./userView');

// `actor` override lets routes without the `protect` middleware (e.g. login, which
// authenticates the user mid-handler rather than beforehand) still log correctly.
// The log keeps the person's name and role as they were at that moment, on purpose: it is a
// history, so it must not change when the account is renamed later.
const logAction = async (req, action, details, actor) => {
  const user = actor || req.user;
  await AuditLog.create({
    userId: user._id,
    userName: user.name,
    role: user.role || rolesOf(user)[0],
    action,
    ipAddress: req.ip,
    details,
  });
};

module.exports = { logAction };
