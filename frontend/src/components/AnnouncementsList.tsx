import { Megaphone, Pin } from 'lucide-react';
import { Announcement } from '../types';
import { Badge, Card, CardHeader, announcementCategory, formatDateLong } from '../ui';

// Announcements from the Coordinators and Admins. Everyone sees them: on every dashboard and on the
// sign-in page, even before signing in. Pinned ones come first (the server sorts them).
export default function AnnouncementsList({ announcements, limit = 5 }: { announcements: Announcement[]; limit?: number }) {
  if (announcements.length === 0) return null;
  const shown = announcements.slice(0, limit);
  return (
    <Card as="section" aria-labelledby="announcements-title">
      <div id="announcements-title">
        <CardHeader
          title="Announcements"
          description="News from the research office."
          icon={<Megaphone className="h-5 w-5" aria-hidden="true" />}
        />
      </div>
      <ul className="max-h-80 space-y-3 overflow-y-auto">
        {shown.map(ann => (
          <li key={ann.id} className="space-y-1.5 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="info">{announcementCategory[ann.category] ?? ann.category}</Badge>
              {ann.isPinned && <Badge tone="warning" icon={Pin}>Pinned</Badge>}
            </div>
            <h3 className="text-base font-bold text-slate-900">{ann.title}</h3>
            <p className="whitespace-pre-line text-sm text-slate-700">{ann.content}</p>
            <p className="text-xs text-slate-600">{formatDateLong(ann.createdAt)} · {ann.authorName}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
