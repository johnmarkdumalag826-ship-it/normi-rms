const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['student', 'adviser', 'coordinator', 'panelist', 'admin'];
// Roles one person may hold together (requirement 1). A student account is always only a student,
// and an admin account is always only an admin.
const COMBINABLE_ROLES = ['adviser', 'panelist', 'coordinator'];

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  name: { type: String, required: true },
  // Every role this person holds. The first one is the role they start in after signing in.
  // Which role they are acting as right now is part of their sign-in token, not stored here.
  roles: {
    type: [{ type: String, enum: ROLES }],
    validate: [
      { validator: (v) => Array.isArray(v) && v.length > 0, message: 'An account needs at least one role.' },
      { validator: (v) => new Set(v).size === v.length, message: 'A role is listed twice.' },
      {
        validator: (v) => v.length === 1 || v.every((r) => COMBINABLE_ROLES.includes(r)),
        message: 'Only Adviser, Panel Member and Coordinator can be combined.',
      },
    ],
  },
  avatar: String,
  // A coordinator (or a panel member) may belong to a department without a program. When a program is
  // set, the department is the program's department (see utils/departments.js), so it is not stored twice.
  departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
  phone: String,
  status: { type: String, enum: ['pending', 'active', 'suspended'], default: 'pending' },
  // "Forgot password" support: a short-lived, hashed code emailed to the account owner.
  // Nobody but the code's recipient can use it, and it expires on its own.
  resetCodeHash: { type: String, select: false },
  resetCodeExpires: { type: Date, select: false },
  resetCodeAttempts: { type: Number, default: 0, select: false },
  // When the password last changed: sign-in tokens made before then stop working.
  passwordChangedAt: { type: Date, select: false },
}, { timestamps: true, strict: true });

// Older records saved a single `role` before accounts could hold several. Until the migration
// script (scripts/migrate-normalize.js) has run, read that old value as a one-role list.
userSchema.add({ role: { type: String, enum: ROLES, select: true } });

userSchema.methods.allRoles = function () {
  if (Array.isArray(this.roles) && this.roles.length) return [...this.roles];
  return this.role ? [this.role] : [];
};

userSchema.pre('validate', function () {
  if ((!this.roles || this.roles.length === 0) && this.role) this.roles = [this.role];
});

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
  if (!this.isNew) this.passwordChangedAt = new Date();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

const User = mongoose.model('User', userSchema);
User.ROLES = ROLES;
User.COMBINABLE_ROLES = COMBINABLE_ROLES;

// Find people who hold a role, whether stored the new way (roles) or the old way (role).
User.roleFilter = (role) => ({ $or: [{ roles: role }, { role, roles: { $size: 0 } }, { role, roles: { $exists: false } }] });

module.exports = User;
