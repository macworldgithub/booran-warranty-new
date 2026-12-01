'use client';

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { WarrantyCase } from '../lib/types';

export function CaseEvidenceRequirements({ caseData, userRole, onUpdated, onUpload }: {
  caseData: WarrantyCase;
  userRole: string;
  onUpdated: (value: WarrantyCase) => void;
  onUpload: (key: string, name?: string) => void;
}) {
  const [requirements, setRequirements] = useState<Awaited<ReturnType<typeof api.getEvidenceRequirements>> | null>(null);
  const [submissionType, setSubmissionType] = useState<'CLAIM' | 'PWA'>(caseData.submissionType || 'CLAIM');
  const [concernType, setConcernType] = useState<'VISUAL' | 'OPERATIONAL' | 'BOTH'>(caseData.concernType || (caseData.noiseFault ? 'OPERATIONAL' : 'VISUAL'));
  const [causalPartNumber, setCausalPartNumber] = useState(caseData.causalPartNumber || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const scoped = ['brand_chery', 'brand_kia', 'brand_isuzu', 'brand_isuzu_ute'].includes(caseData.brandId);
  const kiaEv = caseData.brandId === 'brand_kia' && (caseData.powertrain || caseData.vehicle?.powertrain) === 'EV';
  const editable = ['TECHNICIAN', 'CLERK'].includes(userRole) && !['Submitted', 'Closed', 'Withdrawn'].includes(caseData.status);

  useEffect(() => {
    let active = true;
    setRequirements(null);
    setError('');
    setSubmissionType(caseData.submissionType || 'CLAIM');
    setConcernType(caseData.concernType || (caseData.noiseFault ? 'OPERATIONAL' : 'VISUAL'));
    setCausalPartNumber(caseData.causalPartNumber || '');
    api.getEvidenceRequirements(caseData.id).then(value => {
      if (!active) return;
      setRequirements(value);
      if (caseData.status === 'Uploading' && value.missingRules.length === 0) {
        api.getCase(caseData.id).then(updated => {
          if (active && updated.status !== caseData.status) onUpdated(updated);
        }).catch(() => {});
      }
    }).catch(err => { if (active) setError(err.message || 'Could not load evidence requirements.'); });
    return () => { active = false; };
  }, [caseData]);

  async function save() {
    setSaving(true);
    setError('');
    try {
      onUpdated(await api.updateCaseEvidenceDetails(caseData.id, { submissionType, concernType, causalPartNumber: causalPartNumber.trim() }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save evidence details.');
    } finally { setSaving(false); }
  }

  return <section className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
    <h3 className="text-base font-bold text-slate-900">Required Warranty Evidence</h3>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <label className="text-xs font-semibold">Submission Type
        <select className="input-field mt-1" disabled={!editable || saving} value={submissionType} onChange={event => setSubmissionType(event.target.value as typeof submissionType)}>
          <option value="CLAIM">Warranty Claim</option><option value="PWA">PWA / Pre-approval</option>
        </select>
      </label>
      <label className="text-xs font-semibold">Concern Type
        <select className="input-field mt-1" disabled={!editable || saving} value={concernType} onChange={event => setConcernType(event.target.value as typeof concernType)}>
          <option value="VISUAL">Visual</option><option value="OPERATIONAL">Operational / Noise</option><option value="BOTH">Visual & Operational</option>
        </select>
      </label>
      {scoped && <label className="text-xs font-semibold">Causal Part Number <span className="text-red-600">*</span>
        <input className="input-field mt-1" disabled={!editable || saving} value={causalPartNumber} onChange={event => setCausalPartNumber(event.target.value)} placeholder="OEM causal part number" />
      </label>}
    </div>
    {scoped && <p className="text-xs text-slate-600">The causal part number is required even when the part is not replaced. Attach the Technical Hotline PDF; a PDF scan from the repair order is accepted.</p>}
    {caseData.brandId === 'brand_chery' && <p className="text-xs text-slate-600">Odometer Out is optional for PWA and required for the completed claim.</p>}
    {caseData.brandId === 'brand_kia' && <p className="text-xs text-slate-600">{kiaEv ? 'Kia EV: the technician must provide the Hotline PDF because access is restricted.' : 'Kia non-EV: staff can download and attach the Hotline PDF.'}</p>}
    {editable && <button type="button" onClick={save} disabled={saving} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-50">{saving ? 'Saving…' : 'Save Evidence Details'}</button>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!requirements && !error && <p className="text-xs text-slate-500">Loading requirements…</p>}
    {requirements && <>
      <p className="text-xs font-semibold">{requirements.completedMandatory} / {requirements.totalMandatory} required items complete</p>
      <ul className="space-y-2">
        {requirements.requiredRules.map(rule => {
          const missing = requirements.missingRules.some(item => item.ruleKey === rule.ruleKey);
          const canUpload = rule.mediaType !== 'text' && (userRole === 'TECHNICIAN' || (rule.ruleKey === 'technical_hotline_pdf' && !kiaEv && ['CLERK', 'ADMIN'].includes(userRole)));
          return <li key={rule.ruleKey} className="flex items-center justify-between gap-3 text-xs">
            <span className={missing ? 'text-red-700' : 'text-emerald-700'}>{missing ? 'Missing: ' : 'Complete: '}{rule.name}</span>
            {missing && canUpload && <button type="button" className="font-semibold underline" onClick={() => onUpload(rule.ruleKey, rule.name)}>Attach {rule.mediaType === 'document' ? 'PDF' : rule.mediaType}</button>}
          </li>;
        })}
      </ul>
    </>}
  </section>;
}
