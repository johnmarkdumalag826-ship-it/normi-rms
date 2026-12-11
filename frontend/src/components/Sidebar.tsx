import React, { useEffect } from 'react';
import {
  Home, FileText, CalendarDays, BookOpen, ClipboardCheck,
  LogOut, X, FileSearch, UserCog, Users, MessageSquare, Award, Repeat,
  type LucideIcon,
} from 'lucide-react';
import { User, UserRole } from '../types';
import { getPageTitle, cx, BrandLogo, roleLabels } from '../ui';

interface SidebarProps {
  user: User;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onLogout: () => void;
  users: User[];
  isSidebarOpen: boolean;
  onCloseSidebar: () => void;
  /** Act as another of your roles (requirement 1). Shown only when you hold more than one. */
  onSwitchRole?: (role: UserRole) => void;
}

interface NavItem { id: string; icon: LucideIcon }
interface NavGroup { heading: string; items: NavItem[] }

/**
 * The menu. Page ids (dashboard, repository, ...) are internal and unchanged; only the
 * words people read come from getPageTitle(). Pages that were listed twice but opened the
 * exact same screen (e.g. "Adviser Dashboard" and "Assigned Groups") now appear once.
 */
function getNavGroups(role: UserRole): NavGroup[] {
  const work: Record<UserRole, NavItem[]> = {
    student: [
      { id: 'dashboard', icon: Home },
      { id: 'research-details', icon: FileText },
    ],
    // Requirement 1: the adviser and the panel member each get their own menu.
    adviser: [
      { id: 'dashboard', icon: Home },
      { id: 'assigned-students', icon: Users },
      { id: 'document-review', icon: FileSearch },
      { id: 'consultations', icon: MessageSquare },
    ],
    coordinator: [
      { id: 'dashboard', icon: ClipboardCheck },
    ],
    panelist: [
      { id: 'dashboard', icon: Home },
      { id: 'assigned-defenses', icon: ClipboardCheck },
      { id: 'panel-papers', icon: FileText },
      { id: 'panel-scores', icon: Award },
    ],
    admin: [
      { id: 'dashboard', icon: Home },
      { id: 'user-management', icon: UserCog },
    ],
  };

  return [
    { heading: 'My Work', items: work[role] },
    {
      heading: 'Explore',
      items: [
        { id: 'repository', icon: BookOpen },
        { id: 'calendar', icon: CalendarDays },
      ],
    },
  ];
}

export default function Sidebar({
  user, activeTab, setActiveTab, onLogout, isSidebarOpen, onCloseSidebar, onSwitchRole,
}: SidebarProps) {
  const groups = getNavGroups(user.role);
  const myRoles = user.roles?.length ? user.roles : [user.role];

  // Esc closes the phone menu.
  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseSidebar();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isSidebarOpen, onCloseSidebar]);

  return (
    <>
      {isSidebarOpen && (
        <div onClick={onCloseSidebar} aria-hidden="true" className="lg:hidden fixed inset-0 bg-slate-900/60 z-40" />
      )}

      <aside
        aria-label="Main menu"
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-navy-900 text-white shadow-xl transition-transform duration-200',
          'lg:static lg:h-screen lg:w-64 lg:max-w-none lg:translate-x-0 lg:shadow-none shrink-0',
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Brand: the seal and name, centered */}
        <div className="relative flex flex-col items-center gap-2 border-b border-white/10 px-5 py-5 text-center">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-white p-1">
            <BrandLogo className="h-full" />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-lg font-bold leading-none">NORMI</p>
            <p className="mt-1 text-xs leading-tight text-blue-100">Research Management System</p>
          </div>
          <button
            type="button"
            onClick={onCloseSidebar}
            aria-label="Close menu"
            className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-blue-100 hover:bg-white/10 cursor-pointer lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Role switcher: only for people who hold more than one role (requirement 1) */}
        {myRoles.length > 1 && onSwitchRole && (
          <div className="border-b border-white/10 px-4 py-4">
            <label htmlFor="acting-as" className="mb-1.5 flex items-center gap-2 text-xs font-bold text-blue-200">
              <Repeat className="h-4 w-4" aria-hidden="true" />
              Acting as
            </label>
            <select
              id="acting-as"
              value={user.role}
              onChange={e => { onSwitchRole(e.target.value as UserRole); onCloseSidebar(); }}
              className="min-h-11 w-full cursor-pointer rounded-lg border border-white/20 bg-white px-3 py-2 text-sm font-semibold text-navy-900"
            >
              {myRoles.map(r => <option key={r} value={r}>{roleLabels[r]}</option>)}
            </select>
            <p className="mt-1.5 text-xs leading-snug text-blue-100">The menu and what you can do follow the role you choose.</p>
          </div>
        )}

        {/* Menu */}
        <nav aria-label="Pages" className="relative flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groups.map(group => (
            <div key={group.heading}>
              <p className="px-3 mb-1.5 text-xs font-bold text-blue-200">{group.heading}</p>
              <ul className="space-y-1">
                {group.items.map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => { setActiveTab(item.id); onCloseSidebar(); }}
                        className={cx(
                          'flex w-full min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors cursor-pointer',
                          isActive
                            ? 'bg-white text-navy-900'
                            : 'text-blue-50 hover:bg-white/10',
                        )}
                      >
                        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                        <span>{getPageTitle(item.id, user.role)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom: sign out */}
        <div className="border-t border-white/10 px-3 py-4 space-y-3">
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-blue-50 hover:bg-white/10 cursor-pointer"
          >
            <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </aside>
    </>
  );
}
