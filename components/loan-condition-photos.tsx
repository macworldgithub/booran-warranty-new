'use client';

import { resolveMediaUrl } from '@/lib/api';
import { LOAN_PHOTO_SLOTS } from '@/lib/loan-handover';
import type { LoanAgreement } from '@/lib/types';

// Only stored files and inline images can be shown; anything else (such as a
// phone-local link saved by an old app version) has no image to load.
const SHOWABLE = /^(\/uploads\/|https?:\/\/|data:image\/)/i;

type Photo = { label: string; url: string };

function collect(photos: LoanAgreement['outbound']['photos'] | undefined): Photo[] {
  return LOAN_PHOTO_SLOTS.flatMap(slot => {
    const url = photos?.[slot.key];
    return url && SHOWABLE.test(url) ? [{ label: slot.label, url }] : [];
  });
}

function Group({ title, photos }: { title: string; photos: Photo[] }) {
  if (!photos.length) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold text-slate-500 mb-2">{title}</p>
      <div className="flex flex-wrap gap-3">
        {photos.map(photo => (
          <a key={photo.label} href={resolveMediaUrl(photo.url)} target="_blank" rel="noreferrer" className="group block w-28">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={resolveMediaUrl(photo.url)} alt={`${title}: ${photo.label}`} loading="lazy"
              className="h-20 w-28 rounded-lg border border-slate-200 object-cover group-hover:opacity-90" />
            <span className="mt-1 block text-center text-[11px] text-slate-600">{photo.label}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

/** Condition photos recorded when a loaner was issued and returned, plus the driver licence photo. */
export function LoanConditionPhotos({ agreement }: { agreement: LoanAgreement }) {
  const licence = agreement.customer?.licencePhotoUrl;
  const out = collect(agreement.outbound?.photos);
  const back = collect(agreement.inbound?.photos);
  const licencePhotos: Photo[] = licence && SHOWABLE.test(licence) ? [{ label: 'Licence', url: licence }] : [];
  const none = !out.length && !back.length && !licencePhotos.length;
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
      <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Condition Photos</h4>
      {none ? <p className="text-xs text-slate-500">No photos were recorded for this agreement.</p> : (
        <div className="space-y-4">
          <Group title="Departure" photos={out} />
          <Group title="Return" photos={back} />
          <Group title="Driver licence" photos={licencePhotos} />
        </div>
      )}
    </div>
  );
}
