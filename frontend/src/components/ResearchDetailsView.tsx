import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText, History, MessageSquare, Send, Upload, Download, UserCheck, Eye,
} from 'lucide-react';
import { Research, ResearchVersion, ResearchComment, User, CommentAnchor } from '../types';
import { resolveFileUrl, uploadFile, ApiError } from '../api/client';
import { downloadFile, fileErrorMessage } from '../api/files';
import { AnnotatedPaper } from './AnnotatedPaper';
import { CommentThreads } from './CommentThreads';
import {
  Alert, Badge, Button, Card, CardHeader, EmptyState, Input, Modal, PageHeader, ResearchStatusBadge, Select,
  Textarea, formatDateTime, type PaperHighlight,
} from '../ui';

interface ResearchDetailsViewProps {
  research: Research;
  versions: ResearchVersion[];
  comments: ResearchComment[];
  user: User;
  // Everyone the signed-in person may see; used to show the student who their adviser is
  users?: User[];
  onBack: () => void;
  onAddComment: (comment: ResearchComment) => void;
  onStudentUploadRevision: (
    researchId: string, title: string, abstract: string, fileName: string, fileUrl: string,
    type: 'adviser_check' | 'defense_manuscript',
  ) => void;
  /** Requirement 10: open this version and point at this comment (from a notification). `n` changes on every request. */
  focusRequest?: { versionId?: string; commentId?: string; n: number } | null;
}

const subtitles: Record<string, string> = {
  student: 'Follow your paper’s progress, read your adviser’s feedback, and send new versions.',
  adviser: 'Read this group’s paper, check each chapter, and leave feedback.',
  panelist: 'Read the newest version, look back at older ones, and see the adviser’s comments. Leave your own comments.',
  coordinator: 'See this paper’s versions, chapters and comments.',
  admin: 'See this paper’s versions, chapters and comments.',
};

