/** The AI check of whether an evidence photo shows what its rule asked for. */
export interface PhotoRelevance {
  category: 'matches' | 'wrong_view' | 'not_vehicle_related' | 'unreadable' | 'cannot_tell';
  matches?: boolean;
  flagged?: boolean;
  reason?: string;
}

type WithRelevance = { relevance?: PhotoRelevance; aiAnalysis?: { relevance?: PhotoRelevance } | null };

/** The server's verdict saved at upload, or the app's verdict saved with the AI review. */
export function photoRelevance(item: WithRelevance | undefined): PhotoRelevance | undefined {
  return item?.relevance || item?.aiAnalysis?.relevance || undefined;
}

/**
 * A photo needs a reviewer's eye when it is clearly the wrong view, unrelated to the vehicle,
 * blank, or too dark or blurred to use. "cannot_tell" never marks a photo.
 */
export function needsPhotoReview(item: WithRelevance | undefined): boolean {
  const verdict = photoRelevance(item);
  return !!verdict && (!!verdict.flagged || verdict.category === 'unreadable');
}

export function photoReviewLabel(item: WithRelevance | undefined): string {
  const verdict = photoRelevance(item);
  if (!verdict) return '';
  if (verdict.category === 'unreadable') return 'Hard to read';
  if (verdict.category === 'wrong_view') return 'Wrong view';
  if (verdict.category === 'not_vehicle_related') return 'Not vehicle related';
  return '';
}

export function countPhotosNeedingReview(items: WithRelevance[] | undefined): number {
  return (items || []).filter(needsPhotoReview).length;
}
