const realtime = require('../utils/realtime');

// After any successful change (not a read) on a route, tell open browsers that this kind of data
// changed, so they reload it without a page refresh (requirement 7).
const announceChanges = (emit) => (req, res, next) => {
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode < 400) emit(req);
    });
  }
  next();
};

module.exports = { announceChanges, realtime };
