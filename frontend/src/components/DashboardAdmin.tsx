import React, { useState, useMemo, useEffect } from 'react';
import {
  Users, UserCheck, Shield, Calendar, Clock, MapPin, Search,
  Eye, Pencil, Trash2, CheckCircle2, XCircle, RefreshCw,
} from 'lucide-react';
import { Schedule, Research, User, UserRole, Room } from '../types';
import {
  Alert, Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, PageHeader, Select, StatusBadge, Table,
  cx, defenseTypeLabels, formatDate, formatDateLong, formatTime, roleLabels, scheduleStatus, userStatus, type Column, hasRole,
} from '../ui';

interface DashboardAdminProps {
  user: User;
  users: User[];
  schedules: Schedule[];
  researchList: Research[];
  departments: { id: string; name: string; code: string }[];
  courses: { id: string; name: string; code: string; departmentId: string }[];
  rooms: Room[];
  activeSection?: 'dashboard' | 'user-management';
  onToggleUserStatus: (id: string) => void;
  onUpdateUserRole: (id: string, role: UserRole) => void;
  onUpdateUser: (updatedUser: User) => void;
  onDeleteUserAccount: (id: string) => void;
  /** Pulls a fresh account list from the server (new registrations sent in by others don't show up on their own). */
  onRefreshUsers: () => void;
}

type Section = 'dashboard' | 'user-management' | 'pending-accounts' | 'schedules';

const sectionInfo: Record<Section, { label: string; title: string; subtitle: string }> = {
  dashboard: {
    label: 'Overview',
    title: 'Admin Home',
    subtitle: 'See how many accounts and defenses there are.',
  },
  'user-management': {
    label: 'Active Accounts',
    title: 'Active Accounts',
    subtitle: 'Choose a role to see, edit or delete an account.',
  },
  'pending-accounts': {
    label: 'Pending Accounts',
    title: 'Pending Accounts',
    subtitle: 'New registrations. Approve someone you know, or reject the request.',
  },
  schedules: {
    label: 'All Defenses',
    title: 'All Defenses',
    subtitle: 'Look at every defense in every department. You can only view them here. The coordinator makes changes.',
  },
};

const roleOptions: UserRole[] = ['student', 'adviser', 'panelist', 'coordinator', 'admin'];
// Admin accounts aren't shown as their own tab on Active Accounts — there is usually only the
// one signed-in Admin, so it added nothing to see it listed as a group.
const accountRoleTabs: UserRole[] = ['student', 'adviser', 'panelist', 'coordinator'];
const rolePluralLabels: Record<UserRole, string> = {
  student: 'Students', adviser: 'Advisers', panelist: 'Panels', coordinator: 'Coordinators', admin: 'Admins',
};

