'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Database, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import { TDL_DATASETS, TdlKind, TdlPage, TdlPreview } from '@/lib/tdl';

export function TdlRecordsPanel({ siteId, isAdmin, permissionKey }: { siteId: string; isAdmin: boolean; permissionKey: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<TdlKind>('history');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ key: string; data: TdlPage | null; error: string } | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [reload, setReload] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<TdlPreview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [sourceAsOf, setSourceAsOf] = useState('2026-12-01');
  const [uploadingScope, setUploadingScope] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const uploadVersion = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const scope = `${permissionKey}:${siteId}:${kind}:${page}:${query}`;
  const requestKey = `${scope}:${reload}`;
  const uploadScope = `${permissionKey}:${isAdmin}:${kind}`;
  const uploading = uploadingScope === uploadScope;
  const currentResult = result?.key === requestKey ? result : null;
  const loading = open && !currentResult;
  const error = uploadError || currentResult?.error || '';
  useEffect(() => {
    const refresh = () => { if (open) setReload(v => v + 1); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api.getTdl(kind, siteId, page, query, controller.signal).then(result => {
      if (!controller.signal.aborted) setResult({ key: requestKey, data: result, error: '' });
    }).catch(err => {
      if (!controller.signal.aborted) setResult({ key: requestKey, data: null, error: err.message || 'Unable to load TDL records.' });
    });
    return () => controller.abort();
  }, [open, kind, siteId, page, query, requestKey]);
  useEffect(() => () => { uploadVersion.current++; }, [permissionKey, isAdmin]);

  async function upload(action: 'preview' | 'import') {
    if (!file || uploading) return;
    const version = ++uploadVersion.current;
    setUploadingScope(uploadScope); setUploadError(''); setNotice('');
    try {
      const result = await api.uploadTdl(kind, action, file, action === 'import' ? mapping : undefined, sourceAsOf);
      if (version !== uploadVersion.current) return;
      if (action === 'preview') {
        const value = result as TdlPreview; setPreview(value);
        setMapping(Object.fromEntries(value.departments.map(d => [d.name, d.siteId])));
      } else {
        const value = result as { count: number; unmapped: number };
        setNotice(`Imported ${value.count.toLocaleString()} records. ${value.unmapped.toLocaleString()} unmapped records are admin-only.`);
        setPreview(null); setFile(null); setReload(v => v + 1);
        if (fileInput.current) fileInput.current.value = '';
      }
    } catch (err: unknown) { if (version === uploadVersion.current) setUploadError(err instanceof Error ? err.message : 'Import failed. Please retry.'); }
    finally { if (version === uploadVersion.current) setUploadingScope(null); }
  }
  const visible = currentResult?.data;
  const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
  const notImported = !!visible && !visible.sourceAsOf;
  return <section className="my-5 rounded-xl border border-slate-200 bg-white" aria-label="TDL loan records">
    {/* The whole header is the toggle, styled so it reads as something to open. */}
    <button
      type="button"
      onClick={() => { setOpen(v => !v); setReload(v => v + 1); }}
      aria-expanded={open}
      aria-controls="tdl-records-body"
      className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-xl p-4 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
    >
      <span className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><Database className="h-5 w-5" aria-hidden /></span>
        <span>
          <span className="block font-bold text-slate-900">TDL loan records</span>
          <span className="block text-sm text-slate-500">Loan history, loan fleet, cars out and future bookings imported from TDL.</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800">
        {open ? 'Hide records' : 'View records'}
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </span>
    </button>
    {open && <div id="tdl-records-body" className="space-y-4 border-t border-slate-200 p-4">
      <p className="text-sm text-slate-600">Imported TDL snapshots. Cars out and bookings reflect the export date. The recent-use list is a fleet estimate. Signed loan agreements remain separate.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Dataset<select aria-label="TDL dataset" className="ml-2 rounded border p-2" value={kind} onChange={e => {
          uploadVersion.current++; setKind(e.target.value as TdlKind); setPage(1); setPreview(null); setFile(null); setUploadingScope(null); setUploadError(''); setNotice('');
          if (fileInput.current) fileInput.current.value = '';
        }}>{TDL_DATASETS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setQuery(search); setPage(1); }}>
          <input aria-label="Search TDL records" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search this dataset" className="rounded border p-2 text-sm" />
          <button className={button} type="submit">Search</button>
        </form>
        <button className={button} type="button" disabled={loading} onClick={() => { setUploadError(''); setReload(v => v + 1); }}>Refresh records</button>
      </div>
      {notImported && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p className="font-semibold">No TDL data has been imported for “{TDL_DATASETS.find(([value]) => value === kind)?.[1]}” yet.</p>
        <p className="mt-1">{isAdmin
          ? 'Choose the matching CSV below, click Preview CSV, map each TDL department to a site, then Import verified dataset.'
          : 'An administrator needs to import the TDL export before records appear here.'}</p>
      </div>}
      {isAdmin && <details key={`${kind}:${notImported}`} open={notImported} className="rounded-lg border border-slate-200 p-3">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold"><Upload className="h-4 w-4" aria-hidden />Import or replace this dataset</summary>
        <p className="my-2 text-sm text-slate-600">Preview the CSV, verify every department mapping, then import. Unassigned departments stay admin-only. Re-importing replaces this dataset without duplicating records.</p>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileInput} aria-label="TDL CSV file" type="file" accept=".csv,text/csv" disabled={uploading} onChange={e => { uploadVersion.current++; setFile(e.target.files?.[0] || null); setPreview(null); setNotice(''); }} />
          <label className="text-sm">Export date <input aria-label="TDL export date" type="date" value={sourceAsOf} onChange={e => setSourceAsOf(e.target.value)} className="rounded border p-2" /></label>
          <button type="button" className={button} disabled={!file || uploading} onClick={() => upload('preview')}>{uploading ? 'Processing…' : 'Preview CSV'}</button>
        </div>
        {preview && <div className="mt-3 space-y-2">
          <p className="font-semibold">{preview.count.toLocaleString()} source records</p>
          {preview.departments.map(dept => <label key={dept.name} className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 p-2 text-sm">
            <span>{dept.name} ({dept.count.toLocaleString()})</span>
            <select aria-label={`Site for ${dept.name}`} value={mapping[dept.name] || ''} disabled={uploading} onChange={e => setMapping(current => ({ ...current, [dept.name]: e.target.value }))} className="rounded border p-2">
              <option value="">Unmapped — admins only</option>{preview.sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </label>)}
          <button className={button} type="button" disabled={uploading || !sourceAsOf} onClick={() => upload('import')}>{uploading ? 'Importing…' : 'Import verified dataset'}</button>
        </div>}
      </details>}
      {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => { setUploadError(''); setReload(v => v + 1); }}>Retry records</button></p>}
      {loading && <p role="status">Loading TDL records…</p>}
      {visible && !notImported && <>
        <p className="text-sm text-slate-600">{visible.total.toLocaleString()} matching records · Export date: {visible.sourceAsOf || 'No dataset imported'}{isAdmin && visible.sourceTotal !== undefined ? ` · Source total: ${visible.sourceTotal.toLocaleString()} · Admin-only unmapped: ${visible.unmapped || 0}` : ''}</p>
        <div className="max-h-[32rem] overflow-auto rounded border">
          <table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-100"><tr>{visible.columns.map(c => <th key={c} className="whitespace-nowrap p-3">{c.replaceAll('_', ' ')}</th>)}</tr></thead>
            <tbody>{visible.items.map(item => <tr key={item.id} className="border-t">{visible.columns.map(c => <td key={c} className="max-w-xs whitespace-pre-wrap p-3">{item.data[c] || '—'}</td>)}</tr>)}</tbody></table>
          {!visible.items.length && <p className="p-4 text-sm">No TDL records are available for this selection.</p>}
        </div>
        <div className="flex items-center gap-3"><button type="button" className={button} disabled={visible.page <= 1} onClick={() => setPage(visible.page - 1)}>Previous TDL page</button><span className="text-sm">Page {visible.page} of {visible.pages}</span><button type="button" className={button} disabled={visible.page >= visible.pages} onClick={() => setPage(visible.page + 1)}>Next TDL page</button></div>
      </>}
    </div>}
  </section>;
}
