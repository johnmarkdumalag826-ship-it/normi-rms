import React, { useState, useEffect } from 'react';
import {
  User, Research, ResearchVersion, ResearchComment, Announcement,
  SystemNotification, Consultation, Schedule, Evaluation, AuditLog, UserRole, ProposalFile,
  Department, Course, SchoolYear, Room, PanelAvailability, ResearchStatus,
} from './types';
import { ShieldAlert } from 'lucide-react';
import { Toast, Button, Card, EmptyState, ErrorState, roleLabels, hasRole } from './ui';

import { fetchCurrentUser, logout as logoutRequest, switchRole as apiSwitchRole } from './api/auth';
import { ApiError } from './api/client';
import { listDirectory, listUsers, updateUser as apiUpdateUser, deleteUser as apiDeleteUser } from './api/users';
import { listDepartments, listCourses, listSchoolYears, listRooms } from './api/lookups';
import {
  listResearch, createResearch, createArchivedResearch, updateResearch as apiUpdateResearch, deleteResearch,
  approveManuscript as apiApproveManuscript, updateResearchStatus as apiUpdateResearchStatus,
  updateResearchAdviser as apiUpdateResearchAdviser, incrementResearchCounts,
  listAllVersions, listVersionsForResearch, addVersion,
  listAllComments, listCommentsForResearch, createComment as apiCreateComment,
} from './api/research';
import { listNotifications, markAllNotificationsRead } from './api/notifications';
import { listAnnouncements, createAnnouncement, deleteAnnouncement } from './api/announcements';
import { listConsultations, createConsultation, approveConsultation } from './api/consultations';
import { listPanelAvailability } from './api/panelAvailability';
import {
  listSchedules, createSchedule, updateSchedule as apiUpdateSchedule,
  cancelSchedule as apiCancelSchedule, deleteSchedule as apiDeleteSchedule, clearDraftSchedules,
} from './api/schedules';
import { listEvaluations, createEvaluation } from './api/evaluations';
import { listAuditLogs } from './api/auditLogs';
import { useLiveUpdates, type LiveTopic } from './api/live';

// Importing Modular sub-components
import Login from './components/Login';
import AnnouncementsList from './components/AnnouncementsList';
import { MyProfileModal } from './components/MyProfileModal';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import RepositoryView from './components/RepositoryView';
import SchedulerCalendar from './components/SchedulerCalendar';
import DefenseSchedulesList from './components/DefenseSchedulesList';
import ResearchDetailsView from './components/ResearchDetailsView';
import DocumentReview from './components/DocumentReview';

// Role Dashboards
import DashboardStudent from './components/DashboardStudent';
import DashboardAdviser, { type AdviserView } from './components/DashboardAdviser';
import DashboardCoordinator from './components/DashboardCoordinator';
import DashboardPanelist, { type PanelistView } from './components/DashboardPanelist';
import DashboardAdmin from './components/DashboardAdmin';
import ResearchInformationForm from './components/ResearchInformationForm';

