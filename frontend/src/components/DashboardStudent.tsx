import React, { useState } from 'react';
import {
  FileText, Calendar, MessageSquare, CheckCircle2, Clock, ArrowRight,
  Landmark, Compass, Wrench, Plus, UserCheck, Pencil,
} from 'lucide-react';
import { User, Research, ResearchVersion, ResearchComment, Schedule, Room } from '../types';
import { uploadFile, resolveFileUrl, ApiError } from '../api/client';
import {
  Badge, Button, Card, CardHeader, EmptyState, Input, Modal, PageHeader, ResearchStatusBadge, Select, Textarea,
  chapterNames, defenseTypeLabels, formatDateAndTime, formatDateLong, formatTime,
} from '../ui';
import { ResearchGroupCard } from './ResearchGroupCard';
import { updateResearchMembers } from '../api/research';
import { parseEmails, looksLikeEmail } from './ResearchInformationForm';

interface DashboardStudentProps {
  user: User;
  research: Research | null;
  currentVersion: ResearchVersion | undefined;
  versions: ResearchVersion[];
  comments: ResearchComment[];
  schedules: Schedule[];
  rooms: Room[];
  users: User[];
  onNavigateToTimeline: () => void;
  /** Opens the form where the student adds their research title and document. */
  onStartResearch: () => void;
  onStudentUploadRevision: (researchId: string, title: string, abstract: string, fileName: string, fileUrl: string, type: 'adviser_check' | 'defense_manuscript') => void;
  onUpdateResearchDetails?: (updated: Research) => void;
}

