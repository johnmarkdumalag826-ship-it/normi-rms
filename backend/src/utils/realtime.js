// Live updates (requirement 7). The server tells open browsers when something changed, using
// Socket.IO, and each browser then reloads just that kind of data. Nothing private is sent in the
// message itself: only "what changed" and which paper, so a browser always reloads through the
// normal, permission-checked API.
//
// Rooms: every signed-in browser joins "user:<id>". Coordinators and Admins also join "overseers"
// (they see every paper). A change on a paper goes to everyone connected to it (see utils/access.js).
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

let io = null;

function attach(httpServer, corsOrigin) {
  // Lazy-required to avoid a require cycle (User -> ... -> realtime).
  const User = require('../models/User');
  const { rolesOf } = require('./userView');

  io = new Server(httpServer, { cors: { origin: corsOrigin, credentials: true } });

  // The browser proves who it is with the same sign-in token the API uses.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      const decoded = jwt.verify(String(token || ''), process.env.JWT_SECRET);
      const user = await User.findById(decoded.id);
      if (!user || user.status !== 'active') return next(new Error('Not authorized'));
      const roles = rolesOf(user);
      socket.data.userId = String(user._id);
      socket.data.role = roles.includes(decoded.role) ? decoded.role : roles[0];
      next();
    } catch {
      next(new Error('Not authorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    if (['admin', 'coordinator'].includes(socket.data.role)) socket.join('overseers');
  });
  return io;
}

function toUsers(userIds, event, payload) {
  if (!io) return;
  const rooms = [...new Set(userIds.filter(Boolean).map((id) => `user:${id}`))];
  if (rooms.length) io.to(rooms).emit(event, payload);
}

// Something about a paper changed: tell its people and every Coordinator/Admin.
function aboutResearch(research, event) {
  if (!io || !research) return;
  const { peopleConnectedTo } = require('./access');
  const payload = { researchId: String(research._id || research.id || research) };
  peopleConnectedTo(research)
    .then((ids) => {
      const rooms = [...ids.map((id) => `user:${id}`), 'overseers'];
      io.to(rooms).emit(event, payload);
    })
    .catch((err) => console.error('Live update failed:', err.message));
}

module.exports = {
  attach,
  researchChanged: (research) => aboutResearch(research, 'research:changed'),
  versionsChanged: (research) => aboutResearch(research, 'versions:changed'),
  commentsChanged: (research) => aboutResearch(research, 'comments:changed'),
  schedulesChanged: () => io && io.emit('schedules:changed', {}),
  notificationFor: (userIds) => toUsers(userIds, 'notifications:changed', {}),
};
