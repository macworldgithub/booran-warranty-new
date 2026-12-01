export const TDL_DATASETS = [
  ['history', 'Loan history'], ['fleet', 'All loan vehicles'], ['recent', 'Recent-use fleet (120 days)'],
  ['out', 'Cars out at export'], ['bookings', 'Future bookings at export'],
] as const;
export type TdlKind = typeof TDL_DATASETS[number][0];
export interface TdlPage {
  kind: TdlKind; total: number; page: number; pages: number; columns: string[];
  sourceAsOf: string | null; importedAt: string | null; sourceTotal?: number; unmapped?: number;
  items: { id: string; siteId: string; data: Record<string, string> }[];
}
export interface TdlPreview {
  kind: TdlKind; count: number; departments: { name: string; count: number; siteId: string }[];
  sites: { id: string; name: string }[];
}