export default function App() {
  // Session authentication states
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<'checking' | 'ready'>('checking');
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false); // shows a "Try Again" screen if loading fails

  // Database state — all real, fetched from the backend post-login (see the bulk-load
  // effect below). Nothing here is seeded from mock data or persisted to localStorage.
  const [users, setUsers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [researchList, setResearchList] = useState<Research[]>([]);
  const [versions, setVersions] = useState<ResearchVersion[]>([]);
  const [comments, setComments] = useState<ResearchComment[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [panelAvailabilities, setPanelAvailabilities] = useState<PanelAvailability[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Navigation tracking
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showMyProfile, setShowMyProfile] = useState(false);
  const [showStartForm, setShowStartForm] = useState(false); // a student adding their first research
  const [selectedResearchId, setSelectedResearchId] = useState<string | null>(null);
  // Requirement 10: which version and comment to open on the paper page (from a notification).
  const [paperFocus, setPaperFocus] = useState<{ versionId?: string; commentId?: string; n: number } | null>(null);

  // Toast / Status Alerts
  const [alert, setAlert] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const triggerAlert = (message: string, type: 'success' | 'error' = 'success') => {
    setAlert({ message, type });
    // Errors stay longer so people have time to read how to fix them.
    setTimeout(() => setAlert(null), type === 'error' ? 7000 : 4000);
  };

  const handleApiError = (err: unknown, fallback: string) => {
    triggerAlert(err instanceof ApiError ? err.message : fallback, 'error');
  };

  // Announcements are public, so fetch them once on mount.
  useEffect(() => {
    listAnnouncements().then(setAnnouncements).catch(() => {});
  }, []);

  // Silently re-authenticate from a stored JWT (real backend session) before rendering
  // anything, so a page reload doesn't bounce an already-logged-in user back to Login.
  useEffect(() => {
    (async () => {
      const restoredUser = await fetchCurrentUser();
      if (restoredUser) {
        setCurrentUser(restoredUser);
      }
      setAuthStatus('ready');
    })();
  }, []);

  // Once authenticated, load every collection the app needs in one pass. Re-fires
  // whenever the logged-in identity changes (login, logout, or role emulation).
  useEffect(() => {
    if (!currentUser) {
      setUsers([]); setDepartments([]); setCourses([]); setSchoolYears([]); setRooms([]);
      setResearchList([]); setVersions([]); setComments([]);
      setNotifications([]); setConsultations([]); setPanelAvailabilities([]);
      setSchedules([]); setEvaluations([]); setAuditLogs([]);
      return;
    }

    let cancelled = false;
    setIsDataLoading(true);
    setLoadFailed(false);

    (async () => {
      try {
        const [
          directoryUsers, depts, crs, years, roomList,
          research, allVersions, allComments, notifs,
          consultList, availList, schedList, evalList,
        ] = await Promise.all([
          // An Admin needs everyone (also people waiting for approval or suspended); others only see active people
          (currentUser.role === 'admin' ? listUsers() : listDirectory()), listDepartments(), listCourses(), listSchoolYears(), listRooms(),
          listResearch(), listAllVersions(), listAllComments(), listNotifications(),
          listConsultations(), listPanelAvailability(), listSchedules(), listEvaluations(),
        ]);
        if (cancelled) return;

        setUsers(directoryUsers.some(u => u.id === currentUser.id) ? directoryUsers : [...directoryUsers, currentUser]);
        setDepartments(depts);
        setCourses(crs);
        setSchoolYears(years);
        setRooms(roomList);
        setResearchList(research);
        setVersions(allVersions);
        setComments(allComments);
        setNotifications(notifs);
        setConsultations(consultList);
        setPanelAvailabilities(availList);
        setSchedules(schedList);
        setEvaluations(evalList);

        if (currentUser.role === 'admin') {
          const logs = await listAuditLogs();
          if (!cancelled) setAuditLogs(logs);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadFailed(true);
          handleApiError(err, 'We could not load your information. Please check your internet connection and try again.');
        }
      } finally {
        if (!cancelled) setIsDataLoading(false);
      }
    })();

    return () => { cancelled = true; };
    // Also reloads after a role switch: what someone may see depends on the role they act as.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.role]);

  // Requirement 7: live updates. When the server says something changed, reload just that part,
  // so a new comment (or version, schedule, notification...) shows on every open screen within seconds.
  const reloadLive = async (topic: LiveTopic) => {
    if (!currentUser) return;
    try {
      switch (topic) {
        case 'research': setResearchList(await listResearch()); break;
        case 'versions': setVersions(await listAllVersions()); break;
        case 'comments': setComments(await listAllComments()); break;
        case 'notifications': setNotifications(await listNotifications()); break;
        case 'schedules': {
          const [s, e, r] = await Promise.all([listSchedules(), listEvaluations(), listResearch()]);
          setSchedules(s); setEvaluations(e); setResearchList(r);
          break;
        }
      }
    } catch {
      // A missed live reload is not worth an error message: the next change or a page refresh catches up.
    }
  };
  useLiveUpdates(currentUser ? `${currentUser.id}:${currentUser.role}` : null, reloadLive);

  // Auth Operations
  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setActiveTab('dashboard');
    setPaperFocus(null);
  };

  // Requirement 1: act as another of your own roles. The menu, pages and server permissions all follow it.
  const handleSwitchRole = async (role: UserRole) => {
    if (!currentUser || role === currentUser.role) return;
    try {
      const user = await apiSwitchRole(role);
      setSelectedResearchId(null);
      setShowStartForm(false);
      setActiveTab('dashboard');
      setCurrentUser(user);
      triggerAlert(`You are now acting as: ${roleLabels[user.role]}.`);
    } catch (err) {
      handleApiError(err, 'Could not switch your role. Please try again.');
    }
  };

  const handleLogout = () => {
    logoutRequest();
    setCurrentUser(null);
    setActiveTab('dashboard');
    setSelectedResearchId(null);
    // Forget which version a notification pointed at, so the next person does not land on it.
    setPaperFocus(null);
    setShowStartForm(false);
  };

  // Notifications
  const handleMarkNotificationsAsRead = async () => {
    if (!currentUser) return;
    try {
      await markAllNotificationsRead();
      setNotifications(prev => prev.map(n => n.userId === currentUser.id ? { ...n, read: true } : n));
    } catch (err) {
      handleApiError(err, 'Could not mark notifications as read.');
    }
  };

  // Requirement 10: pressing a notification opens its paper, version and comment.
  const handleOpenNotification = (n: SystemNotification) => {
    if (!n.researchId) return;
    if (!researchList.some(r => r.id === n.researchId)) {
      triggerAlert('That paper is not available to you any more.', 'error');
      return;
    }
    setShowStartForm(false);
    setSelectedResearchId(n.researchId);
    setPaperFocus({ versionId: n.versionId, commentId: n.commentId, n: Date.now() });
  };

  // Announcements
  const handleAddAnnouncement = async (ann: Announcement) => {
    try {
      const created = await createAnnouncement({ title: ann.title, content: ann.content, category: ann.category, isPinned: ann.isPinned });
      setAnnouncements(prev => [created, ...prev]);
      triggerAlert("The announcement was posted. Everyone can see it.");
    } catch (err) {
      handleApiError(err, 'Could not publish announcement.');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await deleteAnnouncement(id);
      setAnnouncements(prev => prev.filter(a => a.id !== id));
      triggerAlert("Announcement deleted.");
    } catch (err) {
      handleApiError(err, 'Could not delete announcement.');
    }
  };

  // Research Management Details (Coordinator / Adviser)
  const handleApproveManuscript = async (
    id: string,
    approveOrDecision: boolean | 'Approve' | 'Revision' | 'Reject',
    feedbackNote?: string
  ) => {
    try {
      const updated = await apiApproveManuscript(id, approveOrDecision, feedbackNote);
      setResearchList(prev => prev.map(r => r.id === id ? updated : r));
      if (feedbackNote) {
        const researchComments = await listCommentsForResearch(id);
        setComments(prev => [...researchComments, ...prev.filter(c => c.researchId !== id)]);
      }
      const isApproved = approveOrDecision === true || approveOrDecision === 'Approve';
      triggerAlert(isApproved ? "The draft was approved. The group has been told." : "Revisions were requested. The group has been told.");
    } catch (err) {
      handleApiError(err, 'Could not update manuscript status.');
    }
  };

  // Student upload revision
  const handleStudentUploadRevision = async (
    researchId: string,
    title: string,
    abstract: string,
    fileName: string,
    fileUrl: string,
    type: 'adviser_check' | 'defense_manuscript' = 'adviser_check'
  ) => {
    try {
      const newVersion = await addVersion(researchId, { title, abstract, fileName, fileUrl, type });
      setVersions(prev => [newVersion, ...prev]);
      setResearchList(prev => prev.map(r => r.id === researchId ? {
        ...r, title, abstract, status: type === 'adviser_check' ? 'Submitted' : r.status,
      } : r));
      triggerAlert(type === 'defense_manuscript'
        ? "Your defense copy was sent to the panel."
        : "Your new version was sent to your adviser.");
    } catch (err) {
      handleApiError(err, 'Could not submit revision.');
    }
  };

  // Repository view increments
  const handleIncrementRepositoryCounts = async (id: string, type: 'view' | 'download') => {
    try {
      const updated = await incrementResearchCounts(id, type);
      setResearchList(prev => prev.map(r => r.id === id ? updated : r));
    } catch {
      // A failed view/download counter bump shouldn't interrupt the user with an alert.
    }
  };

  // Comments (ResearchDetailsView, DocumentReview)
  const handleAddComment = async (c: ResearchComment) => {
    try {
      const created = await apiCreateComment(c.researchId, {
        versionId: c.versionId, chapter: c.chapter, text: c.text, anchor: c.anchor, parentId: c.parentId || undefined,
      });
      // The live update may have brought it in already.
      setComments(prev => [created, ...prev.filter(x => x.id !== created.id)]);
    } catch (err) {
      handleApiError(err, 'Could not post comment.');
    }
  };

  // Interactive scheduler schedules
  const handleAddSchedule = async (sched: Schedule) => {
    try {
      const created = await createSchedule({
        researchId: sched.researchId, studentId: sched.studentId, date: sched.date, startTime: sched.startTime,
        endTime: sched.endTime, roomId: sched.roomId, panelistIds: sched.panelistIds, type: sched.type,
      });
      setSchedules(prev => [created, ...prev]);
      // A title hearing does not move a paper along, and one for a student alone has no paper
      if (created.researchId && created.type !== 'title_hearing') {
        setResearchList(prev => prev.map(r => r.id === created.researchId ? { ...r, status: 'Scheduled' } : r));
      }
      triggerAlert("The defense was scheduled. The group, adviser and panel have been told.");
    } catch (err) {
      handleApiError(err, 'Could not register schedule.');
    }
  };

  const handleUpdateSchedule = async (updated: Schedule) => {
    try {
      const { id, ...patch } = updated;
      const saved = await apiUpdateSchedule(id, {
        ...patch, researchId: patch.researchId ?? null, studentId: patch.studentId ?? null,
      });
      setSchedules(prev => prev.map(s => s.id === saved.id ? saved : s));
      triggerAlert("The defense was saved.");
    } catch (err) {
      handleApiError(err, 'Could not update schedule.');
    }
  };

  const handleCancelSchedule = async (scheduleId: string) => {
    try {
      const updated = await apiCancelSchedule(scheduleId);
      setSchedules(prev => prev.map(s => s.id === scheduleId ? updated : s));
      setResearchList(prev => prev.map(r => r.id === updated.researchId ? { ...r, status: 'Approved by Adviser' } : r));
      triggerAlert("Defense schedule cancelled.", "error");
    } catch (err) {
      handleApiError(err, 'Could not cancel schedule.');
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    try {
      const schedObj = schedules.find(s => s.id === scheduleId);
      await apiDeleteSchedule(scheduleId);
      setSchedules(prev => prev.filter(s => s.id !== scheduleId));
      if (schedObj) {
        setResearchList(prev => prev.map(r => r.id === schedObj.researchId ? { ...r, status: 'Approved by Adviser' } : r));
      }
      triggerAlert("Defense schedule deleted.");
    } catch (err) {
      handleApiError(err, 'Could not delete schedule.');
    }
  };

  const handleUpdateResearchAdviser = async (researchId: string, adviserId: string) => {
    try {
      const updated = await apiUpdateResearchAdviser(researchId, adviserId);
      setResearchList(prev => prev.map(r => r.id === researchId ? updated : r));
    } catch (err) {
      handleApiError(err, 'Could not reassign adviser.');
    }
  };

  const handleClearSchedules = async () => {
    try {
      await clearDraftSchedules();
      const [freshSchedules, freshResearch] = await Promise.all([listSchedules(), listResearch()]);
      setSchedules(freshSchedules);
      setResearchList(freshResearch);
      triggerAlert("Defenses that were not finished were cleared.");
    } catch (err) {
      handleApiError(err, 'Could not clear schedules.');
    }
  };

  // Evaluator sheets
  const handleAddEvaluation = async (evalObj: Evaluation) => {
    try {
      const created = await createEvaluation({
        scheduleId: evalObj.scheduleId, score1: evalObj.score1, score2: evalObj.score2,
        score3: evalObj.score3, score4: evalObj.score4, comment: evalObj.comment, recommendation: evalObj.recommendation,
      });
      setEvaluations(prev => [created, ...prev]);
      // The defense is finished, and the paper moves on, only once all 3 panel members have
      // scored: the server decides that, so reload both from it.
      const [freshSchedules, freshResearch] = await Promise.all([listSchedules(), listResearch()]);
      setSchedules(freshSchedules);
      setResearchList(freshResearch);
      triggerAlert("Your scores were saved.");
    } catch (err) {
      handleApiError(err, 'Could not submit evaluation.');
    }
  };

  // Consultations
  const handleAddConsultation = async (cons: Consultation) => {
    try {
      const created = await createConsultation({
        adviserId: cons.adviserId, studentId: cons.studentId, dateTime: cons.dateTime, topic: cons.topic,
      });
      setConsultations(prev => [created, ...prev]);
      triggerAlert("The meeting was set. The student has been told.");
    } catch (err) {
      handleApiError(err, 'Could not set the meeting.');
    }
  };

  const handleApproveConsultation = async (id: string) => {
    try {
      const updated = await approveConsultation(id);
      setConsultations(prev => prev.map(c => c.id === id ? updated : c));
      triggerAlert("The meeting was approved. The student has been told.");
    } catch (err) {
      handleApiError(err, 'Could not approve the meeting.');
    }
  };

  // Admin user directory
  // The account list is only fetched at sign-in, so it never sees a registration someone
  // else sent in afterward on their own — this pulls a fresh copy on demand (e.g. before
  // checking Pending Accounts, or on a timer while that page is open).
  const refreshUsers = async () => {
    if (!currentUser) return;
    try {
      const fresh = currentUser.role === 'admin' ? await listUsers() : await listDirectory();
      setUsers(fresh.some(u => u.id === currentUser.id) ? fresh : [...fresh, currentUser]);
    } catch (err) {
      handleApiError(err, 'Could not refresh the account list.');
    }
  };

  const handleToggleUserStatus = async (id: string) => {
    const target = users.find(u => u.id === id);
    if (!target) return;
    try {
      const nextStatus = target.status === 'active' ? 'suspended' : 'active';
      const updated = await apiUpdateUser(id, { status: nextStatus });
      setUsers(prev => prev.map(u => u.id === id ? updated : u));
      triggerAlert(target.status === 'pending' ? `${target.name}'s account was approved.` : 'User status updated.');
    } catch (err) {
      handleApiError(err, 'Could not update user status.');
    }
  };

  const handleUpdateUserRole = async (id: string, role: UserRole) => {
    try {
      const updated = await apiUpdateUser(id, { role });
      setUsers(prev => prev.map(u => u.id === id ? updated : u));
      triggerAlert("The account's roles were saved.");
    } catch (err) {
      handleApiError(err, 'Could not update user role.');
    }
  };

  // Student & Faculty Profile Updater (admin editing another user's profile)
  const handleUpdateUser = async (updatedUser: User) => {
    try {
      const { id, registeredAt, ...patch } = updatedUser;
      const saved = await apiUpdateUser(id, patch);
      setUsers(prev => prev.map(u => u.id === id ? saved : u));
      if (currentUser && currentUser.id === id) {
        setCurrentUser(saved);
      }
      triggerAlert("The account was saved.");
    } catch (err) {
      handleApiError(err, 'Could not update user profile.');
    }
  };

  // Coordinator state flows Kanban board
  const handleUpdateResearchStatus = async (id: string, status: ResearchStatus) => {
    try {
      const updated = await apiUpdateResearchStatus(id, status);
      setResearchList(prev => prev.map(r => r.id === id ? updated : r));
      triggerAlert(`Status updated to: ${status}`);
    } catch (err) {
      handleApiError(err, 'Could not update research status.');
    }
  };

  // Admin repository management
  const handleAddRepositoryPaper = async (paper: Research) => {
    try {
      const created = await createArchivedResearch({
        title: paper.title, abstract: paper.abstract, departmentId: paper.departmentId,
        courseId: paper.courseId, schoolYearId: paper.schoolYearId, adviserId: paper.adviserId,
        keywords: paper.keywords, status: paper.status, proposalFiles: paper.proposalFiles,
      });
      setResearchList(prev => [created, ...prev]);
      triggerAlert('The paper was published to the Repository.');
    } catch (err) {
      handleApiError(err, 'Could not publish the paper.');
    }
  };

  const handleEditRepositoryPaper = async (paper: Research) => {
    try {
      // Only the fields an Admin may change on a Repository paper (the server checks this too).
      const updated = await apiUpdateResearch(paper.id, {
        title: paper.title, abstract: paper.abstract, keywords: paper.keywords, courseId: paper.courseId,
        schoolYearId: paper.schoolYearId, adviserId: paper.adviserId, proposalFiles: paper.proposalFiles,
      });
      setResearchList(prev => prev.map(r => r.id === paper.id ? updated : r));
      triggerAlert("The paper was saved.");
    } catch (err) {
      handleApiError(err, 'Could not save the paper.');
    }
  };

  const handleDeleteRepositoryPaper = async (id: string) => {
    try {
      await deleteResearch(id);
      setResearchList(prev => prev.filter(r => r.id !== id));
      triggerAlert("The paper was removed from the Repository.");
    } catch (err) {
      handleApiError(err, 'Could not remove the paper.');
    }
  };

  const handleDeleteUserAccount = async (id: string) => {
    try {
      await apiDeleteUser(id);
      setUsers(prev => prev.filter(u => u.id !== id));
      triggerAlert("The account was removed.");
    } catch (err) {
      handleApiError(err, 'Could not delete user account.');
    }
  };

  // Anyone signed in changed their own password.
  const handlePasswordChanged = (updated: User) => {
    setCurrentUser(updated);
    triggerAlert('Your new password was saved.');
  };

  // Anyone signed in edited their own name and/or phone.
  const handleProfileUpdated = (updated: User) => {
    setCurrentUser(updated);
    setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
    triggerAlert('Your profile was saved.');
  };

  const handleCreateTitleProposal = async (data: {
    title: string;
    abstract: string;
    keywords: string[];
    adviserId: string;
    memberEmails: string[];
    fileName: string;
    proposalFiles?: ProposalFile[];
  }) => {
    if (!currentUser) return;
    try {
      const created = await createResearch({
        title: data.title, abstract: data.abstract, keywords: data.keywords,
        adviserId: data.adviserId, fileName: data.fileName, proposalFiles: data.proposalFiles,
        memberEmails: data.memberEmails,
      });
      setResearchList(prev => [created, ...prev]);
      const freshVersions = await listVersionsForResearch(created.id);
      setVersions(prev => [...freshVersions, ...prev]);
      triggerAlert("Your research paper was started and sent to your adviser.");
      setShowStartForm(false);
    } catch (err) {
      handleApiError(err, 'Could not submit research proposal.');
    }
  };

  // The adviser's and panel member's menu pages (requirement 1) share one screen each, showing one part per page.
  const renderAdviserPage = (view: AdviserView) => (
    <DashboardAdviser
      user={currentUser!}
      researchList={researchList}
      versions={versions}
      comments={comments}
      consultations={consultations}
      schedules={schedules}
      rooms={rooms}
      departments={departments}
      courses={courses}
      users={users}
      onSelectResearch={(id) => setSelectedResearchId(id)}
      onApproveManuscript={handleApproveManuscript}
      onAddConsultation={handleAddConsultation}
      onApproveConsultation={handleApproveConsultation}
      view={view}
    />
  );

  const renderPanelistPage = (view: PanelistView) => (
    <DashboardPanelist
      user={currentUser!}
      schedules={schedules}
      researchList={researchList}
      evaluations={evaluations}
      users={users}
      versions={versions}
      comments={comments}
      onAddEvaluation={handleAddEvaluation}
      onSelectResearch={(id) => setSelectedResearchId(id)}
      view={view}
    />
  );

  // Navigation router view
  const renderTabContent = () => {
    // Enforce role-based access control
    const allowedTabs: Record<UserRole, string[]> = {
      student: ['dashboard', 'research-details', 'repository', 'calendar'],
      adviser: ['dashboard', 'assigned-students', 'document-review', 'consultations', 'repository', 'calendar'],
      coordinator: ['dashboard', 'coordinator-manuscripts', 'repository', 'calendar'],
      panelist: ['dashboard', 'assigned-defenses', 'panel-papers', 'panel-scores', 'repository', 'calendar'],
      admin: ['dashboard', 'user-management', 'repository', 'calendar']
    };

    if (currentUser && !allowedTabs[currentUser.role].includes(activeTab)) {
      return (
        <Card className="max-w-lg mx-auto mt-8">
          <EmptyState
            icon={ShieldAlert}
            title="This page is not available for your account"
            description={`Your role is ${roleLabels[currentUser.role]}, and this page is for someone else. You can go back to your home page.`}
            action={<Button onClick={() => setActiveTab('dashboard')}>Go to My Dashboard</Button>}
          />
        </Card>
      );
    }

    if (selectedResearchId) {
      const res = researchList.find(r => r.id === selectedResearchId)!;
      return (
        <ResearchDetailsView
          research={res}
          versions={versions}
          comments={comments}
          user={currentUser!}
          users={users}
          onBack={() => setSelectedResearchId(null)}
          onAddComment={handleAddComment}
          onStudentUploadRevision={handleStudentUploadRevision}
          focusRequest={paperFocus}
        />
      );
    }

    switch (activeTab) {
      case 'dashboard':
        if (currentUser?.role === 'student') {
          const res = researchList.find(r => r.studentIds.includes(currentUser.id));
          const currentVer = res ? versions.filter(v => v.researchId === res.id).sort((a,b) => b.versionNumber - a.versionNumber)[0] : undefined;
          if (!res && showStartForm) {
            return (
              <ResearchInformationForm
                user={currentUser}
                advisers={users.filter(u => hasRole(u, 'adviser'))}
                onSubmit={handleCreateTitleProposal}
                onCancel={() => setShowStartForm(false)}
              />
            );
          }
          return (
            <DashboardStudent
              user={currentUser}
              research={res || null}
              currentVersion={currentVer}
              versions={versions}
              comments={comments}
              schedules={schedules}
              rooms={rooms}
              users={users}
              onNavigateToTimeline={() => {
                if (res) setSelectedResearchId(res.id);
              }}
              onStartResearch={() => setShowStartForm(true)}
              onStudentUploadRevision={handleStudentUploadRevision}
              onUpdateResearchDetails={async (updated: Research) => {
                try {
                  // A group member may change only the title, abstract and keywords.
                  const saved = await apiUpdateResearch(updated.id, {
                    title: updated.title, abstract: updated.abstract, keywords: updated.keywords,
                  });
                  setResearchList(prev => prev.map(r => r.id === updated.id ? saved : r));
                  triggerAlert("Your paper's details were saved.");
                } catch (err) {
                  handleApiError(err, 'Could not update research details.');
                }
              }}
            />
          );
        } else if (currentUser?.role === 'adviser') {
          return renderAdviserPage('home');
        } else if (currentUser?.role === 'coordinator') {
          return (
            <DashboardCoordinator
              user={currentUser}
              researchList={researchList}
              announcements={announcements}
              rooms={rooms}
              users={users}
              onAddAnnouncement={handleAddAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onApproveManuscript={handleApproveManuscript}
              onGoToSchedule={() => setActiveTab('calendar')}
              onGoToRepository={() => setActiveTab('repository')}
            />
          );
        } else if (currentUser?.role === 'panelist') {
          return (
            renderPanelistPage('home')
          );
        } else if (currentUser?.role === 'admin') {
          return (
            <DashboardAdmin
              user={currentUser}
              users={users}
              schedules={schedules}
              researchList={researchList}
              departments={departments}
              courses={courses}
              rooms={rooms}
              onToggleUserStatus={handleToggleUserStatus}
              onUpdateUserRole={handleUpdateUserRole}
              onUpdateUser={handleUpdateUser}
              onDeleteUserAccount={handleDeleteUserAccount}
              onRefreshUsers={refreshUsers}
            />
          );
        }
        return <p className="text-sm text-slate-600">Getting your home page ready…</p>;

      case 'repository':
        return (
          <RepositoryView
            user={currentUser!}
            researchList={researchList}
            departments={departments}
            courses={courses}
            schoolYears={schoolYears}
            users={users}
            onIncrementCounts={handleIncrementRepositoryCounts}
            onAddPaper={handleAddRepositoryPaper}
            onEditPaper={handleEditRepositoryPaper}
            onDeletePaper={handleDeleteRepositoryPaper}
          />
        );

      case 'calendar':
        if (currentUser?.role === 'coordinator') {
          return (
            <SchedulerCalendar
              schedules={schedules}
              rooms={rooms}
              users={users}
              researchList={researchList}
              currentUser={currentUser}
              onAddSchedule={handleAddSchedule}
              onUpdateSchedule={handleUpdateSchedule}
              onCancelSchedule={handleCancelSchedule}
              onDeleteSchedule={handleDeleteSchedule}
              onUpdateResearchAdviser={handleUpdateResearchAdviser}
            />
          );
        } else {
          return (
            <DefenseSchedulesList
              schedules={schedules}
              rooms={rooms}
              users={users}
              researchList={researchList}
              currentUser={currentUser!}
            />
          );
        }

      case 'research-details':
        // For students, find their own research details immediately
        if (currentUser?.role === 'student') {
          const res = researchList.find(r => r.studentIds.includes(currentUser.id));
          if (res) {
            return (
              <ResearchDetailsView
                research={res}
                versions={versions}
                comments={comments}
                user={currentUser}
                users={users}
                onBack={() => setActiveTab('dashboard')}
                onAddComment={handleAddComment}
                      onStudentUploadRevision={handleStudentUploadRevision}
              />
            );
          }
        }
        return (
          <Card>
            <EmptyState
              title="You have not added your research yet"
              description="Once you add your research, its progress and your adviser's feedback will show here."
              action={<Button onClick={() => { setActiveTab('dashboard'); setShowStartForm(true); }}>Add My Research</Button>}
            />
          </Card>
        );

      case 'assigned-students':
        if (currentUser?.role === 'adviser') return renderAdviserPage('groups');
        break;

      case 'consultations':
        if (currentUser?.role === 'adviser') return renderAdviserPage('consultations');
        break;

      case 'coordinator-manuscripts':
        if (currentUser?.role === 'coordinator') {
          return (
            <DashboardCoordinator
              user={currentUser}
              researchList={researchList}
              announcements={announcements}
              rooms={rooms}
              users={users}
              onAddAnnouncement={handleAddAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onApproveManuscript={handleApproveManuscript}
              onGoToSchedule={() => setActiveTab('calendar')}
              onGoToRepository={() => setActiveTab('repository')}
            />
          );
        }
        break;

      case 'announcements-board':
        if (currentUser?.role === 'coordinator') {
          return (
            <DashboardCoordinator
              user={currentUser}
              researchList={researchList}
              announcements={announcements}
              rooms={rooms}
              users={users}
              onAddAnnouncement={handleAddAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onApproveManuscript={handleApproveManuscript}
              onGoToSchedule={() => setActiveTab('calendar')}
              onGoToRepository={() => setActiveTab('repository')}
            />
          );
        }
        break;

      case 'assigned-defenses':
        if (currentUser?.role === 'panelist') return renderPanelistPage('defenses');
        break;

      case 'panel-papers':
        if (currentUser?.role === 'panelist') return renderPanelistPage('papers');
        break;

      case 'panel-scores':
        if (currentUser?.role === 'panelist') return renderPanelistPage('scores');
        break;

      case 'document-review':
        if (currentUser?.role === 'adviser') {
          return (
            <DocumentReview
              user={currentUser}
              researchList={researchList}
              versions={versions}
              comments={comments}
              onAddComment={handleAddComment}
              onApproveManuscript={handleApproveManuscript}
            />
          );
        }
        break;

      case 'user-management':
        if (currentUser?.role === 'admin') {
          return (
            <DashboardAdmin
              user={currentUser}
              users={users}
              schedules={schedules}
              researchList={researchList}
              departments={departments}
              courses={courses}
              rooms={rooms}
              activeSection="user-management"
              onToggleUserStatus={handleToggleUserStatus}
              onUpdateUserRole={handleUpdateUserRole}
              onUpdateUser={handleUpdateUser}
              onDeleteUserAccount={handleDeleteUserAccount}
              onRefreshUsers={refreshUsers}
            />
          );
        }
        break;

      default:
        return (
          <Card>
            <EmptyState
              title="We could not find that page"
              description="Please choose a page from the menu."
              action={<Button onClick={() => setActiveTab('dashboard')}>Go to Dashboard</Button>}
            />
          </Card>
        );
    }
  };

  // Wait for the silent session-restore check before deciding Login vs the app,
  // otherwise an already-logged-in user briefly flashes the sign-in page on every reload.
  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 rounded-full border-4 border-blue-800 border-t-transparent animate-spin" aria-hidden="true"></div>
          <p className="text-base font-semibold text-slate-700">Signing you in…</p>
        </div>
      </div>
    );
  }

  // Not signed in: go straight to the sign-in page (it also lets new people ask for an account)
  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} announcements={announcements} />;
  }

  // Once logged in, wait for the bulk data load before rendering dashboards — otherwise
  // every collection briefly renders empty while the initial fetch is still in flight.
  if (currentUser && isDataLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 rounded-full border-4 border-blue-800 border-t-transparent animate-spin" aria-hidden="true"></div>
          <p className="text-base font-semibold text-slate-700">Getting your page ready…</p>
        </div>
      </div>
    );
  }

  if (currentUser && loadFailed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="max-w-lg w-full">
          <ErrorState
            title="We could not load your information"
            description="This is usually a slow or lost internet connection. Please check it and try again."
            onRetry={() => window.location.reload()}
          />
          <div className="text-center pb-2">
            <Button variant="ghost" onClick={handleLogout}>Sign Out</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="relative flex h-screen bg-slate-50 text-slate-800 font-sans overflow-hidden">
      {/* Skip link: lets keyboard users jump past the menu */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-blue-900 focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Pop-up message ("Saved!", or what went wrong) */}
      {alert && <Toast message={alert.message} type={alert.type} />}

      {/* Profile and settings (opened from the header) — every role can see and use this,
          including changing their own password. */}
      {currentUser && (
        <MyProfileModal
          open={showMyProfile}
          onClose={() => setShowMyProfile(false)}
          user={currentUser}
          departments={departments}
          courses={courses}
          onProfileUpdated={handleProfileUpdated}
          onPasswordChanged={handlePasswordChanged}
        />
      )}

      {/* Menu */}
      <Sidebar
        user={currentUser!}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setSelectedResearchId(null);
        }}
        onLogout={handleLogout}
        onSwitchRole={handleSwitchRole}
        users={users}
        isSidebarOpen={isSidebarOpen}
        onCloseSidebar={() => setIsSidebarOpen(false)}
      />

      {/* Main viewport area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        {/* Unified Top header coordinates */}
        <Header
          user={currentUser!}
          notifications={notifications}
          onMarkNotificationsAsRead={handleMarkNotificationsAsRead}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onOpenProfile={() => setShowMyProfile(true)}
          activeTab={selectedResearchId ? 'manuscript-details' : activeTab}
          onOpenNotification={handleOpenNotification}
        />

        {/* Dynamic content canvas */}
        {/* "relative" keeps hidden screen-reader labels inside this scrolling area, so they never make
            the whole page taller than the window (that left an empty band below the app). */}
        <main id="main-content" tabIndex={-1} className="relative flex-1 overflow-y-auto px-4 py-6 sm:px-6 md:px-8 md:py-8 space-y-6 focus:outline-none">
          <div className="mx-auto w-full max-w-7xl space-y-6">
            {/* Announcements are for everyone, so every dashboard shows them. The Coordinator's own
                dashboard already lists them, with Delete buttons. */}
            {activeTab === 'dashboard' && currentUser.role !== 'coordinator' && <AnnouncementsList announcements={announcements} />}
            {renderTabContent()}
          </div>
        </main>
      </div>
    </div>
  );
}
