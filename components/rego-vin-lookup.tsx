'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { DecodedRegoVehicle, RegistrationState } from '../lib/types';

const states: RegistrationState[] = ['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'];

export function RegoVinLookup({ onFound, onBusyChange, onClear, resetKey, disabled = false }: {
  onClear?: () => void;
  resetKey?: string;
  disabled?: boolean;
  onFound: (vehicle: DecodedRegoVehicle) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [rego, setRego] = useState('');
  const [state, setState] = useState<RegistrationState | ''>('VIC');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const populatedVin = useRef<string | undefined>(undefined);
  const active = useRef<AbortController | null>(null);
  const normalized = rego.replace(/[ -]/g, '').toUpperCase();
  const valid = /^[A-Z0-9]{1,9}$/.test(normalized) && Boolean(state);

  useEffect(() => () => { active.current?.abort(); }, []);
  function reset() {
    if (populatedVin.current && resetKey === populatedVin.current) onClear?.();
    populatedVin.current = undefined;
    active.current?.abort();
    active.current = null;
    setBusy(false); onBusyChange(false); setMessage(''); setFailed(false);
  }
  useEffect(() => {
    if (active.current) reset();
    if (populatedVin.current !== resetKey) populatedVin.current = undefined;
  }, [resetKey]);
  async function lookup() {
    if (!valid || disabled || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); onBusyChange(true); setFailed(false); setMessage('Looking up registration…');
    try {
      const vehicle = await api.decodeRego(normalized, state as RegistrationState, controller.signal);
      if (active.current !== controller) return;
      if (vehicle.rego?.replace(/[ -]/g, '').toUpperCase() !== normalized || vehicle.state !== state) throw new Error('The returned registration does not match. Check the Rego and state, then retry.');
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vehicle.vin || '')) throw new Error('No valid VIN was returned. Check the registration or enter the VIN manually.');
      populatedVin.current = vehicle.vin;
      onFound(vehicle);
      setMessage('VIN and available vehicle details populated. Confirm the details against the vehicle.');
    } catch (error) {
      if (active.current !== controller || controller.signal.aborted) return;
      setFailed(true); setMessage(error instanceof Error ? error.message : 'Registration lookup failed. Please retry.');
    } finally {
      if (active.current === controller) { active.current = null; setBusy(false); onBusyChange(false); }
    }
  }
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
    <h4 className="text-sm font-bold text-slate-900">Find VIN from registration</h4>
    <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px_auto] items-end gap-3">
      <label className="text-xs font-semibold">Australian Rego
        <input className="input-field mt-1" value={rego} maxLength={12} placeholder="e.g. ABC123" onChange={event => { reset(); setRego(event.target.value.toUpperCase()); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void lookup(); } }} />
      </label>
      <label className="text-xs font-semibold">Registration state
        <select className="input-field mt-1" value={state} onChange={event => { reset(); setState(event.target.value as RegistrationState); }}>
          <option value="">Select state</option>{states.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <button type="button" onClick={lookup} disabled={!valid || disabled || busy} className="rounded-xl bg-[#E11F26] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Looking up…' : failed ? 'Retry Rego Lookup' : 'Look Up Rego'}</button>
    </div>
    {message && <p role={failed ? 'alert' : 'status'} aria-live="polite" className={`text-xs ${failed ? 'text-red-700' : 'text-slate-600'}`}>{message}</p>}
  </div>;
}
