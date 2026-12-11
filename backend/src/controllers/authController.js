const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Department = require('../models/Department');
const Course = require('../models/Course');
const AppError = require('../utils/AppError');
const { logAction } = require('../utils/audit');
const mailer = require('../utils/mailer');
const SignedOutToken = require('../models/SignedOutToken');

const { actAs, rolesOf, publicUser } = require('../utils/userView');

// The token remembers which role the person is acting as (requirement 1).
// Each token has its own id (jwtid), so Sign Out can end that one token.
// "t" is when the token was made, in milliseconds (used to end older tokens after a password change).
const signToken = (user, role) => jwt.sign({ id: user._id, role, t: Date.now() }, process.env.JWT_SECRET, {
  expiresIn: '7d', jwtid: crypto.randomUUID(),
});

const sanitize = (user) => publicUser(user, user.role);

const login = async (req, res, next) => {
  const { email, password } = req.body;
  if (!email || !password) return next(new AppError('email and password are required', 400));

  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return next(new AppError('Invalid email or password', 401));
  }
  if (user.status === 'pending') {
    return next(new AppError('Your account is waiting for approval. An Admin needs to approve it before you can sign in.', 403));
  }
  if (user.status !== 'active') {
    return next(new AppError('This account has been suspended. Please contact the research office.', 403));
  }

  // Everyone starts in their first role; they can switch from the menu if they hold more than one.
  const role = rolesOf(user)[0];
  actAs(user, role);
  await logAction(req, 'USER_LOGIN', 'User signed in.', user);
  res.json({ user: await sanitize(user), token: signToken(user, role) });
};

// Switch which of your own roles you are acting as (requirement 1). A new token is issued, so the
// server's permission checks follow the chosen role, not just the menu.
const switchRole = async (req, res, next) => {
  const { role } = req.body;
  const roles = rolesOf(req.user);
  if (!role || !roles.includes(role)) {
    return next(new AppError('You do not have that role.', 403));
  }
  actAs(req.user, role);
  await logAction(req, 'SWITCH_ROLE', `${req.user.name} is now acting as: ${role}.`);
  res.json({ user: await sanitize(req.user), token: signToken(req.user, role) });
};

// Anyone can ask for an account, but it starts as "pending" and cannot sign in until an Admin approves it.
// The Admin role can never be requested here: Admin accounts are made with the create-admin script.
// A person registers either as a Student, or ticks one or more of Panel Member, Instructor (Adviser)
// and Coordinator (requirements 2 and 4). One email is always one account (requirement 3).
const STAFF_ROLES = User.COMBINABLE_ROLES; // adviser (shown as "Instructor / Adviser"), panelist, coordinator
// Who must say which department they belong to when they register, and who must also say which
// program: students and advisers pick both, a coordinator picks only the department.
const NEEDS_DEPARTMENT = ['student', 'adviser', 'coordinator'];
const NEEDS_PROGRAM = ['student', 'adviser'];

// Accepts `roles: [...]`, or the older single `role`.
const requestedRoles = (body) => {
  const list = Array.isArray(body.roles) ? body.roles : body.role ? [body.role] : [];
  return [...new Set(list.map(String))];
};

const register = async (req, res, next) => {
  const { name, email, password, departmentId, courseId } = req.body;
  const roles = requestedRoles(req.body);
  if (!name || !email || !password || roles.length === 0) {
    return next(new AppError('Please fill in your name, email and password, and choose a role.', 400));
  }
  const validRoles = (roles.length === 1 && roles[0] === 'student') || roles.every((r) => STAFF_ROLES.includes(r));
  if (!validRoles) {
    return next(new AppError('Please choose Student, or one or more of Panel Member, Instructor and Coordinator.', 400));
  }
  if (typeof password !== 'string' || password.length < 8) {
    return next(new AppError('Your password must be at least 8 characters long.', 400));
  }
  if (!/^\S+@\S+\.\S+$/.test(String(email))) return next(new AppError('Please enter a valid email address.', 400));

  const existing = await User.findOne({ email: String(email).trim().toLowerCase() });
  if (existing) {
    return next(new AppError('An account with this email already exists. One person can have only one account. Try signing in instead, or ask the Admin to add a role to your account.', 409));
  }

  const needsDepartment = roles.some((r) => NEEDS_DEPARTMENT.includes(r));
  const needsProgram = roles.some((r) => NEEDS_PROGRAM.includes(r));
  if (needsDepartment) {
    if (!departmentId || (needsProgram && !courseId)) {
      return next(new AppError(needsProgram ? 'Please choose your department and program.' : 'Please choose your department.', 400));
    }
    const department = await Department.findById(departmentId).catch(() => null);
    if (!department) return next(new AppError('Please choose a valid department.', 400));
    if (needsProgram) {
      const course = await Course.findById(courseId).catch(() => null);
      if (!course || String(course.departmentId) !== String(departmentId)) {
        return next(new AppError('Please choose a program that belongs to your department.', 400));
      }
    }
  }

  // With a program, only the program is stored: its department is looked up from it (3NF).
  const user = await User.create({
    name: String(name).trim(), email, password, roles, status: 'pending',
    ...(needsProgram ? { courseId } : needsDepartment ? { departmentId } : {}),
  });
  actAs(user, roles[0]);
  await logAction(req, 'USER_SIGN_UP', `${user.name} (${user.email}) registered as: ${roles.join(', ')}.`, user);

  // A student who was already added to a research group by email joins that group now (requirement 6).
  if (roles.includes('student')) {
    const { linkInvitedStudent } = require('./researchController');
    await linkInvitedStudent(user);
  }

  res.status(201).json({ message: 'You are registered. You can sign in after an Admin approves your registration.' });
};

