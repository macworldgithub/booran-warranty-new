'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldAlert, FileText, ArrowRight, Sparkles, Check, Car, Building2, Wrench } from 'lucide-react';
import { RegoVinLookup } from '../../../../components/rego-vin-lookup';
import { Header } from '../../../../components/header';
import { useToast } from '../../../../components/toast';
import { api } from '../../../../lib/api';
import { FaultCategory, Site, Brand } from '../../../../lib/types';

function readAuthorizedSiteIds(user: { authorizedSiteIds?: unknown; authorizedSitesId?: unknown }): string[] {
  const siteIds = Array.isArray(user.authorizedSiteIds)
    ? user.authorizedSiteIds
    : user.authorizedSitesId;
  return Array.isArray(siteIds) ? siteIds.filter((siteId): siteId is string => typeof siteId === 'string') : [];
}

export default function NewCaseWizard() {
  const router = useRouter();
  const { showToast } = useToast();

  const [sites, setSites] = useState<Site[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(false);
  const [regoBusy, setRegoBusy] = useState(false);
  const [vinDecoding, setVinDecoding] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);
  const [authorizedSiteIds, setAuthorizedSiteIds] = useState<string[]>([]);
  const [roleChecked, setRoleChecked] = useState(false);

  // Form State
  const [siteId, setSiteId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [roNumber, setRoNumber] = useState('');
  const [vin, setVin] = useState('');
  const [odometer, setOdometer] = useState<number | ''>('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState<number | ''>('');
  const [powertrain, setPowertrain] = useState<'EV' | 'Hybrid' | 'PHEV' | 'ICE'>('EV');
  const [technicianName, setTechnicianName] = useState('');
  const [concernTitle, setConcernTitle] = useState('');
  const [causeNote, setCauseNote] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [vinPhotoFile, setVinPhotoFile] = useState<File | null>(null);
  const [vinPhotoAnalyzing, setVinPhotoAnalyzing] = useState(false);
  const [vinPhotoStatus, setVinPhotoStatus] = useState('');
  const [faultCategory, setFaultCategory] = useState<FaultCategory>('Engine / Performance');
  const [partReplaced, setPartReplaced] = useState(false);
  const [submissionType, setSubmissionType] = useState<'CLAIM' | 'PWA'>('CLAIM');
  const [concernType, setConcernType] = useState<'VISUAL' | 'OPERATIONAL' | 'BOTH'>('VISUAL');
  const [causalPartNumber, setCausalPartNumber] = useState('');
  const noiseFault = concernType !== 'VISUAL';
  const [diagnosticsAvailable, setDiagnosticsAvailable] = useState(true);
  const [repairStage, setRepairStage] = useState<'Pre-repair only' | 'During repair' | 'Repair complete'>('Repair complete');

  const ruleRequest = useRef(0);

  // Evaluated Rules
  const [evaluatedRules, setEvaluatedRules] = useState<any>(null);

  useEffect(() => {
    let initialUserSiteId = '';
    let initialUserRole: string | null = null;
    let initialAuthorizedSiteIds: string[] = [];
    if (typeof window !== 'undefined') {
      const storedUsers: Record<string, unknown>[] = [];
      for (const userStr of [localStorage.getItem('booran_user_profile'), localStorage.getItem('booran_user')]) {
        if (!userStr) continue;
        try {
          const user = JSON.parse(userStr);
          if (user && typeof user === 'object') storedUsers.push(user);
        } catch {
          // ignore
        }
      }

      const storedUser = storedUsers.find((user) => readAuthorizedSiteIds(user).length > 0) || storedUsers[0];
      if (storedUser) {
        initialUserRole = typeof storedUser.role === 'string' ? storedUser.role : '';
        setCurrentUserRole(initialUserRole);
        if (typeof storedUser.name === 'string') setTechnicianName(storedUser.name);
        if (typeof storedUser.defaultSiteId === 'string') {
          setSiteId(storedUser.defaultSiteId);
          initialUserSiteId = storedUser.defaultSiteId;
        }
        initialAuthorizedSiteIds = readAuthorizedSiteIds(storedUser);
        if (initialAuthorizedSiteIds.length > 0) {
          setAuthorizedSiteIds(initialAuthorizedSiteIds);
        }
      }
      setRoleChecked(true);
    }

    async function init() {
      try {
        const [sitesRes, brandsRes, meRes] = await Promise.all([
          api.getSites(),
          api.getBrands(),
          api.getMe().catch(() => null),
        ]);
        setSites(sitesRes);
        setBrands(brandsRes);
        
        let activeRole = initialUserRole;
        let activeAuthorizedSiteIds = initialAuthorizedSiteIds;
        let preferredSiteId = initialUserSiteId || siteId;

        if (meRes) {
          if (meRes.role) {
            setCurrentUserRole(meRes.role);
            activeRole = meRes.role;
          }
          if (meRes.name) setTechnicianName(meRes.name);
          const meAuthorizedSiteIds = readAuthorizedSiteIds(meRes);
          if (meAuthorizedSiteIds.length > 0) {
            setAuthorizedSiteIds(meAuthorizedSiteIds);
            activeAuthorizedSiteIds = meAuthorizedSiteIds;
          }
          if (meRes.defaultSiteId) {
            preferredSiteId = meRes.defaultSiteId;
          }
        }

        // When user is a technician, restrict available sites strictly to authorizedSiteIds
        const filteredSites = activeRole === 'TECHNICIAN'
          ? sitesRes.filter((s) => activeAuthorizedSiteIds.includes(s.id))
          : sitesRes;

        const validSites = filteredSites;

        let initialSiteId = preferredSiteId;
        if (!initialSiteId || !validSites.some((s) => s.id === initialSiteId)) {
          initialSiteId = validSites[0]?.id || '';
        }
        setSiteId(initialSiteId);

        const activeSite = validSites.find((s) => s.id === initialSiteId) || validSites[0];
        if (activeSite) {
          const authIds = activeSite.authorizedBrandIds || [];
          const matchedBrands = brandsRes.filter((b) => authIds.includes(b.id));
          if (matchedBrands.length > 0) {
            setBrandId(matchedBrands[0].id);
          } else if (brandsRes.length > 0) {
            setBrandId(brandsRes[0].id);
          }
        }
      } catch (err) {
        console.error('Failed to load sites/brands:', err);
      }
    }
    init();
  }, []);

  // Filtered sites: when user is a technician, restrict strictly to their authorizedSiteIds
  const availableSites = useMemo(() => {
    if (currentUserRole === 'TECHNICIAN') {
      return sites.filter((s) => authorizedSiteIds.includes(s.id));
    }
    return sites;
  }, [sites, currentUserRole, authorizedSiteIds]);

  // Ensure selected siteId is valid within availableSites
  useEffect(() => {
    if (availableSites.length > 0) {
      const isCurrentSiteValid = availableSites.some((s) => s.id === siteId);
      if (!isCurrentSiteValid) {
        setSiteId(availableSites[0].id);
      }
    }
  }, [availableSites, siteId]);

  // Currently selected site
  const selectedSite = useMemo(
    () => availableSites.find((s) => s.id === siteId) || availableSites[0],
    [availableSites, siteId]
  );

  // Derived: only brands authorized for the selected dealership site
  const availableBrands = useMemo(() => {
    if (!selectedSite) return brands;
    const authIds = selectedSite.authorizedBrandIds || [];
    if (authIds.length > 0) {
      const filtered = brands.filter((b) => authIds.includes(b.id));
      if (filtered.length > 0) return filtered;
    }

    // Fallback: match by brand name in site name
    const siteNameLower = (selectedSite.name || '').toLowerCase();
    const matchedByName = brands.filter((b) => {
      const bName = (b.name || '').toLowerCase();
      const bCode = (b.code || '').toLowerCase();
      return (bName && siteNameLower.includes(bName)) || (bCode && siteNameLower.includes(bCode));
    });
    if (matchedByName.length > 0) return matchedByName;

    return brands;
  }, [selectedSite, brands]);

  // Ensure selected brandId is always an authorized brand for the chosen site
  useEffect(() => {
    if (availableBrands.length > 0) {
      const isCurrentBrandValid = availableBrands.some((b) => b.id === brandId);
      if (!isCurrentBrandValid) {
        setBrandId(availableBrands[0].id);
      }
    } else {
      setBrandId('');
    }
  }, [availableBrands, brandId]);

  useEffect(() => {
    if (brandId && faultCategory) {
      evaluateDynamicRules();
    }
  }, [brandId, faultCategory, partReplaced, noiseFault, diagnosticsAvailable, repairStage, submissionType, concernType, powertrain]);

  async function evaluateDynamicRules() {
    const requestId = ++ruleRequest.current;
    try {
      const res = await api.evaluateRules({
        brandId: brandId || (availableBrands[0]?.id || 'brand_byd'),
        faultCategory,
        partReplaced,
        noiseFault,
        diagnosticsAvailable,
        repairStage, submissionType, concernType, powertrain,
      });
      if (requestId === ruleRequest.current) setEvaluatedRules(res);
    } catch (err) {
      console.error('Rules engine evaluation error:', err);
    }
  }

  async function handleVinPhotoUpload(file: File) {
    setVinPhotoFile(file);
    setVinPhotoAnalyzing(true);
    setVinPhotoStatus('Reading VIN from VIN plate photo with AI…');
    try {
      const analysis = await api.analyzeEvidenceAi(file, 'vin_photo');
      const extractedVin = (analysis?.original?.vin || '').toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '');
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(extractedVin)) {
        setVinPhotoStatus('Photo attached, but no full 17-character VIN was detected. Use registration search or enter VIN manually.');
        return;
      }
      setVin(extractedVin);
      setVinPhotoStatus(`VIN ${extractedVin} detected. Populating Year, Make & Model…`);
      try {
        const decoded = await api.decodeVin(extractedVin);
        setMake(decoded.make || '');
        setModel(decoded.model || '');
        setYear(decoded.year ?? '');
        if (decoded.powertrain) setPowertrain(decoded.powertrain);
        setVinPhotoStatus(`Populated ${decoded.year || ''} ${decoded.make || ''} ${decoded.model || ''} from VIN plate photo.`);
        showToast(`VIN ${extractedVin} & vehicle details populated from photo`, 'success');
      } catch {
        setVinPhotoStatus(`VIN ${extractedVin} populated. Confirm Year, Make & Model below.`);
      }
    } catch (err: any) {
      setVinPhotoStatus(err?.message || 'Automatic AI VIN read unavailable — use registration search or enter VIN manually.');
    } finally {
      setVinPhotoAnalyzing(false);
    }
  }

  async function handleDecodeVin() {
    if (!vin || vin.length !== 17) {
      showToast('VIN must be exactly 17 characters', 'error');
      return;
    }
    setVinDecoding(true);
    try {
      const decoded = await api.decodeVin(vin);
      setMake(decoded.make);
      setModel(decoded.model);
      setYear(decoded.year);
      setPowertrain(decoded.powertrain);
      showToast(`Decoded: ${decoded.year} ${decoded.make} ${decoded.model} (${decoded.powertrain}) via ${decoded.provider}`, 'success');
    } catch (err: any) {
      showToast(err.message || 'VIN decode failed', 'error');
    } finally {
      setVinDecoding(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (currentUserRole !== 'TECHNICIAN') {
      showToast('Permission denied: Only technicians are authorized to raise warranty tickets.', 'error');
      return;
    }
    if (!siteId || !availableSites.some((site) => site.id === siteId)) {
      showToast('No authorized dealership site is available for your account.', 'error');
      return;
    }

    setLoading(true);

    try {
      const created = await api.createCase({
        siteId: siteId || (availableSites[0]?.id || 'site_cranbourne_byd'),
        brandId: brandId || (availableBrands[0]?.id || 'brand_byd'),
        roNumber,
        vin,
        odometer: Number(odometer),
        make,
        model,
        year: Number(year),
        powertrain,
        technicianId: 'tech_' + technicianName.toLowerCase().replace(/[^a-z0-9]/g, '_'),
        technicianName,
        concernTitle,
        technicianNotes: {
          concern: concernTitle.trim(),
          cause: causeNote.trim(),
          correction: correctionNote.trim(),
        },
        faultCategory,
        partReplaced,
        noiseFault,
        diagnosticsAvailable,
        repairStage, submissionType, concernType, causalPartNumber: causalPartNumber.trim(),
        creatorRole: currentUserRole || undefined,
      });

      if (vinPhotoFile && created?.id) {
        try {
          await api.uploadEvidenceFile(created.id, vinPhotoFile, 'vin_photo', 'VIN Plate', vin);
        } catch {
          // Case is created; user can re-upload VIN photo on the case page if needed.
        }
      }

      showToast(`Warranty Case ${created.roNumber} initialized with ${evaluatedRules?.mandatoryCount || 8} mandatory gates!`, 'success');
      router.push(`/cases/${created.id}`);
    } catch (err: any) {
      showToast(err.message || 'Failed to create warranty ticket', 'error');
    } finally {
      setLoading(false);
    }
  }

  if (!roleChecked) {
    return (
      <div className="flex-1 flex flex-col pb-12 bg-[#F8FAFC]">
        <Header
          title="New Warranty RO Evidence Capture"
          subtitle="Verifying authorization..."
        />
        <div className="min-h-[400px] flex flex-col items-center justify-center gap-3">
          <div className="w-10 h-10 border-2 border-[#E11F26]/20 border-t-[#E11F26] rounded-full animate-spin" />
          <span className="text-xs text-slate-500 font-medium">Verifying technician permissions...</span>
        </div>
      </div>
    );
  }

  if (currentUserRole !== 'TECHNICIAN') {
    return (
      <div className="flex-1 flex flex-col pb-12 bg-[#F8FAFC]">
        <Header
          title="New Warranty RO Evidence Capture"
          subtitle="Start a guided technician evidence ticket with auto-evaluated OEM rules & Attachment A gates"
        />
        <div className="p-8 max-w-2xl mx-auto w-full mt-8">
          <div className="p-8 border border-amber-200 rounded-2xl bg-white text-center space-y-6 shadow-sm">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 tracking-wide">Technician Role Required</h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Warranty evidence capture is performed on the workshop floor by <strong>Technicians</strong>. As an <strong>Administrator</strong>, your responsibilities are in the <strong>Admin Portal</strong> to review, audit evidence gates, flag defects, and submit completed claims to OEM portals.
              </p>
            </div>
            <div className="pt-2 flex justify-center gap-4">
              <button
                type="button"
                onClick={() => router.push('/cases')}
                className="w-full sm:w-auto py-2.5 px-6 text-xs font-bold rounded-xl bg-[#E11F26] hover:bg-[#c81a20] text-white flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all active:scale-[0.98]"
              >
                <FileText className="w-4 h-4" />
                <span>Return to Warranty Review Queue</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col pb-12 bg-[#F8FAFC]">
      <Header
        title="New Warranty RO Evidence Capture"
        subtitle="Start a guided technician evidence ticket with auto-evaluated OEM rules & Attachment A gates"
      />

      <div className="p-6 sm:p-8 max-w-4xl mx-auto w-full">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Step 1: Rooftop & Brand */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-red-50 text-[#E11F26] border border-red-200 flex items-center justify-center text-xs font-bold">1</span>
              Dealership Rooftop & OEM Roster
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">Dealership Site</label>
                  {currentUserRole === 'TECHNICIAN' && authorizedSiteIds.length > 0 && (
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      Authorized Sites ({availableSites.length})
                    </span>
                  )}
                </div>
                <select
                  value={siteId}
                  onChange={(e) => {
                    const newSiteId = e.target.value;
                    setSiteId(newSiteId);
                    const newSite = availableSites.find((s) => s.id === newSiteId);
                    if (newSite) {
                      const authIds = newSite.authorizedBrandIds || [];
                      const siteBrands = brands.filter((b) => authIds.includes(b.id));
                      if (siteBrands.length > 0) {
                        setBrandId(siteBrands[0].id);
                      }
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                >
                  {availableSites.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.roPrefix})</option>
                  ))}
                </select>
                {selectedSite && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Prefix: <span className="font-mono font-bold text-slate-700">{selectedSite.roPrefix}</span> · {selectedSite.location}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">OEM Brand</label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                >
                  {availableBrands.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} — {b.seedChecklistReference}</option>
                  ))}
                </select>
                {selectedSite && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Showing only <span className="font-semibold text-slate-700">{availableBrands.length} OEM brand{availableBrands.length !== 1 ? 's' : ''}</span> authorized for {selectedSite.name}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Step 2: Vehicle & Identification Fast-Path */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-red-50 text-[#E11F26] border border-red-200 flex items-center justify-center text-xs font-bold">2</span>
              Vehicle Identification
            </h3>

            <RegoVinLookup onClear={() => { setVin(''); setMake(''); setModel(''); setYear(''); }} disabled={vinDecoding || vinPhotoAnalyzing} resetKey={vin} onBusyChange={setRegoBusy} onFound={vehicle => {
              setVin(vehicle.vin || ''); setMake(vehicle.make || ''); setModel(vehicle.model || ''); setYear(vehicle.year ?? '');
              if (vehicle.powertrain) setPowertrain(vehicle.powertrain);
            }} />

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Or scan VIN Plate photo with AI</h4>
                  <p className="text-xs text-slate-600">Upload a VIN plate photo to read the 17-character VIN and populate Year, Make & Model automatically.</p>
                </div>
                <label className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer">
                  {vinPhotoAnalyzing ? 'Reading VIN…' : vinPhotoFile ? 'Replace VIN Photo' : 'Upload VIN Plate Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={vinPhotoAnalyzing || regoBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleVinPhotoUpload(file);
                    }}
                  />
                </label>
              </div>
              {vinPhotoStatus && <p className="text-xs text-slate-600">{vinPhotoStatus}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Repair Order (RO) #</label>
                <input
                  type="text"
                  required
                  value={roNumber}
                  onChange={(e) => setRoNumber(e.target.value)}
                  placeholder="e.g. CR-95260"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">17-Digit Vehicle VIN</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={17}
                    value={vin}
                    disabled={regoBusy}
                    aria-label="Vehicle VIN"
                    onChange={(e) => setVin(e.target.value.toUpperCase())}
                    placeholder="e.g. LGXCE4C86P0019283"
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono uppercase tracking-wider text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={handleDecodeVin}
                    disabled={vinDecoding || regoBusy}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-bold whitespace-nowrap transition-all cursor-pointer"
                  >
                    {vinDecoding ? 'Decoding...' : 'Decode VIN'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Make</label>
                <input
                  type="text"
                  required
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                  placeholder="e.g. BYD"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Model</label>
                <input
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g. ATTO 3 Extended"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Year</label>
                <input
                  type="number"
                  required
                  value={year === '' ? '' : year}
                  onChange={(e) => setYear(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="e.g. 2024"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Odometer (km)</label>
                <input
                  type="number"
                  required
                  value={odometer === '' ? '' : odometer}
                  onChange={(e) => setOdometer(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="e.g. 14250"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                />
              </div>
            </div>
          </div>

          {/* Step 3: Fault Category & Dynamic Evidence Requirements */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-red-50 text-[#E11F26] border border-red-200 flex items-center justify-center text-xs font-bold">3</span>
              Fault Classification & Attachment A Gate Resolver
            </h3>
            
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Fault Category</label>
              <select
                value={faultCategory}
                onChange={(e) => setFaultCategory(e.target.value as FaultCategory)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
              >
                <option value="Engine / Performance">Engine / Performance</option>
                <option value="Leaks / Fluids / Exhaust">Leaks / Fluids / Exhaust</option>
                <option value="Transmission / Driveline / 4WD">Transmission / Driveline / 4WD</option>
                <option value="Brakes">Brakes</option>
                <option value="Steering / Suspension / Wheels & Tyres">Steering / Suspension / Wheels & Tyres</option>
                <option value="Body / Exterior / Interior">Body / Exterior / Interior</option>
                <option value="Electrical / Battery / Charging">Electrical / Battery / Charging</option>
                <option value="A/C / Heating / Ventilation">A/C / Heating / Ventilation</option>
                <option value="Safety / Security / Lighting">Safety / Security / Lighting</option>
                <option value="Accessories / Controls / Other">Accessories / Controls / Other</option>
                {brandId === 'brand_byd' && (
                  <>
                    <option value="Oil leaks or seepage">Oil leaks or seepage (BYD Annex 2)</option>
                    <option value="ECU or sensor internal faults">ECU or sensor internal faults (BYD Annex 2)</option>
                    <option value="Software updates or program refreshes">Software updates or program refreshes (BYD Annex 2)</option>
                    <option value="Battery and high-voltage (HV) components">Battery and high-voltage (HV) components (BYD Annex 2)</option>
                    <option value="Charging system faults">Charging system faults (BYD Annex 2)</option>
                    <option value="Powertrain, chassis or body component faults">Powertrain, chassis or body component faults (BYD Annex 2)</option>
                    <option value="General / other (Tier 1 only)">General / other (Tier 1 only)</option>
                  </>
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="text-xs font-semibold">Submission Type
                <select className="input-field mt-1" value={submissionType} onChange={event => setSubmissionType(event.target.value as typeof submissionType)}>
                  <option value="CLAIM">Warranty Claim</option><option value="PWA">PWA / Pre-approval</option>
                </select>
              </label>
              <label className="text-xs font-semibold">Concern Type
                <select className="input-field mt-1" value={concernType} onChange={event => setConcernType(event.target.value as typeof concernType)}>
                  <option value="VISUAL">Visual</option><option value="OPERATIONAL">Operational / Noise</option><option value="BOTH">Visual & Operational</option>
                </select>
              </label>
              {['brand_chery', 'brand_kia', 'brand_isuzu', 'brand_isuzu_ute'].includes(brandId) && <label className="text-xs font-semibold">Causal Part Number *
                <input className="input-field mt-1" required value={causalPartNumber} onChange={event => setCausalPartNumber(event.target.value)} placeholder="Required even if the part is not replaced" />
              </label>}
            </div>
            {brandId === 'brand_chery' && <p className="text-xs text-slate-600">Odometer Out is optional for PWA and required for the completed claim.</p>}
            <div className="space-y-3 pt-1">
              <p className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Technician Notes — Three C&apos;s</p>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Concern *</label>
                <textarea
                  rows={2}
                  required
                  value={concernTitle}
                  onChange={(e) => setConcernTitle(e.target.value)}
                  placeholder="Describe customer complaint & symptom..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cause</label>
                  <textarea
                    rows={2}
                    value={causeNote}
                    onChange={(e) => setCauseNote(e.target.value)}
                    placeholder="Root cause identified during diagnosis..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Correction</label>
                  <textarea
                    rows={2}
                    value={correctionNote}
                    onChange={(e) => setCorrectionNote(e.target.value)}
                    placeholder="Repair action and verification..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E11F26] focus:outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={partReplaced}
                  onChange={(e) => setPartReplaced(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#E11F26] focus:ring-[#E11F26]"
                />
                <span>Part Replaced?</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={diagnosticsAvailable}
                  onChange={(e) => setDiagnosticsAvailable(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#E11F26] focus:ring-[#E11F26]"
                />
                <span>DTC Scan Available?</span>
              </label>
            </div>

            {/* Dynamic Rule Preview Output - Dealership Showcase Clean White & Red Style */}
            {evaluatedRules && (
              <div className="mt-4 p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3.5 shadow-sm">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#E11F26]" />
                    <span className="text-xs font-extrabold text-slate-900">
                      {evaluatedRules.packName || 'Resolved Evidence Pack'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-0.5 rounded-full bg-red-50 text-[#E11F26] border border-red-200 text-[10px] font-bold">
                      {evaluatedRules.mandatoryCount || 0} Mandatory Gates
                    </span>
                    {evaluatedRules.optionalCount > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-medium">
                        {evaluatedRules.optionalCount} Optional
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {Array.isArray(evaluatedRules.resolvedRules) && evaluatedRules.resolvedRules.map((rule: any, idx: number) => {
                    const ruleName = typeof rule === 'string' ? rule : (rule.name || rule.ruleKey || `Rule ${idx + 1}`);
                    const isMandatory = typeof rule === 'object' ? rule.isMandatory !== false : true;
                    const mediaType = typeof rule === 'object' ? (rule.mediaType || 'image') : 'image';
                    const guidance = typeof rule === 'object' ? rule.guidanceText : null;

                    return (
                      <div
                        key={typeof rule === 'object' ? (rule.id || rule.ruleKey || idx) : idx}
                        className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:shadow-sm transition-all flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-xs font-extrabold text-slate-900 truncate">{ruleName}</span>
                          <span className={`text-[9px] uppercase font-bold px-2 py-0.5 rounded ${
                            isMandatory ? 'bg-red-50 text-[#E11F26] border border-red-200' : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}>
                            {isMandatory ? 'Required' : 'Optional'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-100">
                          <span className="capitalize font-semibold text-slate-700">{mediaType}</span>
                          {guidance && <span className="text-slate-400 truncate max-w-[170px]">{guidance}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold transition-all cursor-pointer text-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || regoBusy || vinDecoding}
              className="w-full sm:w-auto px-8 py-3 rounded-xl bg-[#E11F26] hover:bg-[#c81a20] text-white text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              <span>{loading ? 'Initializing Ticket...' : 'Create Ticket & Launch Evidence Capture'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
