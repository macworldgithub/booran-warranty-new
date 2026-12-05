'use client';

import { countPhotosNeedingReview } from '@/lib/photo-relevance';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  Search,
  X,
  RotateCw,
  AlertTriangle,
  Camera,
  ArrowRight,
  Filter,
} from 'lucide-react';
import { PortalVehicleLookup } from '../../../components/portal-vehicle-lookup';
import { Header } from '../../../components/header';
import { StatusBadge } from '../../../components/status-badge';
import { Pagination } from '../../../components/pagination';
import { api } from '../../../lib/api';
import { WarrantyCase, CaseStatus, PaginationMeta } from '../../../lib/types';
import { ALL_ASSIGNED_SITES, useClerkSite } from '../../../components/clerk-site-context';

export default function CasesPage() {
  const { activeSiteId, assignedSites, setActiveSiteId } = useClerkSite();
  const searchParams = useSearchParams();
  const [cases, setCases] = useState<WarrantyCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const latestRequest = useRef(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [meta, setMeta] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [photoReviewOnly, setPhotoReviewOnly] = useState(false);
  const [ruleFilter, setRuleFilter] = useState<string>('');
  const [userRole, setUserRole] = useState<string>('');
  const [userId, setUserId] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [initializedFromUrl, setInitializedFromUrl] = useState(false);

  // Read URL params on mount (deep-link from dashboard or brand packs)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const userStr = localStorage.getItem('booran_user') || localStorage.getItem('booran_user_profile');
      if (userStr) {
        try {
          const user = JSON.parse(userStr);
          setUserRole(user.role || '');
          setUserId(user.id || '');
          setUserName(user.name || '');
        } catch {
          // ignore
        }
      }
    }

    // Initialize filters from URL search params
    const urlSiteId = searchParams.get('siteId');
    const urlStatus = searchParams.get('status');
    const urlFlagged = searchParams.get('flaggedOnly');
    const urlRuleKey = searchParams.get('ruleKey') || searchParams.get('flagRule');
    if (urlSiteId) setSiteFilter(urlSiteId);
    if (urlStatus) setStatusFilter(urlStatus);
    if (urlFlagged === 'true') setFlaggedOnly(true);
    if (urlRuleKey) setRuleFilter(urlRuleKey);
    setInitializedFromUrl(true);
  }, []);

  useEffect(() => {
    if (userRole === 'CLERK') {
      // Synchronize this page's existing filter with the portal-wide Clerk rooftop selection.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSiteFilter(activeSiteId === ALL_ASSIGNED_SITES ? 'ALL' : activeSiteId);
    }
  }, [activeSiteId, userRole]);

  useEffect(() => {
    if (initializedFromUrl) {
      setPage(1);
      loadCases(1, limit);
    }
  }, [statusFilter, brandFilter, siteFilter, flaggedOnly, userRole, userName, ruleFilter, initializedFromUrl]);

  // Debounce search query to search server-side
  useEffect(() => {
    if (!initializedFromUrl) return;
    const timer = setTimeout(() => {
      setPage(1);
      loadCases(1, limit, searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function loadCases(p = page, l = limit, search = searchQuery) {
    const request = ++latestRequest.current;
    setLoading(true);
    setLoadError('');
    try {
      const params: any = {
        page: p,
        limit: l,
      };
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (brandFilter !== 'ALL') params.brandId = brandFilter;
      if (siteFilter !== 'ALL') params.siteId = siteFilter;
      if (flaggedOnly) params.flaggedOnly = true;
      if (search?.trim()) params.search = search.trim();

      if (userRole === 'TECHNICIAN') {
        if (userId) params.technicianId = userId;
        if (userName) params.technicianName = userName;
      }

      params.limit = 100; // fetch up to 100 cases per load
      const result = await api.getWarrantyCases(params);
      if (request === latestRequest.current) {
        setCases(Array.isArray(result) ? result : (result?.data ?? []));
      }
    } catch (err) {
      if (request === latestRequest.current) {
        setCases([]);
        setLoadError(err instanceof Error ? err.message : 'Try refreshing the page.');
      }
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }

  const filteredCases = cases.filter((c) => {
    // If technician, enforce that they only see their own claims
    if (userRole === 'TECHNICIAN' && userName) {
      const isMyCase =
        (c.technicianName && c.technicianName.toLowerCase() === userName.toLowerCase()) ||
        (c.technicianId && (
          c.technicianId === userId ||
          c.technicianId === 'tech_' + userName.toLowerCase().replace(/[^a-z0-9]/g, '_') ||
          (userName.toLowerCase().includes('jake') && c.technicianId.includes('jake'))
        ));
      if (!isMyCase) return false;
    }

    if (photoReviewOnly && countPhotosNeedingReview(c.evidenceItems || c.evidence || []) === 0) return false;

    if (ruleFilter) {
      const flags = c.flagHistory || c.flags || [];
      const matchesFlag = flags.some((f: any) => !f.resolvedAt && f.evidenceRuleKey === ruleFilter);
      const evidence = c.evidenceItems || c.evidence || [];
      const matchesEv = evidence.some((e: any) => e.ruleKey === ruleFilter);
      if (!matchesFlag && !matchesEv) return false;
    }

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const vin = (c.vin || c.vehicle?.vin || '').toLowerCase();
    const model = (c.model || c.vehicle?.model || '').toLowerCase();
    const make = (c.make || c.vehicle?.make || '').toLowerCase();
    const concernTitle = (c.concernTitle || c.concern?.title || '').toLowerCase();
    const faultCategory = (c.faultCategory || '').toLowerCase();
    const technicianName = (c.technicianName || '').toLowerCase();
    const roNumber = (c.roNumber || '').toLowerCase();
    const claimNumber = (c.claimNumber || '').toLowerCase();
    const siteName = (c.siteName || '').toLowerCase();
    const brandName = (c.brandName || '').toLowerCase();

    return (
      roNumber.includes(q) ||
      vin.includes(q) ||
      model.includes(q) ||
      make.includes(q) ||
      technicianName.includes(q) ||
      concernTitle.includes(q) ||
      faultCategory.includes(q) ||
      claimNumber.includes(q) ||
      siteName.includes(q) ||
      brandName.includes(q)
    );
  });

  const flaggedCases = filteredCases.filter((c) => c.status === 'Flagged');

  return (
    <div className="flex-1 flex flex-col pb-12">
      <Header
        title={userRole === 'TECHNICIAN' ? 'My Workshop Cases & Claims' : 'Warranty Cases CRM & Review Queue'}
        subtitle={
          userRole === 'TECHNICIAN'
            ? 'Track your active Repair Orders, capture mandatory Attachment A evidence, and resolve flagged items'
            : 'Manage workshop tickets, verify OEM checklist gates, flag discrepancies, and submit claims'
        }
        action={
          userRole === 'TECHNICIAN' ? (
            <Link
              href="/cases/new"
              className="btn-primary text-xs py-2 px-3 sm:px-4 shadow-sm active:scale-95 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>New Ticket</span>
            </Link>
          ) : undefined
        }
      />

      <div className="p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 max-w-[1600px] mx-auto w-full">
        <PortalVehicleLookup />
        {/* Urgent Retake Action Banner for Technicians (Spec §6, §8.3) */}
        {flaggedCases.length > 0 && userRole === 'TECHNICIAN' && (
          <div className="p-4 sm:p-5 rounded-2xl bg-red-50 border-2 border-[#E11F26] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-slideInLeft">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white border border-red-200 flex items-center justify-center text-[#E11F26] shrink-0 shadow-xs">
                <AlertTriangle className="w-5 h-5 text-[#E11F26]" />
              </div>
              <div>
                <p className="text-sm font-black text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>Action Required: {flaggedCases.length} Ticket{flaggedCases.length > 1 ? 's' : ''} Returned For Evidence Retake</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E11F26] text-white font-mono text-[10px] uppercase font-bold">
                    Spec §6
                  </span>
                </p>
                <p className="text-xs text-slate-700 mt-0.5">
                  The warranty clerk identified blurry, wrong angle, or missing evidence. Please retake the required photos to return the ticket to review.
                </p>
              </div>
            </div>
            <Link
              href={`/cases/${flaggedCases[0].id}?retake=true`}
              className="px-4 py-2.5 rounded-xl bg-[#E11F26] hover:bg-[#c81a20] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all shrink-0 active:scale-95"
            >
              <Camera className="w-4 h-4" />
              <span>Retake RO {flaggedCases[0].roNumber} →</span>
            </Link>
          </div>
        )}

        {/* Category Tabs (Booran Website Style) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-2">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-3">
            {[
              { key: 'ALL', label: 'All Cases' },
              { key: 'Awaiting Review', label: 'Awaiting Review' },
              { key: 'Flagged', label: 'Flagged Queue' },
              { key: 'Submitted', label: 'Submitted to OEM' },
              { key: 'Draft', label: 'Drafts' },
            ].map((tab) => {
              const isActive = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => {
                    setStatusFilter(tab.key);
                    if (tab.key === 'Flagged') setFlaggedOnly(true);
                    else setFlaggedOnly(false);
                  }}
                  className={`px-5 py-3 text-xs uppercase tracking-wider font-bold transition-all relative whitespace-nowrap cursor-pointer ${isActive
                      ? 'text-[#E11F26] border-b-2 border-[#E11F26] -mb-[1px]'
                      : 'text-slate-600 hover:text-slate-900 border-b-2 border-transparent'
                    }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Filters Sub-Toolbar */}
          <div className="p-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  placeholder="Search RO, VIN, Model, Tech, Claim #..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="input-field pl-9 pr-8 text-xs w-full py-2"
                />
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 text-xs"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={brandFilter}
                  onChange={(e) => setBrandFilter(e.target.value)}
                  className="input-field text-xs flex-1 sm:w-32 py-2"
                >
                  <option value="ALL">All Brands</option>
                  <option value="brand_byd">BYD</option>
                  <option value="brand_hyundai">Hyundai</option>
                  <option value="brand_kia">Kia</option>
                  <option value="brand_mg">MG</option>
                  <option value="brand_toyota">Toyota</option>
                </select>

                <select
                  aria-label="Filter cases by rooftop"
                  value={siteFilter}
                  onChange={(e) => {
                    setSiteFilter(e.target.value);
                    if (userRole === 'CLERK') {
                      setActiveSiteId(e.target.value === 'ALL' ? ALL_ASSIGNED_SITES : e.target.value);
                    }
                  }}
                  className="input-field text-xs flex-1 sm:w-44 py-2"
                >
                  <option value="ALL">{userRole === 'CLERK' ? 'All Assigned Sites' : 'All Rooftops'}</option>
                  {assignedSites.map((site) => (
                    <option key={site.id} value={site.id}>{site.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              <button
                onClick={() => setFlaggedOnly(!flaggedOnly)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-2 cursor-pointer active:scale-95 ${flaggedOnly
                    ? 'bg-red-50 border-[#E11F26] text-[#E11F26] font-bold shadow-xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#E11F26]" />
                <span>Flagged Only</span>
              </button>
              <button
                onClick={() => setPhotoReviewOnly(!photoReviewOnly)}
                aria-pressed={photoReviewOnly}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-2 cursor-pointer active:scale-95 ${photoReviewOnly
                    ? 'bg-amber-50 border-amber-500 text-amber-800 font-bold shadow-xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
              >
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>Photos Need Review</span>
              </button>
              <button
                onClick={() => loadCases(page, limit)}
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors shadow-xs cursor-pointer active:scale-95"
                title="Refresh"
                aria-label="Refresh cases"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Active Rule Filter Banner */}
        {ruleFilter && (
          <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between text-xs text-red-900 animate-fadeIn">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E11F26] animate-ping" />
              <span>
                Filtering cases relevant to Evidence Rule: <strong>{ruleFilter}</strong> ({filteredCases.length} case{filteredCases.length === 1 ? '' : 's'} found)
              </span>
            </div>
            <button
              onClick={() => setRuleFilter('')}
              className="px-2.5 py-1 rounded-lg bg-white border border-red-200 hover:bg-[#E11F26] hover:text-white text-[#E11F26] font-bold text-[11px] transition-all flex items-center gap-1 cursor-pointer"
            >
              <span>✕</span>
              <span>Clear Filter</span>
            </button>
          </div>
        )}

        {/* Cases Results Counter */}
        <div className="flex items-center justify-between text-xs text-slate-500 px-1">
          <span>
            Showing <strong className="text-slate-900 font-bold">{Math.min(page * limit, meta.total || cases.length)}</strong> of{' '}
            <strong className="text-slate-900 font-bold">{meta.total || cases.length}</strong> cases
          </span>
          {(searchQuery || statusFilter !== 'ALL' || brandFilter !== 'ALL' || siteFilter !== 'ALL' || flaggedOnly || photoReviewOnly || ruleFilter) && (
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setBrandFilter('ALL');
                setSiteFilter('ALL');
                setFlaggedOnly(false);
                setPhotoReviewOnly(false);
                setRuleFilter('');
              }}
              className="text-[#E11F26] hover:underline font-bold cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>

        {/* Cases Table */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-16 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-slate-200 border-t-[#E11F26] rounded-full animate-spin" />
              <p className="text-xs text-slate-500">Loading warranty cases...</p>
            </div>
          ) : loadError ? (
            <div className="space-y-3 p-10 text-center">
              <p role="alert" className="text-sm text-red-700">Unable to load warranty cases: {loadError}</p>
              <button type="button" className="cursor-pointer text-sm font-semibold text-blue-700 underline" onClick={() => void loadCases()}>Retry</button>
            </div>
          ) : filteredCases.length === 0 ? (
            <div className="p-16 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-900">No warranty cases found</p>
              <p className="text-xs text-slate-500">{userRole === 'CLERK' ? 'No cases match the selected rooftop and filters.' : 'Try clearing your search filters or start a new repair ticket.'}</p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100 bg-white">
                {filteredCases.map((c) => {
                  const completed = c.checklistSummary?.completedMandatory ?? 0;
                  const total = c.checklistSummary?.totalMandatory ?? 1;
                  const gatePercent = Math.round((completed / (total || 1)) * 100);
                  const year = c.year ?? c.vehicle?.year ?? '';
                  const make = c.make ?? c.vehicle?.make ?? '';
                  const model = c.model ?? c.vehicle?.model ?? '';
                  const vin = c.vin ?? c.vehicle?.vin ?? '';
                  const concern = c.concernTitle ?? c.concern?.title ?? '';
                  const faultCat = c.faultCategory ?? c.concern?.faultCategory ?? '';

                  return (
                    <div
                      key={c.id}
                      className="p-4 sm:p-5 hover:bg-slate-50/90 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 group"
                    >
                      {/* Left: Key Identifiers, Vehicle & Concern */}
                      <div className="flex-1 min-w-0 space-y-2">
                        {/* Top Line: RO Number, Status Badge, Action Required, Claim #, Brand & Site */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Link href={`/cases/${c.id}`}>
                            <span className="font-mono font-black text-sm text-slate-900 group-hover:text-[#E11F26] transition-colors">
                              {c.roNumber}
                            </span>
                          </Link>

                          <StatusBadge status={c.status} size="sm" />
                          {countPhotosNeedingReview(c.evidenceItems || c.evidence || []) > 0 && (
                            <div className="mt-1 text-xs font-semibold text-amber-800">{countPhotosNeedingReview(c.evidenceItems || c.evidence || [])} photo(s) need review</div>
                          )}

                          {c.status === 'Flagged' && (
                            <span className="px-2 py-0.5 rounded-full bg-red-100 text-[#E11F26] font-mono text-[10px] font-bold">
                              Action Required
                            </span>
                          )}

                          {c.claimNumber ? (
                            <span className="font-mono text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                              OEM: {c.claimNumber}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-mono">Unsubmitted</span>
                          )}

                          <span className="text-slate-300 hidden sm:inline">•</span>
                          <span className="font-bold text-slate-800">{c.brandName}</span>
                          <span className="text-slate-500 font-medium">({c.siteName})</span>
                        </div>

                        {/* Middle Line: Vehicle & Fault Concern */}
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
                          <span className="font-bold text-slate-900">
                            {year} {make} {model}
                          </span>
                          <span className="font-mono text-slate-400 text-[11px] tracking-wide">
                            {vin}
                          </span>
                          <span className="text-slate-300 hidden sm:inline">•</span>
                          <span className="text-slate-700 font-medium truncate max-w-lg" title={concern}>
                            {concern}
                          </span>
                          {faultCat && (
                            <span className="text-[10px] font-mono text-slate-600 border border-slate-200 bg-slate-50 px-2 py-0.5 rounded truncate max-w-xs" title={faultCat}>
                              {faultCat}
                            </span>
                          )}
                        </div>

                        {/* Bottom Line: Technician & Timestamp */}
                        <div className="flex items-center gap-2 text-[11px] text-slate-500">
                          <span>
                            Tech: <strong className="text-slate-700 font-semibold">{c.technicianName}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            {new Date(c.createdAt).toLocaleDateString('en-AU', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            })}{' '}
                            at{' '}
                            {new Date(c.createdAt).toLocaleTimeString('en-AU', {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            })}
                          </span>
                        </div>
                      </div>

                      {/* Right: Gates Progress & Single-Line Action Button */}
                      <div className="flex items-center gap-5 shrink-0 justify-between md:justify-end border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                        {/* Gates Progress */}
                        <div className="flex flex-col gap-1 w-28">
                          <div className="flex items-center justify-between text-[11px] font-mono">
                            <span className="text-slate-500 font-medium">Gates:</span>
                            <span className="text-slate-900 font-bold">
                              <span className="text-[#E11F26]">{completed}</span>/{total} ({gatePercent}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${gatePercent === 100
                                  ? 'bg-emerald-500'
                                  : gatePercent > 50
                                    ? 'bg-[#E11F26]'
                                    : 'bg-amber-500'
                                }`}
                              style={{ width: `${gatePercent}%` }}
                            />
                          </div>
                        </div>

                        {/* Action Button */}
                        <div className="shrink-0">
                          {c.status === 'Flagged' && userRole === 'TECHNICIAN' ? (
                            <Link
                              href={`/cases/${c.id}?retake=true`}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E11F26] hover:bg-[#c81a20] text-white font-bold text-xs whitespace-nowrap transition-all shadow-sm shrink-0 active:scale-95"
                            >
                              <Camera className="w-3.5 h-3.5 shrink-0" />
                              <span className="whitespace-nowrap">Retake Photo</span>
                            </Link>
                          ) : (
                            <Link
                              href={`/cases/${c.id}`}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs whitespace-nowrap transition-all border shadow-xs shrink-0 active:scale-95 ${c.status === 'Flagged'
                                  ? 'bg-red-50 hover:bg-[#E11F26] text-[#E11F26] hover:text-white border-red-200 hover:border-[#E11F26]'
                                  : 'bg-white hover:bg-[#E11F26] text-slate-700 hover:text-white border-slate-300 hover:border-[#E11F26]'
                                }`}
                            >
                              <span>{c.status === 'Flagged' ? 'Inspect Flags' : 'Review Ticket'}</span>
                              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!loading && meta && meta.total > 0 && (
                <Pagination
                  currentPage={meta.page}
                  totalPages={meta.totalPages}
                  totalItems={meta.total}
                  itemsPerPage={limit}
                  isLoading={loading}
                  onPageChange={(newPage) => {
                    setPage(newPage);
                    loadCases(newPage, limit);
                  }}
                  onItemsPerPageChange={(newLimit) => {
                    setLimit(newLimit);
                    setPage(1);
                    loadCases(1, newLimit);
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