export default function DashboardAdmin({
  user, users, schedules, researchList, departments, courses, rooms, activeSection = 'dashboard',
  onToggleUserStatus, onUpdateUserRole, onUpdateUser, onDeleteUserAccount,
  onRefreshUsers
}: DashboardAdminProps) {

  // New registrations someone else sends in don't appear until we ask again — do that
  // every so often while this page is open, so they show up without a browser reload.
  useEffect(() => {
    const t = setInterval(onRefreshUsers, 20_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [currentSection, setCurrentSection] = useState<Section>(
    activeSection === 'user-management' ? 'user-management' : 'dashboard'
  );

  // The menu can change the section while this page is already open
  useEffect(() => {
    setCurrentSection(activeSection === 'user-management' ? 'user-management' : 'dashboard');
  }, [activeSection]);

  // Accounts
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [pendingSearchQuery, setPendingSearchQuery] = useState('');
  const [accountsRoleTab, setAccountsRoleTab] = useState<UserRole>('student');
  const [selectedUserDetails, setSelectedUserDetails] = useState<User | null>(null);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  // "Are you sure?" for risky actions
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [userToReject, setUserToReject] = useState<User | null>(null);

  const [newUserForm, setNewUserForm] = useState({
    name: '',
    email: '',
    roles: ['student'] as UserRole[],
    departmentId: departments[0]?.id || '',
    courseId: '',
    status: 'active' as User['status'],
  });
  // Requirement 1: Adviser, Panel Member and Coordinator can be combined; Student and Admin stand alone.
  const combinable: UserRole[] = ['adviser', 'panelist', 'coordinator'];
  const toggleFormRole = (r: UserRole) => setNewUserForm(form => {
    if (!combinable.includes(r)) return { ...form, roles: [r] };
    const staff = form.roles.filter(x => combinable.includes(x));
    const next = staff.includes(r) ? staff.filter(x => x !== r) : [...staff, r];
    return { ...form, roles: next.length ? next : [r] };
  });
  const rolesOf = (u: User) => (u.roles?.length ? u.roles : [u.role]);

  // Defense filters
  const [schedDeptFilter, setSchedDeptFilter] = useState<string>('all');
  const [schedDateFilter, setSchedDateFilter] = useState<string>('');
  const [schedAdviserFilter, setSchedAdviserFilter] = useState<string>('all');
  const [schedPanelFilter, setSchedPanelFilter] = useState<string>('all');
  const [schedRoomFilter, setSchedRoomFilter] = useState<string>('all');
  const [schedStatusFilter, setSchedStatusFilter] = useState<string>('all');

  const userStats = useMemo(() => {
    return {
      total: users.length,
      students: users.filter(u => hasRole(u, 'student')).length,
      faculty: users.filter(u => hasRole(u, 'adviser') || hasRole(u, 'panelist')).length,
      coordinators: users.filter(u => hasRole(u, 'coordinator')).length,
      admins: users.filter(u => hasRole(u, 'admin')).length,
      active: users.filter(u => u.status === 'active').length,
      pending: users.filter(u => u.status === 'pending').length,
    };
  }, [users]);

  // Pending accounts (waiting for approval) are their own page, apart from everyone else, and
  // everyone else is grouped by role — each page has its own search box.
  const search = (q: string) => (u: User) => {
    const needle = q.toLowerCase();
    return u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle) || u.id.toLowerCase().includes(needle);
  };

  const pendingUsers = useMemo(
    () => users.filter(u => u.status === 'pending').filter(search(pendingSearchQuery)),
    [users, pendingSearchQuery],
  );
  const otherUsersByRole = useMemo(() => {
    const groups = { student: [], adviser: [], panelist: [], coordinator: [], admin: [] } as Record<UserRole, User[]>;
    // Someone with several roles is listed under each of them.
    users.filter(u => u.status !== 'pending').filter(search(userSearchQuery))
      .forEach(u => rolesOf(u).forEach(r => groups[r]?.push(u)));
    return groups;
  }, [users, userSearchQuery]);

  const advisersList = useMemo(() => users.filter(u => hasRole(u, 'adviser')), [users]);
  const panelistsList = useMemo(() => users.filter(u => hasRole(u, 'panelist')), [users]);

  const filteredSchedules = useMemo(() => {
    return schedules.filter(sched => {
      const res = researchList.find(r => r.id === sched.researchId);
      // A student with no research yet counts under their own department
      const deptId = res?.departmentId ?? users.find(u => u.id === sched.studentId)?.departmentId;

      const matchesDept = schedDeptFilter === 'all' || deptId === schedDeptFilter;
      const matchesDate = !schedDateFilter || sched.date === schedDateFilter;
      const matchesAdviser = schedAdviserFilter === 'all' || (res && res.adviserId === schedAdviserFilter);
      const matchesPanel = schedPanelFilter === 'all' || sched.panelistIds.includes(schedPanelFilter);
      const matchesRoom = schedRoomFilter === 'all' || sched.roomId === schedRoomFilter;
      const matchesStatus = schedStatusFilter === 'all' || sched.status === schedStatusFilter;

      return matchesDept && matchesDate && matchesAdviser && matchesPanel && matchesRoom && matchesStatus;
    });
  }, [schedules, researchList, users, schedDeptFilter, schedDateFilter, schedAdviserFilter, schedPanelFilter, schedRoomFilter, schedStatusFilter]);

  const handleEditUserClick = (u: User) => {
    setEditingUser(u);
    setNewUserForm({
      name: u.name,
      email: u.email,
      roles: rolesOf(u),
      departmentId: u.departmentId || departments[0]?.id || '',
      courseId: u.courseId || '',
      status: u.status,
    });
    setShowEditUserModal(true);
  };

  const handleEditUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    const updated: User = {
      ...editingUser,
      name: newUserForm.name,
      email: newUserForm.email,
      role: newUserForm.roles[0],
      roles: newUserForm.roles,
      departmentId: newUserForm.departmentId,
      // Only students and advisers have a program; the department of everyone else stands alone.
      courseId: newUserForm.roles.some(r => r === 'student' || r === 'adviser') ? newUserForm.courseId : '',
      status: newUserForm.status
    };

    onUpdateUser(updated);
    setShowEditUserModal(false);
    setEditingUser(null);
  };

  const closeEdit = () => { setShowEditUserModal(false); setEditingUser(null); };

  const getRoomName = (roomId: string) => rooms.find(r => r.id === roomId)?.name ?? (roomId === 'online' || !roomId ? 'Online meeting' : 'Room not found');

  const personColumn: Column<User> = {
    key: 'person', header: 'Person', primary: true,
    render: u => (
      <span className="flex items-center gap-3">
        <Avatar name={u.name} src={u.avatar} size="sm" />
        <span className="font-semibold text-slate-900">{u.name}</span>
      </span>
    ),
  };
  const roleColumn: Column<User> = {
    key: 'role', header: 'Role',
    render: u => (
      <span className="flex flex-wrap gap-1">
        {rolesOf(u).map(r => <Badge key={r} tone="info">{roleLabels[r]}</Badge>)}
      </span>
    ),
  };
  const emailColumn: Column<User> = { key: 'email', header: 'Email', render: u => <span className="break-all">{u.email}</span> };
  const departmentColumn: Column<User> = {
    key: 'department', header: 'Department',
    render: u => {
      const name = departments.find(d => d.id === u.departmentId)?.name;
      return name ? <span>{name}</span> : <span className="text-slate-500">—</span>;
    },
  };

  const pendingColumns: Column<User>[] = [
    personColumn, roleColumn, emailColumn,
    {
      key: 'actions', header: 'What you can do',
      render: u => (
        <span className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={Eye} onClick={() => setSelectedUserDetails(u)}>Details</Button>
          <Button variant="secondary" size="sm" icon={Pencil} onClick={() => handleEditUserClick(u)}>Edit</Button>
          <Button variant="secondary" size="sm" icon={CheckCircle2} onClick={() => onToggleUserStatus(u.id)}>Approve</Button>
          <Button variant="danger" size="sm" icon={XCircle} onClick={() => setUserToReject(u)}>Reject</Button>
        </span>
      ),
    },
  ];

  const approvedColumns: Column<User>[] = [
    personColumn, departmentColumn, emailColumn,
    {
      key: 'actions', header: 'What you can do',
      render: u => {
        const isMe = u.id === user.id;
        return (
          <span className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={Eye} onClick={() => setSelectedUserDetails(u)}>Details</Button>
            <Button variant="secondary" size="sm" icon={Pencil} onClick={() => handleEditUserClick(u)}>Edit</Button>
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              disabled={isMe}
              title={isMe ? 'You cannot delete your own account.' : undefined}
              onClick={() => setUserToDelete(u)}
            >
              Delete
            </Button>
          </span>
        );
      },
    },
  ];

  const info = sectionInfo[currentSection];

  return (
    <div className="space-y-6">
      <PageHeader title={info.title} subtitle={info.subtitle} />

      {/* Switch between the three views */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Choose what to look at">
        {(Object.keys(sectionInfo) as Section[]).map(s => (
          <Button
            key={s}
            variant={currentSection === s ? 'primary' : 'secondary'}
            aria-pressed={currentSection === s}
            onClick={() => setCurrentSection(s)}
          >
            {sectionInfo[s].label}
          </Button>
        ))}
      </div>

      {/* OVERVIEW */}
      {currentSection === 'dashboard' && (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { icon: Users, tone: 'text-blue-800', label: 'Accounts', value: userStats.total },
              { icon: Shield, tone: 'text-indigo-700', label: 'Coordinators', value: userStats.coordinators },
              { icon: Calendar, tone: 'text-emerald-700', label: 'Defenses', value: schedules.length },
              { icon: UserCheck, tone: 'text-emerald-700', label: 'Active accounts', value: userStats.active },
            ].map(({ icon: Icon, tone, label, value }) => (
              <Card key={label} className="flex items-start gap-3 !p-4">
                <Icon className={cx('mt-0.5 h-6 w-6 shrink-0', tone)} aria-hidden="true" />
                <div>
                  <dd className="text-2xl font-bold text-slate-900">{value}</dd>
                  <dt className="text-sm text-slate-600">{label}</dt>
                </div>
              </Card>
            ))}
          </dl>
        </div>
      )}

      {/* ACTIVE ACCOUNTS */}
      {currentSection === 'user-management' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor="active-account-search" className="sr-only">Search accounts</label>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                <input
                  id="active-account-search"
                  type="search"
                  placeholder="Search by name or email"
                  value={userSearchQuery}
                  onChange={e => setUserSearchQuery(e.target.value)}
                  className="min-h-12 w-full rounded-lg border border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/30"
                />
              </div>
              <Button variant="secondary" icon={RefreshCw} onClick={onRefreshUsers}>Refresh</Button>
            </div>
          </Card>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Choose which accounts to view">
            {accountRoleTabs.map(role => (
              <Button
                key={role}
                variant={accountsRoleTab === role ? 'primary' : 'secondary'}
                aria-pressed={accountsRoleTab === role}
                onClick={() => setAccountsRoleTab(role)}
              >
                {rolePluralLabels[role]}
              </Button>
            ))}
          </div>
          <Table
            caption={rolePluralLabels[accountsRoleTab]}
            columns={approvedColumns}
            rows={otherUsersByRole[accountsRoleTab]}
            rowKey={u => u.id}
            empty={
              <Card padded={false}>
                <EmptyState
                  icon={Users}
                  title={`No ${rolePluralLabels[accountsRoleTab].toLowerCase()} yet`}
                  description={userSearchQuery ? 'No one here matches your search.' : `No active ${rolePluralLabels[accountsRoleTab].toLowerCase()} yet.`}
                />
              </Card>
            }
          />
        </div>
      )}

      {/* PENDING ACCOUNTS */}
      {currentSection === 'pending-accounts' && (
        <div className="space-y-6">
          {userStats.pending > 0 && (
            <Alert tone="warning" title={`${userStats.pending} ${userStats.pending === 1 ? 'person is' : 'people are'} waiting for approval`}>
              They asked for an account and cannot sign in yet. Check that you know them, then press “Approve” next to their name.
            </Alert>
          )}

          <Card className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor="pending-account-search" className="sr-only">Search accounts waiting for approval</label>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                <input
                  id="pending-account-search"
                  type="search"
                  placeholder="Search by name or email"
                  value={pendingSearchQuery}
                  onChange={e => setPendingSearchQuery(e.target.value)}
                  className="min-h-12 w-full rounded-lg border border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/30"
                />
              </div>
              <Button variant="secondary" icon={RefreshCw} onClick={onRefreshUsers}>Refresh</Button>
            </div>
          </Card>

          <Table
            caption="Accounts waiting for approval"
            columns={pendingColumns}
            rows={pendingUsers}
            rowKey={u => u.id}
            empty={
              <Card padded={false}>
                <EmptyState
                  icon={Users}
                  title="Nobody is waiting"
                  description={userStats.pending === 0 ? 'No one is waiting for approval.' : 'No pending registration matches your search.'}
                />
              </Card>
            }
          />
        </div>
      )}

      {/* ALL DEFENSES */}
      {currentSection === 'schedules' && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Calendar className="h-5 w-5 text-blue-800" aria-hidden="true" />
              Filter the defenses
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Select label="Department" value={schedDeptFilter} onChange={e => setSchedDeptFilter(e.target.value)}>
                <option value="all">All departments</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
              </Select>
              <Input label="Date" type="date" value={schedDateFilter} onChange={e => setSchedDateFilter(e.target.value)} />
              <Select label="Adviser" value={schedAdviserFilter} onChange={e => setSchedAdviserFilter(e.target.value)}>
                <option value="all">All advisers</option>
                {advisersList.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
              <Select label="Panel member" value={schedPanelFilter} onChange={e => setSchedPanelFilter(e.target.value)}>
                <option value="all">All panel members</option>
                {panelistsList.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Select label="Room" value={schedRoomFilter} onChange={e => setSchedRoomFilter(e.target.value)}>
                <option value="all">All rooms</option>
                {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
              <Select label="Status" value={schedStatusFilter} onChange={e => setSchedStatusFilter(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>
          </Card>

          {filteredSchedules.length === 0 ? (
            <Card padded={false}>
              <EmptyState
                icon={Calendar}
                title="No defenses match your filters"
                description="Try clearing some of the filters above."
              />
            </Card>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredSchedules.map(sched => {
                const res = researchList.find(r => r.id === sched.researchId);
                const hearingStudent = sched.studentId ? users.find(u => u.id === sched.studentId) : undefined;
                const dpt = departments.find(d => d.id === (res?.departmentId ?? hearingStudent?.departmentId));
                return (
                  <li key={sched.id}>
                    <Card as="article" className="flex h-full flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="info">{dpt ? dpt.code : 'NORMI'}</Badge>
                        <StatusBadge info={scheduleStatus[sched.status]} />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-base font-bold leading-snug text-slate-900 line-clamp-3" title={res?.title}>
                          {res ? res.title : hearingStudent ? `No research yet: ${hearingStudent.name}` : 'Research paper'}
                        </h3>
                        <p className="text-sm text-slate-700">{defenseTypeLabels[sched.type] ?? sched.type}</p>
                        <p className="flex items-center gap-1.5 text-sm text-slate-800">
                          <Clock className="h-4 w-4 text-blue-800" aria-hidden="true" />
                          {formatDate(sched.date)}, {formatTime(sched.startTime)} to {formatTime(sched.endTime)}
                        </p>
                      </div>
                      <div className="mt-auto space-y-1 border-t border-slate-200 pt-3 text-sm text-slate-700">
                        <p className="flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />{getRoomName(sched.roomId)}</p>
                        <p className="flex items-center gap-1.5"><Users className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />{sched.panelistIds.length} panel members</p>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Account details */}
      <Modal
        open={!!selectedUserDetails}
        onClose={() => setSelectedUserDetails(null)}
        title="Account details"
        size="sm"
        footer={<Button variant="secondary" onClick={() => setSelectedUserDetails(null)}>Close</Button>}
      >
        {selectedUserDetails && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <Avatar name={selectedUserDetails.name} src={selectedUserDetails.avatar} size="lg" />
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900">{selectedUserDetails.name}</p>
                <p className="break-all text-sm text-slate-700">{selectedUserDetails.email}</p>
              </div>
            </div>
            <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {[
                ['Roles', rolesOf(selectedUserDetails).map(r => roleLabels[r]).join(', ')],
                ['Department', departments.find(d => d.id === selectedUserDetails.departmentId)?.name || '—'],
                ['Program', courses.find(c => c.id === selectedUserDetails.courseId)?.name || '—'],
                ['Account', (userStatus[selectedUserDetails.status] ?? userStatus.active).label],
                ['Account created', selectedUserDetails.registeredAt ? formatDateLong(selectedUserDetails.registeredAt) : '—'],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 p-3">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="text-right font-semibold text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Modal>

      {/* Edit an account */}
      <Modal
        open={showEditUserModal && !!editingUser}
        onClose={closeEdit}
        title="Change account details"
        description="Fields marked with * are required."
        footer={
          <>
            <Button variant="secondary" onClick={closeEdit}>Cancel</Button>
            <Button type="submit" form="edit-user-form">Save Changes</Button>
          </>
        }
      >
        <form id="edit-user-form" onSubmit={handleEditUserSubmit} className="space-y-5">
          <Input label="Full name" required value={newUserForm.name} onChange={e => setNewUserForm({ ...newUserForm, name: e.target.value })} />
          <Input label="Email" type="email" required value={newUserForm.email} onChange={e => setNewUserForm({ ...newUserForm, email: e.target.value })} />
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold text-slate-900">Roles</legend>
            <p className="text-sm text-slate-600">Adviser / Instructor, Panel Member and Coordinator can be combined. Student and Admin stand alone.</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {roleOptions.map(r => (
                <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50">
                  <input
                    type="checkbox"
                    checked={newUserForm.roles.includes(r)}
                    onChange={() => toggleFormRole(r)}
                    className="h-5 w-5 accent-blue-800"
                  />
                  {roleLabels[r]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Select
              label="Department"
              value={newUserForm.departmentId}
              onChange={e => {
                const departmentId = e.target.value;
                const keepCourse = courses.some(c => c.id === newUserForm.courseId && c.departmentId === departmentId);
                setNewUserForm({ ...newUserForm, departmentId, courseId: keepCourse ? newUserForm.courseId : '' });
              }}
            >
              {departments.map(d => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
            </Select>
            {newUserForm.roles.some(r => r === 'student' || r === 'adviser') && (
              <Select label="Program" value={newUserForm.courseId} onChange={e => setNewUserForm({ ...newUserForm, courseId: e.target.value })}>
                <option value="">No program</option>
                {courses.filter(c => c.departmentId === newUserForm.departmentId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
          </div>
        </form>
      </Modal>

      {/* Are you sure? */}
      <ConfirmDialog
        open={!!userToDelete}
        onCancel={() => setUserToDelete(null)}
        onConfirm={() => {
          if (userToDelete) onDeleteUserAccount(userToDelete.id);
          setUserToDelete(null);
        }}
        title={`Delete ${userToDelete?.name ?? 'this account'}?`}
        message="This person will no longer be able to sign in, and the account will be removed for good. This cannot be undone."
        confirmLabel="Yes, Delete Account"
        cancelLabel="No, Keep Account"
        destructive
      />
      <ConfirmDialog
        open={!!userToReject}
        onCancel={() => setUserToReject(null)}
        onConfirm={() => {
          if (userToReject) onDeleteUserAccount(userToReject.id);
          setUserToReject(null);
        }}
        title={`Reject ${userToReject?.name ?? "this person"}'s registration?`}
        message="Their request is removed for good. If they still want an account, they will need to register again."
        confirmLabel="Yes, Reject Registration"
        cancelLabel="No, Keep Waiting"
        destructive
      />
    </div>
  );
}