export default function DashboardStudent({
  user, research, currentVersion, versions, comments, schedules, rooms, users, 
  onNavigateToTimeline, onStartResearch, onStudentUploadRevision, onUpdateResearchDetails
}: DashboardStudentProps) {

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [activeUploadTab, setActiveUploadTab] = useState<'adviser_check' | 'defense_manuscript'>('adviser_check');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);

  // Modals
  const [showEditDetailsModal, setShowEditDetailsModal] = useState(false);

  // Edit Details fields
  const [editTitle, setEditTitle] = useState(research?.title || '');
  const [editAbstract, setEditAbstract] = useState(research?.abstract || '');
  const [editKeywords, setEditKeywords] = useState(research?.keywords.join(', ') || '');
  const [editMembers, setEditMembers] = useState('');

  // Synchronize edit fields when research loaded
  React.useEffect(() => {
    if (research) {
      setEditTitle(research.title);
      setEditAbstract(research.abstract);
      setEditKeywords(research.keywords.join(', '));
      
      // Requirement 6: the other members, by the email they sign in with (plus invitations not used yet).
      const memberEmails = research.studentIds.slice(1)
        .map(id => users.find(u => u.id === id)?.email)
        .filter((e): e is string => !!e);
      setEditMembers([...memberEmails, ...(research.invitedEmails ?? [])].join(', '));
    }
  }, [research, users]);


  const adviser = research?.adviserId ? users.find(u => u.id === research.adviserId) : undefined;

  const getUpcomingSchedule = () => {
    if (!research) return null;
    return schedules.find(s => (s.researchId === research.id || s.studentId === user.id) && s.status === 'scheduled');
  };

  const mySchedule = getUpcomingSchedule();
  const activeComments = comments.filter(c => c.researchId === research?.id && !c.resolved);

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const validateAndSetFile = (file: File) => {
    setUploadErrorMsg(null);
    const extension = file.name.split('.').pop()?.toLowerCase();
    const isDoc = extension === 'pdf' || extension === 'docx' || extension === 'doc';
    if (!isDoc) {
      setUploadErrorMsg('Please choose a PDF or Word (DOCX) file.');
      return;
    }
    // Limit to 15MB
    if (file.size > 15 * 1024 * 1024) {
      setUploadErrorMsg('That file is too big. Please choose a file smaller than 15 MB.');
      return;
    }
    setSelectedFile(file);
    setUploadSuccess(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !research) return;

    setIsUploading(true);
    setUploadErrorMsg(null);
    try {
      const uploaded = await uploadFile(selectedFile);
      onStudentUploadRevision(
        research.id,
        research.title,
        research.abstract,
        uploaded.fileName,
        resolveFileUrl(uploaded.url),
        activeUploadTab
      );
      setUploadSuccess(true);
      setSelectedFile(null);
      setTimeout(() => setUploadSuccess(false), 4000);
    } catch (err) {
      setUploadErrorMsg(err instanceof ApiError ? err.message : 'We could not upload your file. Please check your internet connection and try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const isLeader = !!research && research.studentIds[0] === user.id;
  const badEditEmails = parseEmails(editMembers).filter(e => !looksLikeEmail(e) || e === user.email.toLowerCase());
  const [membersError, setMembersError] = useState<string | null>(null);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!research || !onUpdateResearchDetails) return;

    let current = research;
    // Requirement 6: the group leader changes the members by email.
    if (isLeader) {
      if (badEditEmails.length) { setMembersError(`Check these: ${badEditEmails.join(', ')}`); return; }
      try {
        current = await updateResearchMembers(research.id, parseEmails(editMembers));
        setMembersError(null);
      } catch (err) {
        setMembersError(err instanceof ApiError ? err.message : 'Could not save the group members.');
        return;
      }
    }

    const keywordsArray = editKeywords.split(',').map(s => s.trim()).filter(Boolean);
    const updated: Research = {
      ...current,
      title: editTitle,
      abstract: editAbstract,
      keywords: keywordsArray,
      updatedAt: new Date().toISOString()
    };

    onUpdateResearchDetails(updated);
    setShowEditDetailsModal(false);
  };

  // A student who has not added their research yet still lands on their dashboard after signing in;
  // this button opens the form when they are ready.
  if (!research) {
    // The coordinator can book a title hearing for a student before they add any research
    const myHearing = schedules
      .filter(s => s.studentId === user.id && !s.researchId && s.status === 'scheduled')
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))[0];
    const hearingRoom = myHearing ? rooms.find(r => r.id === myHearing.roomId) : undefined;
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Welcome, ${user.name}`}
          subtitle="Add your research whenever you are ready. Your progress and your adviser’s feedback will show here."
        />
        {myHearing && (
          <Card as="section" className="space-y-3 border-blue-200 bg-blue-50">
            <CardHeader title="Your title hearing" icon={<Calendar className="h-5 w-5" aria-hidden="true" />} />
            <p className="text-base text-slate-800">
              The coordinator set a title hearing for you. Come ready to present the research titles you are thinking about.
            </p>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-lg bg-white p-3">
                <dt className="font-bold text-slate-900">When</dt>
                <dd className="text-slate-800">{formatDateLong(myHearing.date)}</dd>
                <dd className="text-slate-800">{formatTime(myHearing.startTime)} to {formatTime(myHearing.endTime)}</dd>
              </div>
              <div className="rounded-lg bg-white p-3">
                <dt className="font-bold text-slate-900">Where</dt>
                <dd className="text-slate-800">
                  {myHearing.roomId === 'online' ? 'Online meeting' : hearingRoom ? `${hearingRoom.name} (${hearingRoom.location})` : 'Room to be announced'}
                </dd>
              </div>
              <div className="rounded-lg bg-white p-3">
                <dt className="font-bold text-slate-900">Panel members</dt>
                {myHearing.panelistIds.map(pid => (
                  <dd key={pid} className="text-slate-800">{users.find(u => u.id === pid)?.name ?? 'Panel Member'}</dd>
                ))}
              </div>
            </dl>
          </Card>
        )}
        <Card padded={false}>
          <EmptyState
            icon={FileText}
            title="You have not added your research yet"
            description="When you are ready, add your research title, abstract, adviser and document. Your adviser will be told."
            action={<Button icon={Plus} onClick={onStartResearch}>Add My Research</Button>}
          />
        </Card>
      </div>
    );
  }

  // ---------- Main home page for a student ----------
  const roomName = mySchedule ? rooms.find(r => r.id === mySchedule.roomId)?.name || 'Online meeting room' : '';

  // "What should I do next?" — one clear step for every stage.
  const nextStep: { title: string; text: string; showAction: boolean } = (() => {
    switch (research.status) {
      case 'Revision Required':
        return {
          title: 'Fix your paper and upload the new version',
          text: `Your adviser asked for changes${activeComments.length ? ` (${activeComments.length} comment${activeComments.length === 1 ? '' : 's'} to fix)` : ''}. Read the feedback, fix your paper, then upload it again.`,
          showAction: true,
        };
      case 'Submitted':
      case 'Under Review':
        return {
          title: 'Wait for your adviser’s feedback',
          text: 'Your adviser is reading your paper. You will get a notification when there is feedback. You can upload a new version any time.',
          showAction: true,
        };
      case 'Approved by Adviser':
      case 'Pending Coordinator':
        return {
          title: 'Wait for your defense date',
          text: 'Your adviser approved your paper. The coordinator is now choosing a date, room and panel. You will be told here and by notification.',
          showAction: false,
        };
      case 'Scheduled':
        return {
          title: mySchedule
            ? `Get ready for your defense on ${formatDateAndTime(mySchedule.date, mySchedule.startTime)}`
            : 'Get ready for your defense',
          text: 'Prepare your slides and arrive on time. The date, room and panel members are shown on this page.',
          showAction: false,
        };
      case 'Completed':
        return {
          title: 'Upload your final paper',
          text: 'Your defense is finished. Fix what the panel asked for, then upload your final paper.',
          showAction: true,
        };
      case 'Archived':
        return {
          title: 'You are all done',
          text: 'Your final paper is saved in the Research Repository. Congratulations!',
          showAction: false,
        };
      default:
        return { title: 'Open your research page', text: 'See your paper’s progress and upload changes.', showAction: true };
    }
  })();

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user.name}`}
        subtitle="Here is where your research paper stands and what to do next."
      />

      {/* What should I do next? */}
      <section aria-labelledby="next-step-title">
        <Card className="border-blue-200 bg-blue-50">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-3">
              <p id="next-step-title" className="flex items-center gap-2 text-sm font-bold text-blue-900">
                <Compass className="h-5 w-5" aria-hidden="true" />
                What should I do next?
              </p>
              <h2 className="text-xl font-bold text-slate-900">{nextStep.title}</h2>
              <p className="max-w-2xl text-base text-slate-700">{nextStep.text}</p>
            </div>
            {nextStep.showAction && (
              <Button icon={ArrowRight} onClick={onNavigateToTimeline} className="shrink-0">
                Open My Research
              </Button>
            )}
          </div>
        </Card>
      </section>

      {/* Your research paper */}
      <Card>
        <CardHeader
          title="Your research paper"
          icon={<FileText className="h-5 w-5" aria-hidden="true" />}
          action={onUpdateResearchDetails && (
            <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setShowEditDetailsModal(true)}>
              Edit Details
            </Button>
          )}
        />
        <div className="space-y-4">
          <p className="text-lg font-semibold text-slate-900">{research.title}</p>
          <ResearchStatusBadge status={research.status} explain />
        </div>
      </Card>

      <ResearchGroupCard research={research} users={users} currentUserId={user.id} />

      {/* Quick facts */}
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        <Card className="flex items-start gap-3">
          <UserCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
          <div className="min-w-0">
            <dt className="text-sm text-slate-600">Your adviser</dt>
            <dd className="text-base font-bold text-slate-900">{adviser ? adviser.name : 'Not assigned yet'}</dd>
            {adviser && <dd className="break-words text-sm text-slate-600">{adviser.email}</dd>}
          </div>
        </Card>
        <Card className="flex items-start gap-3">
          <FileText className="mt-0.5 h-6 w-6 shrink-0 text-blue-800" aria-hidden="true" />
          <div>
            <dt className="text-sm text-slate-600">Latest file you sent</dt>
            <dd className="text-base font-bold text-slate-900">
              {currentVersion ? `Version ${currentVersion.versionNumber}` : 'Nothing uploaded yet'}
            </dd>
          </div>
        </Card>
        <Card className="flex items-start gap-3">
          <MessageSquare className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <dt className="text-sm text-slate-600">Comments to fix</dt>
            <dd className="text-base font-bold text-slate-900">
              {activeComments.length === 0 ? 'None right now' : activeComments.length}
            </dd>
          </div>
        </Card>
        <Card className="flex items-start gap-3">
          <Calendar className="mt-0.5 h-6 w-6 shrink-0 text-rose-700" aria-hidden="true" />
          <div>
            <dt className="text-sm text-slate-600">Your defense</dt>
            <dd className="text-base font-bold text-slate-900">
              {mySchedule ? formatDateAndTime(mySchedule.date, mySchedule.startTime) : 'Not set yet'}
            </dd>
          </div>
        </Card>
      </dl>

      {/* Comments and defense */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader
            title={`Comments from your adviser${activeComments.length ? ` (${activeComments.length})` : ''}`}
            description="Fix each comment, then upload a new version on the My Research page."
            icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
          />
          {activeComments.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Nothing to fix right now"
              description="Your adviser has no open comments. When they write one, it will show here."
            />
          ) : (
            <ul className="space-y-3">
              {activeComments.map(comm => (
                <li key={comm.id} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="warning" icon={Wrench}>{chapterNames[comm.chapter] ?? comm.chapter}</Badge>
                    <span className="text-xs text-slate-600">{formatDateLong(comm.commentAt)}</span>
                  </div>
                  <p className="text-sm text-slate-900">{comm.text}</p>
                  <p className="text-xs text-slate-600">From {comm.authorName}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="lg:col-span-4">
          {mySchedule ? (
            <Card className="border-blue-200">
              <CardHeader
                title="Your defense"
                icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
                action={<Badge tone="success" icon={CheckCircle2}>Confirmed</Badge>}
              />
              <p className="text-base font-bold text-slate-900">{defenseTypeLabels[mySchedule.type]}</p>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex items-start gap-2.5">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-blue-800" aria-hidden="true" />
                  <div>
                    <dt className="sr-only">Date</dt>
                    <dd className="text-slate-900">{formatDateLong(mySchedule.date)}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-800" aria-hidden="true" />
                  <div>
                    <dt className="sr-only">Time</dt>
                    <dd className="text-slate-900">{formatTime(mySchedule.startTime)} to {formatTime(mySchedule.endTime)}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-blue-800" aria-hidden="true" />
                  <div>
                    <dt className="sr-only">Room</dt>
                    <dd className="text-slate-900">{roomName}</dd>
                  </div>
                </div>
              </dl>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="text-sm font-bold text-slate-900">Your panel members</p>
                <ul className="mt-1.5 space-y-1 text-sm text-slate-800">
                  {mySchedule.panelistIds.map((pid, idx) => {
                    const u = users.find(x => x.id === pid);
                    return <li key={idx}>{u ? u.name : 'Panel Member'}</li>;
                  })}
                </ul>
              </div>
            </Card>
          ) : (
            <Card padded={false}>
              <EmptyState
                icon={Calendar}
                title="Your defense date is not set yet"
                description="After your adviser approves your paper, the coordinator will choose a date, a room and a panel. It will show here."
              />
            </Card>
          )}
        </div>
      </div>

      {/* Edit details pop-up */}
      <Modal
        open={showEditDetailsModal}
        onClose={() => setShowEditDetailsModal(false)}
        title="Change your research details"
        description="Fields marked with * are required."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowEditDetailsModal(false)}>Cancel</Button>
            <Button type="submit" form="edit-details-form">Save My Changes</Button>
          </>
        }
      >
        <form id="edit-details-form" onSubmit={handleSaveDetails} className="space-y-5">
          <Input label="Research title" required value={editTitle} onChange={e => setEditTitle(e.target.value)} />
          <Textarea label="Abstract" required rows={5} value={editAbstract} onChange={e => setEditAbstract(e.target.value)} />
          <Input
            label="Keywords"
            required
            value={editKeywords}
            onChange={e => setEditKeywords(e.target.value)}
            hint="Separate each keyword with a comma."
          />
          {isLeader ? (
            <Textarea
              label="Email addresses of the other group members"
              optional
              rows={3}
              value={editMembers}
              onChange={e => { setEditMembers(e.target.value); setMembersError(null); }}
              error={membersError ?? undefined}
              hint="Separate them with commas. Remove an email to take that person out of the group. Someone who has not signed up yet is added when they sign up with that email."
            />
          ) : (
            <Input
              label="Group members"
              disabled
              value={editMembers || 'No other group members yet.'}
              readOnly
              hint="Only your group leader can change the group members."
            />
          )}
        </form>
      </Modal>
    </div>
  );
}
