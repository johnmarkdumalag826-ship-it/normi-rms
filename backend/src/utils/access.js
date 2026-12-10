const Research = require('../models/Research');
const Schedule = require('../models/Schedule');

// Who is connected to a research paper, and so may see its versions and comments:
//   - every group member (requirement 6)
//   - its adviser
//   - the panel members of any of its defenses (requirements 12 and 13)
//   - every Coordinator and Admin (they oversee all papers)
// This follows the person's relationship to the paper, whichever role they are acting as.

const OVERSEERS = ['admin', 'coordinator'];
const same = (a, b) => String(a) === String(b);

const isOverseer = (user) => OVERSEERS.includes(user.role);
const isMember = (user, research) => (research.studentIds || []).some((id) => same(id, user._id));
const isAdviser = (user, research) => !!research.adviserId && same(research.adviserId, user._id);
const isOnPanel = async (user, researchId) => !!(await Schedule.exists({ researchId, panelistIds: user._id }));

async function isConnected(user, research) {
  if (!research) return false;
  return isOverseer(user) || isMember(user, research) || isAdviser(user, research) || isOnPanel(user, research._id);
}

// The ids of every paper this person is connected to, or null for "all of them" (Coordinator, Admin).
async function connectedResearchIds(user) {
  if (isOverseer(user)) return null;
  const [own, panel] = await Promise.all([
    Research.find({ $or: [{ studentIds: user._id }, { adviserId: user._id }] }).select('_id').lean(),
    Schedule.find({ panelistIds: user._id, researchId: { $exists: true, $ne: null } }).select('researchId').lean(),
  ]);
  return [...new Set([...own.map((r) => String(r._id)), ...panel.map((s) => String(s.researchId))])];
}

// Everyone to tell about a change on a paper (used for live updates, requirement 7).
async function peopleConnectedTo(research) {
  if (!research) return [];
  const schedules = await Schedule.find({ researchId: research._id }).select('panelistIds').lean();
  const ids = [
    ...(research.studentIds || []),
    research.adviserId,
    ...schedules.flatMap((s) => s.panelistIds || []),
  ].filter(Boolean).map(String);
  return [...new Set(ids)];
}

module.exports = { isOverseer, isMember, isAdviser, isOnPanel, isConnected, connectedResearchIds, peopleConnectedTo };
