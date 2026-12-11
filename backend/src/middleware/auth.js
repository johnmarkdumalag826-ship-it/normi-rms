const jwt = require('jsonwebtoken');
const User = require('../models/User');
const SignedOutToken = require('../models/SignedOutToken');
const AppError = require('../utils/AppError');
const { actAs, rolesOf } = require('../utils/userView');

// Checks a sign-in token and returns the person and the role they are acting as. A token stops
// working when it expires, when its person signs out with it, when the password is changed after
// it was made, or when the account is no longer active. Used by the API and by live updates.
async function checkToken(token) {
  const decoded = jwt.verify(String(token || ''), process.env.JWT_SECRET);
  if (!decoded.jti) throw new AppError('Please sign in again.', 401);
  if (await SignedOutToken.exists({ jti: decoded.jti })) throw new AppError('You have signed out. Please sign in again.', 401);
  const user = await User.findById(decoded.id).select('+passwordChangedAt');
  if (!user) throw new AppError('Not authorized, user no longer exists', 401);
  const madeAt = decoded.t || decoded.iat * 1000;
  if (user.passwordChangedAt && madeAt <= user.passwordChangedAt.getTime()) {
    throw new AppError('Your password was changed. Please sign in again.', 401);
  }
  if (user.status !== 'active') throw new AppError('Account is not active', 403);
  const roles = rolesOf(user);
  // A role taken away by an Admin stops working at once, even with an older token (requirement 1).
  actAs(user, roles.includes(decoded.role) ? decoded.role : roles[0]);
  return { user, decoded };
}

// Checks the sign-in token. The token also says which of the person's roles they are acting as
// right now (requirement 1); every permission check below uses that role.
const protect = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Not authorized, no token provided', 401));
  }
  try {
    const { user, decoded } = await checkToken(header.split(' ')[1]);
    req.user = user;
    req.token = decoded;
    next();
  } catch (err) {
    next(err instanceof AppError ? err : new AppError('Not authorized, invalid or expired token', 401));
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('You do not have permission to perform this action', 403));
  }
  next();
};

module.exports = { protect, requireRole, checkToken };
