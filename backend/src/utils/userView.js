const { departmentOf } = require('./departments');

// The role someone is acting as for this request (requirement 1). It comes from their sign-in
// token and is set as a plain property, so it is never saved into the database by accident.
function actAs(user, role) {
  Object.defineProperty(user, 'role', { value: role, writable: true, configurable: true, enumerable: true });
  return user;
}

function rolesOf(user) {
  if (typeof user.allRoles === 'function') return user.allRoles();
  if (Array.isArray(user.roles) && user.roles.length) return user.roles;
  return user.role ? [user.role] : [];
}

// What the website gets to know about an account. `role` is the role they are acting as
// (or their first role, for other people's accounts); `roles` is every role they hold.
async function publicUser(user, activeRole) {
  const roles = rolesOf(user);
  return {
    id: user._id,
    email: user.email,
    name: user.name,
    role: activeRole && roles.includes(activeRole) ? activeRole : roles[0],
    roles,
    avatar: user.avatar,
    departmentId: await departmentOf(user),
    courseId: user.courseId,
    phone: user.phone,
    status: user.status,
    registeredAt: user.createdAt,
  };
}

module.exports = { actAs, rolesOf, publicUser };