export default function ResearchDetailsView({
  research, versions, comments, user, users = [], onBack, onAddComment, onStudentUploadRevision, focusRequest,
}: ResearchDetailsViewProps) {
  const adviser = research.adviserId ? users.find(u => u.id === research.adviserId) : undefined;
  const [newCommentText, setNewCommentText] = useState('');

  // Student: send a new version
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [newTitle, setNewTitle] = useState(research.title);
  const [newAbstract, setNewAbstract] = useState(research.abstract);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadType, setUploadType] = useState<'adviser_check' | 'defense_manuscript'>('adviser_check');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Shown when a file could not be opened (for example: not allowed, or no internet)
  const [fileNotice, setFileNotice] = useState<string | null>(null);

  const handleDownload = (storedUrl: string, name?: string) => {
    setFileNotice(null);
    downloadFile(storedUrl, name).catch(err => setFileNotice(fileErrorMessage(err)));
  };

  // Every version of this paper, newest first. Everyone connected to the paper sees all of them,
  // drafts and defense copies alike (requirements 11 and 13: the panel opens the newest by default
  // and can still go back to older ones).
  const myVersions = versions
    .filter(v => v.researchId === research.id)
    .sort((a, b) => b.versionNumber - a.versionNumber);
  const newestVersion = myVersions[0];

  // The version open in the reader. Empty means "the newest".
  const [shownVersionId, setShownVersionId] = useState('');
  const currentVersion = myVersions.find(v => v.id === shownVersionId) ?? newestVersion;
  const isOlderVersion = !!currentVersion && !!newestVersion && currentVersion.id !== newestVersion.id;
  const paperComments = useMemo(() => comments.filter(c => c.researchId === research.id), [comments, research.id]);

  // Only people who check the paper can highlight text. Students read the highlights and reply in the comments.
  const canMark = user.role !== 'student';
  // The comment (and highlight) to jump to. `n` changes on every click so the same one can be shown again.
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);

  const highlights = useMemo<PaperHighlight[]>(
    () => comments
      .filter(c => c.researchId === research.id && c.anchor && c.versionId === currentVersion?.id)
      .map(c => ({ id: c.id, anchor: c.anchor as CommentAnchor, resolved: c.resolved })),
    [comments, research.id, currentVersion?.id],
  );

  const handleCreateHighlightComment = (text: string, anchor: CommentAnchor) => {
    if (!currentVersion) return;
    onAddComment({
      id: `comm-${Date.now()}`,
      researchId: research.id,
      versionId: currentVersion.id,
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      chapter: 'general',
      text,
      anchor,
      commentAt: new Date().toISOString(),
      resolved: false,
    });
  };

  const openVersion = (versionId: string) => {
    setShownVersionId(versionId === newestVersion?.id ? '' : versionId);
    setFocus(null);
    document.getElementById('paper-viewer')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  // Requirement 10: a comment opens its own version, then points at its highlight.
  const showComment = (c: ResearchComment) => {
    const top = c.parentId ? paperComments.find(p => p.id === c.parentId) ?? c : c;
    setShownVersionId(top.versionId === newestVersion?.id ? '' : top.versionId);
    setFocus({ id: c.id, n: Date.now() });
    setTimeout(() => {
      const target = top.anchor ? document.getElementById('paper-viewer') : document.getElementById(`comment-${c.id}`);
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 50);
  };

  // From a notification: open that version and comment.
  useEffect(() => {
    if (!focusRequest) return;
    const c = focusRequest.commentId ? paperComments.find(x => x.id === focusRequest.commentId) : undefined;
    if (c) showComment(c);
    else if (focusRequest.versionId) openVersion(focusRequest.versionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.n]);

  const handleReply = (parent: ResearchComment, text: string) => {
    onAddComment({
      id: `comm-${Date.now()}`,
      researchId: research.id,
      versionId: parent.versionId,
      parentId: parent.id,
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      chapter: parent.chapter,
      text,
      commentAt: new Date().toISOString(),
      resolved: false,
    });
  };

  // ---- What the student may send, based on where the paper is ----
  const draftStatuses = ['Submitted', 'Under Review', 'Revision Required'];
  const canStudentUpload = user.role === 'student' && research.status !== 'Archived';
  const uploadTypeOptions: { value: 'adviser_check' | 'defense_manuscript'; label: string }[] = draftStatuses.includes(research.status)
    ? [
        { value: 'adviser_check', label: 'A new draft for my adviser to check' },
        { value: 'defense_manuscript', label: 'The defense copy for my panel members' },
      ]
    : [{ value: 'defense_manuscript', label: 'The defense copy for my panel members' }];

  const openUploadModal = () => {
    setNewTitle(research.title);
    setNewAbstract(research.abstract);
    setSelectedFile(null);
    setUploadError(null);
    setUploadType(uploadTypeOptions[0].value);
    setShowUploadModal(true);
  };

  const handleFileChoice = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'pdf' && ext !== 'docx' && ext !== 'doc') {
      setUploadError('Please choose a PDF or Word (DOCX) file.');
      setSelectedFile(null);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setUploadError('That file is too big. Please choose a file smaller than 15 MB.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleStudentUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Please choose a file to send.');
      return;
    }
    setIsUploading(true);
    setUploadError(null);
    try {
      const uploaded = await uploadFile(selectedFile);
      onStudentUploadRevision(
        research.id, newTitle, newAbstract, uploaded.fileName, resolveFileUrl(uploaded.url), uploadType,
      );
      setShowUploadModal(false);
      setSelectedFile(null);
    } catch (err) {
      setUploadError(
        err instanceof ApiError ? err.message : 'We could not upload your file. Please check your internet connection and try again.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() || !currentVersion) return;

    onAddComment({
      id: `comm-${Date.now()}`,
      researchId: research.id,
      versionId: currentVersion.id,
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      chapter: 'general',
      text: newCommentText,
      commentAt: new Date().toISOString(),
      resolved: false
    });

    setNewCommentText('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={research.title}
        subtitle={subtitles[user.role]}
        onBack={onBack}
        backLabel="Go Back"
        action={
          canStudentUpload ? (
            <Button icon={Upload} onClick={openUploadModal}>Send a New Version</Button>
          ) : undefined
        }
      />

      {fileNotice && <Alert tone="danger" title="We could not open the file">{fileNotice}</Alert>}

      {user.role === 'student' && (
        <Card className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <ResearchStatusBadge status={research.status} explain />
          <div className="flex items-start gap-3 sm:max-w-xs">
            <UserCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm text-slate-600">Your adviser</p>
              <p className="text-base font-bold text-slate-900">{adviser ? adviser.name : 'Not assigned yet'}</p>
              {adviser && <p className="break-words text-sm text-slate-600">{adviser.email}</p>}
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {!currentVersion && (
            <Card padded={false}>
              <EmptyState
                icon={FileText}
                title="No paper has been uploaded yet"
                description={
                  user.role === 'student'
                      ? 'Use “Send a New Version” to upload your first file.'
                      : 'The students have not uploaded a file yet.'
                }
              />
            </Card>
          )}

          {/* Which version is open (requirements 11 and 13) */}
          {myVersions.length > 0 && (
            <Card className="space-y-3">
              <Select
                label="Version shown"
                value={currentVersion?.id ?? ''}
                onChange={e => openVersion(e.target.value)}
                hint="The newest version opens first. Choose an older one to read it and its comments."
              >
                {myVersions.map(v => (
                  <option key={v.id} value={v.id}>
                    Version {v.versionNumber}{v.type === 'defense_manuscript' ? ' (defense copy)' : ' (draft)'}
                    {v.id === newestVersion?.id ? ' — newest' : ''} · sent {formatDateTime(v.submittedAt)}
                  </option>
                ))}
              </Select>
              {isOlderVersion && (
                <Alert tone="warning" title={`You are reading Version ${currentVersion!.versionNumber}, not the newest`}>
                  <span className="block">The newest is Version {newestVersion!.versionNumber}.</span>
                  <Button variant="secondary" size="sm" className="mt-2" onClick={() => openVersion(newestVersion!.id)}>
                    Go to the Newest Version
                  </Button>
                </Alert>
              )}
            </Card>
          )}

          {currentVersion && !currentVersion.fileUrl && (
            <Alert tone="info" title={`Version ${currentVersion.versionNumber} has no file to show`}>
              No file was saved for this version. Its comments are still listed on this page.
            </Alert>
          )}

          {/* The paper, with the highlights people made */}
          {currentVersion?.fileUrl && (
            <section id="paper-viewer" aria-labelledby="paper-title" className="scroll-mt-4 space-y-3">
              <div>
                <h2 id="paper-title" className="text-base font-bold text-slate-900">
                  Read the paper (Version {currentVersion.versionNumber}{isOlderVersion ? ', an older version' : ''})
                </h2>
                <p className="text-sm text-slate-600">
                  {canMark
                    ? 'Highlight text to leave a comment on that exact spot. Everyone on this paper can read it.'
                    : 'Highlighted text shows where your adviser or panel left a comment. Press a highlight to read it.'}
                </p>
              </div>
              <AnnotatedPaper
                fileUrl={currentVersion.fileUrl}
                fileName={currentVersion.fileName}
                highlights={highlights}
                focus={focus}
                onHighlightClick={id => setFocus({ id, n: Date.now() })}
                onCreateComment={canMark ? handleCreateHighlightComment : undefined}
              />
            </section>
          )}

          {/* Files sent with the first form */}
          {research.proposalFiles && research.proposalFiles.length > 0 && (
            <Card as="section" aria-labelledby="files-title">
              <CardHeader title="Files sent with the research form" icon={<FileText className="h-5 w-5" aria-hidden="true" />} />
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {research.proposalFiles.map((file, index) => {
                  const sizeInKb = file.size ? Math.round(file.size / 102.4) / 10 : null;
                  const catLabel = file.category === 'proposal_document' ? 'Main document'
                    : file.category === 'research_summary' ? 'Abstract (separate file)'
                    : file.category === 'supporting_files' ? 'Supporting file'
                    : 'Other file';
                  return (
                    <li key={file.id || file.url || index} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <Badge tone="info">{catLabel}</Badge>
                      <p className="truncate text-sm font-semibold text-slate-900" title={file.name}>{file.name}</p>
                      {sizeInKb !== null && <p className="text-xs text-slate-600">Size: {sizeInKb} KB</p>}
                      <Button variant="secondary" size="sm" icon={Download} className="self-start" onClick={() => handleDownload(file.url, file.name)}>
                        Download File
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {/* Versions */}
          <Card as="section" aria-labelledby="versions-title">
            <CardHeader
              title="All versions sent"
              description="Newest first."
              icon={<History className="h-5 w-5" aria-hidden="true" />}
            />
            {myVersions.length === 0 ? (
              <p className="text-sm text-slate-600">No versions have been sent yet.</p>
            ) : (
              <ul className="space-y-3">
                {myVersions.map(ver => (
                  <li key={ver.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="info">Version {ver.versionNumber}</Badge>
                        {ver.id === newestVersion?.id && <Badge tone="success">Newest</Badge>}
                        {ver.type === 'defense_manuscript' && <Badge tone="warning">Defense copy</Badge>}
                        <Badge tone="neutral">
                          {paperComments.filter(c => c.versionId === ver.id).length} comment(s)
                        </Badge>
                      </div>
                      <p className="break-words text-sm font-semibold text-slate-900">{ver.fileName}</p>
                      <p className="text-xs text-slate-600">Sent {formatDateTime(ver.submittedAt)}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        variant={ver.id === currentVersion?.id ? 'primary' : 'secondary'}
                        size="sm"
                        icon={Eye}
                        aria-pressed={ver.id === currentVersion?.id}
                        onClick={() => openVersion(ver.id)}
                      >
                        {ver.id === currentVersion?.id ? 'Open Now' : 'Open This Version'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Download}
                        disabled={!ver.fileUrl}
                        title={ver.fileUrl ? undefined : 'No file was saved for this version.'}
                        onClick={() => ver.fileUrl && handleDownload(ver.fileUrl, ver.fileName)}
                      >
                        Download File
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Conversation */}
        <Card as="section" aria-labelledby="chat-title" className="flex flex-col lg:col-span-4 lg:max-h-[46rem]">
          <CardHeader
            title="Comments"
            description="Each version has its own comments. Press Reply to answer one."
            icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
          />

          <div className="min-h-32 flex-1 overflow-y-auto pr-1">
            <CommentThreads
              comments={paperComments}
              versions={myVersions}
              shownVersionId={currentVersion?.id}
              focusId={focus?.id}
              onReply={handleReply}
              onShow={showComment}
            />
          </div>

          {currentVersion ? (
            <form onSubmit={handlePostComment} className="mt-4 space-y-3 border-t border-slate-200 pt-4">
              <Input
                label={`Write a comment on Version ${currentVersion.versionNumber}`}
                required
                value={newCommentText}
                onChange={e => setNewCommentText(e.target.value)}
                placeholder="Type your comment here"
              />
              <Button type="submit" icon={Send} fullWidth>Post Comment</Button>
            </form>
          ) : (
            <p className="mt-4 border-t border-slate-200 pt-4 text-sm text-slate-600">
              You can write comments after a file has been sent.
            </p>
          )}
        </Card>
      </div>

      {/* Student: send a new version */}
      <Modal
        open={showUploadModal}
        onClose={() => !isUploading && setShowUploadModal(false)}
        title="Send a new version"
        description="Your adviser or panel members will be told when you send it. Fields marked with * are required."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowUploadModal(false)} disabled={isUploading}>Cancel</Button>
            <Button type="submit" form="upload-form" loading={isUploading}>
              {isUploading ? 'Sending…' : uploadType === 'adviser_check' ? 'Send to My Adviser' : 'Send Defense Copy'}
            </Button>
          </>
        }
      >
        <form id="upload-form" onSubmit={handleStudentUploadSubmit} className="space-y-5">
          {uploadError && <Alert tone="danger" title="We could not send your file">{uploadError}</Alert>}

          <Select
            label="What are you sending?"
            required
            value={uploadType}
            onChange={e => setUploadType(e.target.value as typeof uploadType)}
            hint={
              uploadType === 'adviser_check'
                ? 'Only your adviser will receive and check this draft.'
                : 'Your 3 panel members will receive this copy for your defense.'
            }
          >
            {uploadTypeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>

          <Input label="Research title" required value={newTitle} onChange={e => setNewTitle(e.target.value)} />
          <Textarea label="Abstract" required rows={4} value={newAbstract} onChange={e => setNewAbstract(e.target.value)} />

          <div className="space-y-1.5">
            <label htmlFor="upload-file" className="block text-sm font-semibold text-slate-800">
              Your file <span className="text-rose-700" aria-hidden="true">*</span>
              <span className="sr-only"> (required)</span>
            </label>
            <p id="upload-file-hint" className="text-xs text-slate-600">A PDF or Word (DOCX) file, smaller than 15 MB.</p>
            <input
              id="upload-file"
              type="file"
              required
              accept=".pdf,.doc,.docx"
              aria-describedby="upload-file-hint"
              onChange={handleFileChoice}
              className="block w-full cursor-pointer rounded-lg border border-slate-300 bg-white text-sm text-slate-800 file:mr-4 file:min-h-11 file:cursor-pointer file:border-0 file:bg-blue-800 file:px-4 file:text-sm file:font-semibold file:text-white hover:file:bg-blue-900"
            />
            {selectedFile && (
              <p className="text-sm text-slate-800">
                Chosen file: <strong>{selectedFile.name}</strong>
              </p>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
}
