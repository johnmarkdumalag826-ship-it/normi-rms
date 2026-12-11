const User = require('../models/User');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const { notify } = require('../utils/notify');
const { publicUser, rolesOf } = require('../utils/userView');

const sanitize = (user) => publicUser(user);

const listUsers = async (req, res) => {
  const users = await User.find().sort({ createdAt: -1 });
  res.json(await Promise.all(users.map(sanitize)));
};

// Minimal-field roster for any authenticated role — populating adviser/panelist
// pickers, sidebar role emulation, comment author display, etc. Unlike listUsers
// (admin-only, full fields), this is intentionally readable by every role.
const listDirectory = async (req, res) => {
  const filter = req.query.role ? { $and: [{ status: 'active' }, User.roleFilter(req.query.role)] } : { status: 'active' };
  const users = await User.find(filter);
  res.json(await Promise.all(users.map(sanitize)));
};

// Handles handleToggleUserStatus / handleUpdateUserRole / handleUpdateUser (profile fields) in one generic PATCH.
// An Admin can never set someone's password here — only that person can, via PATCH /api/auth/change-password.
// `roles` sets every role the person holds (requirement 1); the older single `role` still works and
// replaces the list with that one role.
const updateUser = async (req, res, next) => {
  const { status, role, roles, name, avatar, departmentId, courseId, phone, email } = req.body;
  const user = await User.findById(req.params.id);
  if (!user) return next(new AppError('User not found', 404));

  if (status && status !== user.status) {
    if (!['pending', 'active', 'suspended'].includes(status)) return next(new AppError('Please choose a valid account status.', 400));
    // The person hears that they can now sign in (the notification waits for their first sign-in).
    if (user.status === 'pending' && status === 'active') {
      await notify(user._id, 'Welcome to NORMI RMS', 'Your account was approved. You can now use the system.', 'success');
    }
    user.status = status;
    await logAction(req, 'TOGGLE_USER_STATUS', `Super Admin set account status of ${user.name} to: ${status}`);
  }

  const newRoles = Array.isArray(roles) ? [...new Set(roles.map(String))] : role ? [String(role)] : null;
  if (newRoles) {
    const before = rolesOf(user);
    if (newRoles.join(',') !== before.join(',')) {
      if (newRoles.some((r) => !User.ROLES.includes(r))) return next(new AppError('Please choose a valid role.', 400));
      user.roles = newRoles;
      user.role = undefined; // the old single-role field is no longer used once roles are set
      await logAction(req, 'UPDATE_USER_ROLE', `Super Admin set the roles of ${user.name} to: ${newRoles.join(', ')}`);
    }
  }

  if (email !== undefined && email.toLowerCase() !== user.email) {
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return next(new AppError('An account with this email already exists', 409));
    user.email = email.toLowerCase();
  }
  if (name !== undefined) user.name = name;
  if (avatar !== undefined) user.avatar = avatar;
  // With a program, only the program is kept: the department comes from it (3NF).
  if (courseId !== undefined) user.courseId = courseId || undefined;
  if (departmentId !== undefined) user.departmentId = departmentId || undefined;
  if (user.courseId) user.departmentId = undefined;
  if (phone !== undefined) user.phone = phone;

  await user.save();
  if (name !== undefined || avatar !== undefined || departmentId !== undefined || courseId !== undefined || phone !== undefined || email !== undefined) {
    await logAction(req, 'UPDATE_USER_PROFILE', `Updated user profile/researcher information for: ${user.name}`);
  }

  res.json(await sanitize(user));
};

// Deleting a pending account also serves as "Reject" for a registration (see DashboardAdmin).
const deleteUser = async (req, res, next) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return next(new AppError('User not found', 404));
  await logAction(req, 'DELETE_USER_ACCOUNT', `Academic account deleted: ID ${req.params.id}`);
  res.status(204).send();
};

module.exports = { listUsers, listDirectory, updateUser, deleteUser };