const me = async (req, res) => {
  res.json({ user: await sanitize(req.user) });
};

// Sign Out ends this token on the server too, so a copy of it cannot be used afterwards.
const logout = async (req, res) => {
  if (req.token && req.token.jti) {
    await SignedOutToken.updateOne(
      { jti: req.token.jti },
      { $setOnInsert: { jti: req.token.jti, expiresAt: new Date(req.token.exp * 1000) } },
      { upsert: true },
    );
  }
  await logAction(req, 'USER_LOGOUT', 'User signed out.');
  res.status(204).send();
};

// Anyone signed in can change their own password this way. Nobody else — not even an Admin —
// can ever set it for them (see userController: PATCH /api/users/:id ignores a password field).
const changePassword = async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    return next(new AppError('Please enter your current password and a new password.', 400));
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return next(new AppError('Your new password must be at least 8 characters long.', 400));
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(currentPassword))) {
    return next(new AppError('Your current password is not correct.', 401));
  }

  user.password = newPassword; // hashed automatically when saved
  await user.save();
  actAs(user, req.user.role);
  await logAction(req, 'CHANGE_OWN_PASSWORD', `${user.name} changed their own password.`, user);

  // Older tokens (other browsers) stop working; this browser gets a new one.
  res.json({ user: await sanitize(user), token: signToken(user, req.user.role) });
};

// Anyone signed in can edit their own name and phone number this way — nothing that affects
// who they are in the system (email, role, department, course, account status) is changeable
// here; an Admin still handles those from Manage Accounts.
const updateMe = async (req, res, next) => {
  const { name, phone } = req.body;
  if (name !== undefined && !String(name).trim()) {
    return next(new AppError('Please enter your name.', 400));
  }

  const user = req.user;
  if (name !== undefined) user.name = String(name).trim();
  if (phone !== undefined) user.phone = String(phone).trim();
  await user.save();
  await logAction(req, 'UPDATE_OWN_PROFILE', `${user.name} updated their own profile.`, user);

  res.json({ user: await sanitize(user) });
};

const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const MAX_RESET_ATTEMPTS = 5;

const generateResetCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// Only the account owner can ever set their password (see changePassword above) — this is how
// they do it without knowing their old one: a 6-digit code emailed to the address on file, which
// proves they control that inbox. The response is the same whether or not the email is registered,
// so this cannot be used to check who has an account.
const forgotPassword = async (req, res, next) => {
  const { email } = req.body;
  if (!email) return next(new AppError('Please enter your email address.', 400));

  const genericMessage = 'If that email has an account, we sent a 6-digit code to it. The code expires in 15 minutes.';
  const user = await User.findOne({ email: String(email).toLowerCase() });

  if (user) {
    const code = generateResetCode();
    user.resetCodeHash = await bcrypt.hash(code, 10);
    user.resetCodeExpires = new Date(Date.now() + RESET_CODE_TTL_MS);
    user.resetCodeAttempts = 0;
    await user.save({ validateBeforeSave: false });

    try {
      await mailer.sendMail({
        to: user.email,
        subject: 'Your NORMI RMS password reset code',
        text: `Hi ${user.name},\n\nYour password reset code is ${code}. It expires in 15 minutes.\n\nIf you did not ask for this, you can ignore this email — your password will not change.`,
      });
    } catch (err) {
      // The reply stays the same, so it never shows whether an email has an account.
      // The problem is written to the server log for the Admin to fix (usually the email settings).
      console.error('Failed to send password reset email:', err.message);
      await logAction(req, 'FORGOT_PASSWORD_EMAIL_FAILED', `The reset code email to ${user.email} could not be sent.`, user);
      return res.json({ message: genericMessage });
    }
    await logAction(req, 'FORGOT_PASSWORD_REQUEST', `${user.name} asked for a password reset code.`, user);
  }

  res.json({ message: genericMessage });
};

const resetPassword = async (req, res, next) => {
  const { email, code, newPassword } = req.body;
  if (!email || !code || !newPassword) {
    return next(new AppError('Please enter your email, the code, and a new password.', 400));
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return next(new AppError('Your new password must be at least 8 characters long.', 400));
  }

  const user = await User.findOne({ email: String(email).toLowerCase() })
    .select('+resetCodeHash +resetCodeExpires +resetCodeAttempts');
  if (!user || !user.resetCodeHash || !user.resetCodeExpires || user.resetCodeExpires < new Date()) {
    return next(new AppError('That code is not valid or has expired. Please ask for a new one.', 400));
  }
  if (user.resetCodeAttempts >= MAX_RESET_ATTEMPTS) {
    return next(new AppError('Too many wrong attempts. Please ask for a new code.', 429));
  }

  const matches = await bcrypt.compare(String(code), user.resetCodeHash);
  if (!matches) {
    user.resetCodeAttempts += 1;
    await user.save({ validateBeforeSave: false });
    return next(new AppError('That code is not correct.', 400));
  }

  user.password = newPassword; // hashed automatically when saved
  user.resetCodeHash = undefined;
  user.resetCodeExpires = undefined;
  user.resetCodeAttempts = 0;
  await user.save();
  await logAction(req, 'RESET_OWN_PASSWORD', `${user.name} reset their own password using an emailed code.`, user);

  res.json({ message: 'Your password has been changed. You can now sign in.' });
};

module.exports = { login, switchRole, register, me, logout, changePassword, updateMe, forgotPassword, resetPassword };
