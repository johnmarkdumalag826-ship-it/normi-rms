import React, { useMemo, useState } from 'react';
import { CornerDownRight, MessageSquare, Send } from 'lucide-react';
import type { ResearchComment, ResearchVersion } from '../types';
import { Badge, Button, Textarea, chapterNames, cx, formatDateTime, roleLabels } from '../ui';

interface CommentThreadsProps {
  /** Every comment of this paper (any version). */
  comments: ResearchComment[];
  /** Every version of this paper. */
  versions: ResearchVersion[];
  /** The version open in the reader. */
  shownVersionId?: string;
  /** The comment to mark (after a click on a highlight or a notification). */
  focusId?: string | null;
  /** Answer a comment (requirement 8). */
  onReply: (parent: ResearchComment, text: string) => void;
  /** Open the comment's version in the reader and point at its highlight (requirement 10). */
  onShow: (comment: ResearchComment) => void;
}

/**
 * The comments of one paper, kept apart by version (requirement 9), with replies shown under the
 * comment they answer, each with its author and time (requirement 8).
 */
export function CommentThreads({ comments, versions, shownVersionId, focusId, onReply, onShow }: CommentThreadsProps) {
  const [scope, setScope] = useState<'shown' | 'all'>('shown');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const versionNumber = (id: string) => versions.find(v => v.id === id)?.versionNumber;

  const threads = useMemo(() => {
    const top = comments
      .filter(c => !c.parentId)
      .filter(c => scope === 'all' || c.versionId === shownVersionId)
      .sort((a, b) => b.commentAt.localeCompare(a.commentAt));
    return top.map(parent => ({
      parent,
      replies: comments
        .filter(c => c.parentId === parent.id)
        .sort((a, b) => a.commentAt.localeCompare(b.commentAt)),
    }));
  }, [comments, scope, shownVersionId]);

  const shownNumber = shownVersionId ? versionNumber(shownVersionId) : undefined;

  const sendReply = (parent: ResearchComment) => (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    onReply(parent, replyText.trim());
    setReplyText('');
    setReplyTo(null);
  };

  const header = (c: ResearchComment) => (
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
      <span className="font-bold text-slate-900">
        {c.authorName}
        <span className="ml-1.5 text-xs font-normal text-slate-600">({roleLabels[c.authorRole] ?? c.authorRole})</span>
      </span>
      <time dateTime={c.commentAt} className="text-xs text-slate-600">{formatDateTime(c.commentAt)}</time>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-2" role="group" aria-label="Which comments to show">
        {([
          ['shown', shownNumber ? `Version ${shownNumber} only` : 'This version'],
          ['all', 'All versions'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={scope === value}
            onClick={() => setScope(value)}
            className={cx(
              'tap-auto shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer',
              scope === value ? 'border-blue-800 bg-blue-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-700',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {threads.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          {scope === 'shown' ? 'No comments on this version yet.' : 'No comments on this paper yet.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {threads.map(({ parent, replies }) => {
            const vNum = versionNumber(parent.versionId);
            const onShownVersion = parent.versionId === shownVersionId;
            return (
              <li
                key={parent.id}
                id={`comment-${parent.id}`}
                className={cx(
                  'space-y-2 rounded-lg border p-3',
                  focusId === parent.id ? 'border-orange-500 bg-orange-50 ring-2 ring-orange-300' : 'border-slate-200 bg-slate-50',
                )}
              >
                {header(parent)}
                <div className="flex flex-wrap gap-1.5">
                  {vNum !== undefined && <Badge tone={onShownVersion ? 'info' : 'neutral'}>Version {vNum}</Badge>}
                  {parent.chapter !== 'general' && <Badge tone="neutral">{chapterNames[parent.chapter] ?? parent.chapter}</Badge>}
                </div>
                {parent.anchor && (
                  <blockquote className="border-l-4 border-yellow-400 bg-yellow-50 px-2 py-1 text-sm italic text-slate-800">
                    “{parent.anchor.quote}”
                  </blockquote>
                )}
                <p className="whitespace-pre-wrap text-sm text-slate-800">{parent.text}</p>

                {replies.length > 0 && (
                  <ul className="space-y-2 border-l-2 border-slate-300 pl-3" aria-label="Replies">
                    {replies.map(r => (
                      <li
                        key={r.id}
                        id={`comment-${r.id}`}
                        className={cx('space-y-1 rounded-md p-2', focusId === r.id ? 'bg-orange-50 ring-2 ring-orange-300' : 'bg-white')}
                      >
                        {header(r)}
                        <p className="flex gap-1.5 whitespace-pre-wrap text-sm text-slate-800">
                          <CornerDownRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                          <span>{r.text}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-wrap gap-2">
                  {(parent.anchor || !onShownVersion) && (
                    <Button variant="secondary" size="sm" onClick={() => onShow(parent)}>
                      {onShownVersion ? 'Show in the paper' : `Open Version ${vNum ?? ''}`}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={MessageSquare}
                    aria-expanded={replyTo === parent.id}
                    onClick={() => { setReplyTo(replyTo === parent.id ? null : parent.id); setReplyText(''); }}
                  >
                    Reply
                  </Button>
                </div>

                {replyTo === parent.id && (
                  <form onSubmit={sendReply(parent)} className="space-y-2">
                    <Textarea
                      label={`Reply to ${parent.authorName}`}
                      required
                      autoFocus
                      rows={2}
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setReplyTo(null)}>Cancel</Button>
                      <Button type="submit" size="sm" icon={Send}>Send Reply</Button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
