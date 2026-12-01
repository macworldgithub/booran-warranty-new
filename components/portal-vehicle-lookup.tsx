'use client';

import { useState } from 'react';
import { RegoVinLookup } from './rego-vin-lookup';
import type { DecodedRegoVehicle } from '../lib/types';

/** Available in the review queue to clerks and admins as well as technicians. */
export function PortalVehicleLookup() {
  const [vehicle, setVehicle] = useState<DecodedRegoVehicle>();
  const [busy, setBusy] = useState(false);
  return <details className="rounded-2xl border border-slate-200 bg-white p-4">
    <summary className="cursor-pointer text-sm font-bold text-slate-900">Find VIN from Rego</summary>
    <div className="mt-4 space-y-3">
      <RegoVinLookup resetKey={vehicle?.vin || ''} onClear={() => setVehicle(undefined)} onFound={setVehicle} onBusyChange={setBusy} />
      <label className="block text-xs font-semibold">Lookup VIN
        <input className="input-field mt-1 font-mono" readOnly value={vehicle?.vin || ''} placeholder="VIN appears here after lookup" />
      </label>
      {vehicle && !busy && <p className="text-xs text-slate-600">{[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ')} — confirm the VIN against the vehicle.</p>}
    </div>
  </details>;
}
