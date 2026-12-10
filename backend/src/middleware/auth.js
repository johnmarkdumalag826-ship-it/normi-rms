const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { actAs, rolesOf } = require('../utils/userView');

// Checks the sign-in token. The token also says which of the person's roles they are acting as
// right now (requirement 1); every permission check below uses that role.
const protect = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Not authorized, no token provided', 401));
  }

  try {
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user) return next(new AppError('Not authorized, user no longer exists', 401));
    if (user.status !== 'active') return next(new AppError('Account is not active', 403));
    const roles = rolesOf(user);
    // A role taken away by an Admin stops working at once, even with an older token.
    actAs(user, roles.includes(decoded.role) ? decoded.role : roles[0]);
    req.user = user;
    next();
  } catch (err) {
    next(new AppError('Not authorized, invalid or expired token', 401));
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('You do not have permission to perform this action', 403));
  }
  next();
};

module.exports = { protect, requireRole };
