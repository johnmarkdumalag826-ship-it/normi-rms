const mongoose = require('mongoose');

const proposalFileSchema = new mongoose.Schema({
  name: { type: String, required: true },
  url: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedAt: { type: Date, default: Date.now },
  category: {
    type: String,
    enum: ['proposal_document', 'research_summary', 'supporting_files', 'other_attachments'],
    required: true,
  },
}, { _id: false });

const researchSchema = new mongoose.Schema({
  title: { type: String, required: true },
  abstract: { type: String, required: true },
  // The department is the program's department, so only the program is stored (3NF, requirement 15).
  // The API still answers with `departmentId`, looked up from the program (see utils/departments.js).
  // `departmentId` stays here only so older records can be read until the migration removes it.
  departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  schoolYearId: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolYear', required: true },
  status: {
    type: String,
    enum: ['Submitted', 'Under Review', 'Revision Required', 'Approved by Adviser',
           'Pending Coordinator', 'Scheduled', 'Completed', 'Archived'],
    default: 'Submitted',
  },
  // The group (requirement 6): every member with an account. The first one is the group leader (the
  // person who sent the paper in). Every member can open the paper, its versions and its files.
  // In the ERD this is the ResearchMember link table (research, student, is-leader = first in this list).
  studentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  // Members the leader added by email who have not registered yet. They join studentIds
  // automatically when they register with that email, and the email is then removed from here.
  invitedEmails: [{ type: String, lowercase: true, trim: true }],
  // Older papers only: member names typed before members were linked by email. Kept for display.
  memberNames: [String],
  adviserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // The panel is stored on each defense (Schedule.panelistIds), not on the paper (requirement 15).
  keywords: [String],
  viewCount: { type: Number, default: 0 },
  downloadCount: { type: Number, default: 0 },
  proposalFiles: [proposalFileSchema],
}, { timestamps: true });

module.exports = mongoose.model('Research', researchSchema);
