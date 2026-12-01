'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, AlertCircle, Search, Plus, X, Edit2, Trash2, Loader2, Users } from 'lucide-react';
import { Header } from '../../../components/header';
import { Pagination } from '../../../components/pagination';
import { api } from '../../../lib/api';
import { Site, UserProfile, UserRole } from '../../../lib/types';
import { StaffQrCard } from '@/components/staff-qr-card';
import { staffQrRequest, type StaffQrLink } from '@/lib/staff-qr';

export default function UsersPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [resetUser, setResetUser] = useState<UserProfile | null>(null);
  const [resetLink, setResetLink] = useState<StaffQrLink | null>(null);
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  async function generateResetQr() {
    if (!resetUser) return;
    setResetBusy(true);
    setResetError('');
    try {
      setResetLink(await staffQrRequest<StaffQrLink>(`users/${encodeURIComponent(resetUser.id)}/reset-qr`, 'POST', {}));
    } catch (err) { setResetError(err instanceof Error ? err.message : 'Could not create reset QR.'); }
    finally { setResetBusy(false); }
  }
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const activeSites = useMemo(() => sites.filter((site) => site.isActive !== false), [sites]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // Guard against Technician accessing users page
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const userStr = localStorage.getItem('booran_user') || localStorage.getItem('booran_user_profile');
      if (userStr) {
        try {
          const parsed = JSON.parse(userStr);
          if (parsed.role !== 'ADMIN') {
            router.replace(parsed.role === 'CLERK' ? '/dashboard' : '/cases');
            return;
          }
        } catch {}
      }
      setAuthorized(true);
    }
  }, [router]);

  // Add User Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [dealershipSearch, setDealershipSearch] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [formData, setFormData] = useState<{
    name: string;
    email: string;
    password: string;
    role: UserRole;
    siteId: string;
    authorizedSiteIds: string[];
    workshopFacility?: string;
  }>({
    name: '',
    email: '',
    password: 'Booran2026!',
    role: 'ADMIN' as UserRole,
    siteId: 'site_cranbourne_byd',
    authorizedSiteIds: ['site_cranbourne_byd'] as string[],
    workshopFacility: 'all',
  });
  const allowsMultipleSites = formData.role === 'CLERK' || formData.role === 'TECHNICIAN';

  // Delete User Modal State
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notificationMsg, setNotificationMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = async () => {
    try {
      const [usersData, sitesData] = await Promise.all([
        api.getUsers(),
        api.getSites().catch(() => []),
      ]);
      setUsers(usersData);
      if (sitesData && sitesData.length > 0) {
        setSites(sitesData);
        setFormData((prev) => ({
          ...prev,
          siteId: prev.siteId || sitesData[0].id,
        }));
      }
    } catch (err) {
      if (!(err instanceof Error && err.message === 'SESSION_EXPIRED')) {
        console.error('Failed to load user directory data:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authorized) {
      loadData();
    }
  }, [authorized]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase().trim();
      const matchName = u.name?.toLowerCase().includes(q);
      const matchEmail = (u.username || u.email)?.toLowerCase().includes(q);
      const matchRole = u.role?.toLowerCase().replace(/_/g, ' ').includes(q);
      const matchSite = u.defaultSiteId?.toLowerCase().includes(q);

      return matchName || matchEmail || matchRole || matchSite;
    });
  }, [users, searchQuery, roleFilter]);

  // Reset to page 1 on filter or search change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, roleFilter]);

  const paginatedUsers = useMemo(() => {
    const start = (page - 1) * limit;
    return filteredUsers.slice(start, start + limit);
  }, [filteredUsers, page, limit]);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: users.length };
    users.forEach((u) => {
      counts[u.role] = (counts[u.role] || 0) + 1;
    });
    return counts;
  }, [users]);

  const openCreateModal = () => {
    setDealershipSearch('');
    const firstSiteId = activeSites[0]?.id || '';
    setEditingUser(null);
    setFormData({
      name: '',
      email: '',
      password: 'Booran2026!',
      role: 'ADMIN',
      siteId: firstSiteId,
      authorizedSiteIds: [firstSiteId].filter(Boolean),
    });
    setFormError(null);
    setFormSuccess(null);
    setShowAddModal(true);
  };

  const openEditModal = (user: UserProfile) => {
    setDealershipSearch('');
    setEditingUser(user);
    const assigned = user.authorizedSiteIds?.length ? user.authorizedSiteIds : [user.defaultSiteId];
    const activeAssigned = assigned.filter((id) => activeSites.some((site) => site.id === id));
    setFormData({
      name: user.name,
      email: user.email,
      password: '',
      role: user.role,
      siteId: activeAssigned.includes(user.defaultSiteId) ? user.defaultSiteId : activeAssigned[0] || (user.role === 'ADMIN' ? user.defaultSiteId : ''),
      authorizedSiteIds: activeAssigned,
    });
    setFormError(null);
    setFormSuccess(null);
    setShowAddModal(true);
  };

  const toggleAssignedSite = (siteId: string) => {
    setFormData((current) => {
      const selected = current.authorizedSiteIds.includes(siteId)
        ? current.authorizedSiteIds.filter((id) => id !== siteId)
        : [...current.authorizedSiteIds, siteId];
      return {
        ...current,
        authorizedSiteIds: selected,
        siteId: selected.includes(current.siteId) ? current.siteId : (selected[0] || ''),
      };
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!formData.name.trim()) {
      setFormError('Please enter full name.');
      return;
    }
    if (!formData.email.trim() || !formData.email.includes('@')) {
      setFormError('Please enter a valid work email address.');
      return;
    }
    if (!editingUser && (!formData.password || formData.password.length < 6)) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (editingUser && formData.password && formData.password.length < 6) {
      setFormError('A replacement password must be at least 6 characters.');
      return;
    }
    if (!editingUser && allowsMultipleSites && formData.authorizedSiteIds.length === 0) {
      setFormError('Select at least one dealership site for this user.');
      return;
    }

    setFormSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password.trim() || undefined,
        role: formData.role,
        siteId: formData.siteId,
        authorizedSiteIds: allowsMultipleSites ? formData.authorizedSiteIds : [formData.siteId],
      };
      const savedUser = editingUser
        ? await api.updateUser(editingUser.id, payload)
        : await api.createUser(payload);

      setUsers((prev) => editingUser
        ? prev.map((user) => user.id === savedUser.id ? savedUser : user)
        : [savedUser, ...prev]);

      if (editingUser && allowsMultipleSites) {
        const missingSites = payload.authorizedSiteIds.filter((id) => !savedUser.authorizedSiteIds?.includes(id));
        const unexpectedSites = (savedUser.authorizedSiteIds || []).filter(id => !payload.authorizedSiteIds.includes(id));
        if (unexpectedSites.length > 0) {
          setFormError('The server did not remove the selected site permissions. Deploy the updated backend and retry.');
          return;
        }
        if (missingSites.length > 0) {
          const names = missingSites.map((id) => sites.find((site) => site.id === id)?.name || id);
          setFormError(`The server did not save these dealership assignments: ${names.join(', ')}.`);
          return;
        }
      }

      setFormSuccess(`User account for ${savedUser.name} ${editingUser ? 'updated' : 'created'} successfully!`);

      // Reset form
      setFormData({
        name: '',
        email: '',
        password: 'Booran2026!',
        role: 'ADMIN',
        siteId: sites.length > 0 ? sites[0].id : 'site_cranbourne_byd',
        authorizedSiteIds: [sites.length > 0 ? sites[0].id : 'site_cranbourne_byd'],
      });

      setTimeout(() => {
        setShowAddModal(false);
        setEditingUser(null);
        setFormSuccess(null);
      }, 900);
    } catch (err: any) {
      setFormError(err.message || `Failed to ${editingUser ? 'update' : 'create'} user account. Please try again.`);
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      await api.deleteUser(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setNotificationMsg({
        type: 'success',
        text: `User account for ${deleteTarget.name} was successfully deleted.`,
      });
      setDeleteTarget(null);

      setTimeout(() => {
        setNotificationMsg(null);
      }, 3500);
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete user. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col pb-12">
      <Header
        title="User Access & Role Management"
        subtitle="Group Admin, Warranty Clerks, Service Managers, and Workshop Technicians"
      />

      <div className="p-8 max-w-7xl mx-auto w-full space-y-6">
        {/* Top Notification Toast */}
        {notificationMsg && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2 duration-200 ${
              notificationMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {notificationMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{notificationMsg.text}</span>
            </div>
            <button
              onClick={() => setNotificationMsg(null)}
              className="text-slate-400 hover:text-slate-600 text-sm px-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search, Filter & Action Bar */}
        <div className="bg-white p-4 border border-slate-200 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="relative flex-1 min-w-0 sm:min-w-[280px]">
            <input
              type="text"
              placeholder="Search by name, email, role, or site ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 pr-8 text-xs w-full"
            />
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400 pointer-events-none" />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 text-sm"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Role Filter Pills & Add User Button */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'ALL', label: 'All Roles' },
                { id: 'ADMIN', label: 'Warranty Admins' },
                { id: 'CLERK', label: 'Warranty Clerks' },
                { id: 'TECHNICIAN', label: 'Workshop Techs' },
              ].map((rf) => {
                const count = roleCounts[rf.id] || 0;
                const isSelected = roleFilter === rf.id;
                return (
                  <button
                    key={rf.id}
                    onClick={() => setRoleFilter(rf.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#E11F26] text-white shadow-xs font-bold'
                        : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-300'
                    }`}
                  >
                    <span>{rf.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                        isSelected ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Add User Button */}
            <button
              onClick={openCreateModal}
              className="px-4 py-2 bg-[#E11F26] hover:bg-[#c9181e] text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add User</span>
            </button>
          </div>
        </div>

        {/* Results Info Bar */}
        <div className="flex items-center justify-between text-xs text-slate-500 px-1">
          <span>
            Showing <strong className="text-slate-900 font-bold">{Math.min(page * limit, filteredUsers.length)}</strong> of{' '}
            <strong className="text-slate-900 font-bold">{filteredUsers.length}</strong> users
          </span>
          {(searchQuery || roleFilter !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setRoleFilter('ALL');
              }}
              className="text-[#E11F26] hover:underline font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>

        {/* Table Container */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[650px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider font-semibold">
              <tr>
                <th className="py-3.5 px-4">User</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Assigned Sites</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    Loading user access directory...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="max-w-xs mx-auto space-y-2">
                      <div className="w-10 h-10 rounded-full bg-red-50 text-[#E11F26] border border-red-200 flex items-center justify-center mx-auto">
                        <Search className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-900">No users matched your search</p>
                      <p className="text-xs text-slate-500">
                        Try adjusting your keywords or clearing the role filter.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                            u.role === 'ADMIN'
                              ? 'bg-red-50 text-[#E11F26] border border-red-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {u.name?.charAt(0)?.toUpperCase() || 'U'}
                        </div>
                        <span className="font-bold text-slate-900">{u.name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-mono">{u.username || u.email}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-semibold text-[11px] inline-flex items-center gap-1.5 ${
                          u.role === 'ADMIN'
                            ? 'bg-red-50 text-[#E11F26] border-red-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            u.role === 'ADMIN' ? 'bg-[#E11F26]' : 'bg-slate-400'
                          }`}
                        />
                        {u.role === 'ADMIN' ? 'Warranty Admin' : u.role === 'CLERK' ? 'Warranty Clerk' : 'Workshop Tech'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 font-mono">
                      {u.role === 'ADMIN'
                        ? 'All Sites'
                        : (u.authorizedSiteIds || [u.defaultSiteId])
                            .map((siteId) => sites.find((s) => s.id === siteId)?.name || siteId)
                            .join(', ')}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                        Active
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {u.id === 'usr_admin_1' || u.email === 'admin@booran.com.au' ? (
                        <span className="text-[10px] text-slate-400 font-semibold px-2 py-0.5 bg-slate-100 border border-slate-200 rounded">
                          Root Admin
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {(u.role === 'TECHNICIAN' || u.role === 'CLERK') && <button type="button"
                            onClick={() => { setResetUser(u); setResetLink(null); setResetError(''); }}
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">Reset QR</button>}
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="px-2.5 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(u);
                              setDeleteError(null);
                            }}
                            className="px-2.5 py-1 text-slate-500 hover:text-[#E11F26] hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                            title={`Delete account for ${u.name}`}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>

          {!loading && filteredUsers.length > 0 && (
            <Pagination
              currentPage={page}
              totalPages={Math.ceil(filteredUsers.length / limit) || 1}
              totalItems={filteredUsers.length}
              itemsPerPage={limit}
              isLoading={loading}
              onPageChange={setPage}
              onItemsPerPageChange={(newLimit) => {
                setLimit(newLimit);
                setPage(1);
              }}
            />
          )}
        </div>
      </div>

      {resetUser && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="reset-qr-title" className="max-h-[90vh] w-full max-w-md space-y-4 overflow-auto rounded-2xl bg-white p-6">
          <h2 id="reset-qr-title" className="text-lg font-bold">Password reset for {resetUser.name}</h2>
          <p className="text-sm text-slate-600">Verify the employee’s identity before sharing the QR. Each new link replaces the previous link and expires after 15 minutes.</p>
          {resetError && <p role="alert" className="text-sm text-red-700">{resetError}</p>}
          {resetLink && <StaffQrCard key={resetLink.token} link={resetLink} kind="reset" />}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" disabled={resetBusy} onClick={() => { setResetUser(null); setResetLink(null); }} className="cursor-pointer rounded-xl border px-4 py-2 text-sm">Close</button>
            <button type="button" disabled={resetBusy} onClick={() => void generateResetQr()} className="cursor-pointer rounded-xl bg-[#E11F26] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{resetBusy ? 'Generating…' : resetLink ? 'Replace Reset QR' : 'Generate Reset QR'}</button>
          </div>
        </section>
      </div>}
      {/* Add / Edit User Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="user-access-title" className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 max-w-2xl w-full max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden shadow-2xl relative transition-none">
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 pb-4 border-b border-slate-100 mb-5">
              <div>
                <h2 id="user-access-title" className="text-lg font-black text-slate-900">
                  {editingUser ? 'Edit User Access' : 'Provision New User Account'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingUser
                    ? 'Update the user’s role and dealership assignments.'
                    : 'Create an Admin, Warranty Clerk, or Workshop Technician account.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close user access dialog"
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-all cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="flex flex-col min-h-0 flex-1">
              <div className="min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-2 pb-4">
            {/* Error / Success Feedback */}
            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#E11F26]" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{formSuccess}</span>
              </div>
            )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name <span className="text-[#E11F26]">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sarah Jenkins"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="input-field text-xs w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editingUser?.username ? 'Username' : <>Work Email Address <span className="text-[#E11F26]">*</span></>}
                </label>
                <input
                  type={editingUser?.username ? 'text' : 'email'}
                  readOnly={!!editingUser?.username}
                  required
                  placeholder="e.g. sarah.j@booran.com.au"
                  value={editingUser?.username || formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="input-field text-xs w-full font-mono"
                />
              </div>

              {/* Role Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assigned Workspace Role <span className="text-[#E11F26]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, role: 'ADMIN' })}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      formData.role === 'ADMIN'
                        ? 'border-[#E11F26] bg-red-50/50 ring-1 ring-[#E11F26]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          formData.role === 'ADMIN' ? 'bg-[#E11F26]' : 'bg-slate-300'
                        }`}
                      />
                      <span className="font-bold text-xs text-slate-900">Warranty Admin</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Full audit, packs, sites & user access</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({
                      ...formData,
                      role: 'CLERK',
                      authorizedSiteIds: formData.authorizedSiteIds.length
                        ? formData.authorizedSiteIds
                        : [formData.siteId].filter(Boolean),
                    })}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      formData.role === 'CLERK'
                        ? 'border-[#E11F26] bg-red-50/50 ring-1 ring-[#E11F26]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`w-2 h-2 rounded-full ${
                        formData.role === 'CLERK' ? 'bg-[#E11F26]' : 'bg-slate-300'
                      }`} />
                      <span className="font-bold text-xs text-slate-900">Warranty Clerk</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Assigned-site claim review</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, role: 'TECHNICIAN' })}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      formData.role === 'TECHNICIAN'
                        ? 'border-[#E11F26] bg-red-50/50 ring-1 ring-[#E11F26]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          formData.role === 'TECHNICIAN' ? 'bg-[#E11F26]' : 'bg-slate-300'
                        }`}
                      />
                      <span className="font-bold text-xs text-slate-900">Workshop Tech</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Evidence camera & repair capture</p>
                  </button>
                </div>
              </div>

              {/* Dealership Site Access */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {allowsMultipleSites ? 'Assigned Dealership Sites' : 'Primary Dealership Rooftop'}
                </label>
                {allowsMultipleSites ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-500">{formData.authorizedSiteIds.length} selected{editingUser && formData.authorizedSiteIds.length === 0 ? ' ? no site access' : ''}</p>
                      <label className="sr-only" htmlFor="dealership-search">Search dealership sites</label>
                    </div>
                    <input id="dealership-search" type="search" value={dealershipSearch} onChange={(e) => setDealershipSearch(e.target.value)} placeholder="Search dealership sites…" className="input-field text-xs w-full" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeSites.filter((site) => site.name.toLowerCase().includes(dealershipSearch.trim().toLowerCase())).map((site) => {
                      const selected = formData.authorizedSiteIds.includes(site.id);
                      return (
                        <label
                          key={site.id}
                          className={`flex items-center gap-2 rounded-xl border p-3 cursor-pointer ${
                            selected ? 'border-[#E11F26] bg-red-50' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleAssignedSite(site.id)}
                            className="accent-[#E11F26]"
                          />
                          <span className="text-xs font-semibold text-slate-800 break-words min-w-0">{site.name}</span>
                        </label>
                      );
                    })}
                    </div>
                    {!activeSites.some((site) => site.name.toLowerCase().includes(dealershipSearch.trim().toLowerCase())) && <p className="text-xs text-slate-500 py-2">No dealership sites found.</p>}
                  </div>
                ) : (
                  <select
                    value={formData.siteId}
                    onChange={(e) => setFormData({
                      ...formData,
                      siteId: e.target.value,
                      authorizedSiteIds: [e.target.value],
                    })}
                    className="input-field text-xs w-full bg-white"
                  >
                    {sites.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name} ({site.location || site.id})
                      </option>
                    ))}
                  </select>
                )}
                {allowsMultipleSites && formData.authorizedSiteIds.length > 0 && (
                  <div className="mt-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Default Site</label>
                    <select
                      value={formData.siteId}
                      onChange={(e) => setFormData({ ...formData, siteId: e.target.value })}
                      className="input-field text-xs w-full bg-white"
                    >
                      {formData.authorizedSiteIds.map((siteId) => (
                        <option key={siteId} value={siteId}>
                          {sites.find((site) => site.id === siteId)?.name || siteId}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>


              {/* Workshop Facility Assignment */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Workshop Facility Access (Daily Hoists & Brand Mix)
                </label>
                <select
                  value={formData.workshopFacility}
                  onChange={(e) => setFormData({ ...formData, workshopFacility: e.target.value })}
                  className="input-field text-xs w-full bg-white"
                >
                  <option value="all">All Workshop Facilities (Unrestricted)</option>
                  <option value="hyundai_chery">Hyundai & Chery Workshop (11 Hoists)</option>
                  <option value="byd_kia">BYD & Kia Workshop (12 Hoists)</option>
                </select>
                <p className="text-[10px] text-slate-400 mt-1">Controls hoist checklist visibility in the technician mobile app</p>
              </div>

              {/* Initial Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    {editingUser ? 'New Password (optional)' : 'Initial Password'} {!editingUser && <span className="text-[#E11F26]">*</span>}
                  </label>
                  <span className="text-[10px] text-slate-400">User can reset later via OTP</span>
                </div>
                <input
                  type="text"
                  required={!editingUser}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="input-field text-xs w-full font-mono"
                />
              </div>

              {/* Action Buttons */}
              </div>
              <div className="flex shrink-0 items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2.5 bg-[#E11F26] hover:bg-[#c9181e] disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer"
                >
                  {formSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{editingUser ? 'Saving Changes...' : 'Creating Account...'}</span>
                    </>
                  ) : (
                    <span>{editingUser ? 'Save Changes' : 'Create User Account'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Icon & Header */}
            <div className="flex items-center gap-3.5 mb-4">
              <div className="w-11 h-11 rounded-2xl bg-red-50 text-[#E11F26] border border-red-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete User Account</h3>
                <p className="text-xs text-slate-500">Revoke portal access & permanently delete</p>
              </div>
            </div>

            {/* Warning Details */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 mb-5 space-y-2">
              <p className="text-xs text-slate-700 leading-relaxed">
                Are you sure you want to delete the user account for{' '}
                <strong className="text-slate-900 font-bold">{deleteTarget.name}</strong>?
              </p>
              <div className="text-[11px] font-mono text-slate-500 bg-white p-2 rounded-lg border border-slate-200">
                Email: {deleteTarget.email}
                <br />
                Role: {deleteTarget.role}
              </div>
              <p className="text-[11px] text-red-600 font-medium pt-1">
                ⚠️ This will immediately revoke their ability to sign in to the portal and mobile app.
              </p>
            </div>

            {deleteError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {deleteError}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-5 py-2.5 bg-[#E11F26] hover:bg-[#c9181e] disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Yes, Delete User</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
