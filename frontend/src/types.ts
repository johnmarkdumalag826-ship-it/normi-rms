export type UserRole = 'student' | 'adviser' | 'coordinator' | 'panelist' | 'admin';

export interface Department {
  id: string;
  name: string;
  code: string;
}

export interface Course {
  id: string;
  departmentId: string;
  name: string;
  code: string;
}

export interface SchoolYear {
  id: string;
  name: string;
  isCurrent: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
  /** For the signed-in person: the role they are acting as now. For others: their first role. */
  role: UserRole;
  /** Every role this person holds (requirement 1). Adviser, Panel Member and Coordinator can be combined. */
  roles: UserRole[];
  avatar?: string;
  departmentId?: string;
  courseId?: string;
  phone?: string;
  registeredAt: string;
  status: 'pending' | 'active' | 'suspended';
}

export type ResearchStatus = 
  | 'Submitted'
  | 'Under Review'
  | 'Revision Required'
  | 'Approved by Adviser'
  | 'Pending Coordinator'
  | 'Scheduled'
  | 'Completed'
  | 'Archived';

export interface ProposalFile {
  id: string;
  name: string;
  url: string;
  size: number;
  uploadedAt: string;
  category: 'proposal_document' | 'research_summary' | 'supporting_files' | 'other_attachments';
}

export interface Research {
  id: string;
  title: string;
  abstract: string;
  departmentId: string;
  courseId: string;
  schoolYearId: string;
  status: ResearchStatus;
  studentIds: string[]; // The first one is the group leader
  memberNames?: string[]; // Older records: members typed as names only
  invitedEmails?: string[]; // Requirement 6: members' emails not registered yet (linked when they register)
  adviserId: string;
  panelistIds?: string[]; // No longer used: the panel lives on the defense schedule
  createdAt: string;
  updatedAt: string;
  keywords: string[];
  viewCount: number;
  downloadCount: number;
  proposalFiles?: ProposalFile[];
}

export interface ChapterStatus {
  status: 'Pending' | 'Approved' | 'Revision Required' | 'Not Submitted';
  feedback?: string;
  lastUpdated?: string;
}

export interface ResearchVersion {
  id: string;
  researchId: string;
  versionNumber: number;
  title: string;
  abstract: string;
  fileUrl: string;
  fileName: string;
  submittedBy: string; // Student User ID
  submittedAt: string;
  annotatedFileUrl?: string; // Uploaded by Adviser
  annotatedFileName?: string;
  type?: 'adviser_check' | 'defense_manuscript';
  chapters: {
    chapter1: ChapterStatus; // Introduction
    chapter2: ChapterStatus; // Review of Related Literature
    chapter3: ChapterStatus; // Requirements Analysis / Methodology
    chapter4: ChapterStatus; // Results and Discussion (if applicable)
    chapter5: ChapterStatus; // Conclusion and Recommendations
  };
}

// Where a comment points in the paper. Shapes match what the backend accepts (see commentController).
export interface PdfRect { x: number; y: number; w: number; h: number } // fractions of the page, 0 to 1
export type CommentAnchor =
  | { kind: 'pdf'; page: number; rects: PdfRect[]; quote: string }
  | { kind: 'docx'; start: number; end: number; quote: string };

export interface ResearchComment {
  id: string;
  researchId: string;
  versionId: string;
  /** Requirement 8: the comment this one answers (replies are one level deep, on the same version). */
  parentId?: string | null;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  chapter: 'chapter1' | 'chapter2' | 'chapter3' | 'chapter4' | 'chapter5' | 'general';
  text: string;
  /** The highlighted part of the paper this comment is about (optional). */
  anchor?: CommentAnchor;
  commentAt: string;
  resolved: boolean;
  resolvedBy?: string;
}

export interface SystemNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
  /** Requirement 10: what the notification is about, so pressing it opens that place. */
  researchId?: string;
  versionId?: string;
  commentId?: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  authorName: string;
  isPinned: boolean;
  createdAt: string;
  category: 'general' | 'defense' | 'deadline' | 'repository';
}

export interface Room {
  id: string;
  name: string;
  location: string;
  capacity: number;
}

export interface PanelAvailability {
  id: string;
  panelistId: string;
  dayOfWeek: string; // 'Monday', 'Tuesday', etc.
  startTime: string; // '08:00'
  endTime: string; // '17:00'
  isAvailable: boolean;
}

export interface Consultation {
  id: string;
  adviserId: string;
  studentId: string;
  dateTime: string;
  topic: string;
  status: 'pending' | 'approved' | 'completed' | 'cancelled';
  meetLink?: string;
}

export interface Schedule {
  id: string;
  /** The paper that will defend. A title hearing for a student with no research yet has none. */
  researchId?: string;
  /** Only for a title hearing held for one student who has not added research yet. */
  studentId?: string;
  date: string; // 'YYYY-MM-DD'
  startTime: string; // '09:00'
  endTime: string; // '10:30'
  roomId: string;
  panelistIds: string[]; // 3 panelists
  status: 'scheduled' | 'completed' | 'cancelled';
  conflictsDetected?: string[];
  type: 'title_hearing' | 'proposal' | 'final';
}

export interface Evaluation {
  id: string;
  scheduleId: string;
  panelistId: string;
  panelistName: string;
  score1: number; // Criteria 1: Problem statement & relevance (20)
  score2: number; // Criteria 2: Literature Review & Methodology (30)
  score3: number; // Criteria 3: System Design & Implementation (30)
  score4: number; // Criteria 4: Presentation & Q&A (20)
  totalScore: number; // calculated 0-100
  comment: string;
  recommendation: 'Passed' | 'Minor Revision' | 'Major Revision' | 'Failed';
  evaluatedAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  role: UserRole;
  action: string;
  ipAddress: string;
  details: string;
  createdAt: string;
}
