import type { PhotoRelevance } from './photo-relevance';
export type UserRole = 'ADMIN' | 'CLERK' | 'TECHNICIAN';

export type CaseStatus =
  | 'Draft'
  | 'Uploading'
  | 'Awaiting Review'
  | 'Flagged'
  | 'Submitted'
  | 'Closed'
  | 'Withdrawn';

export type PowertrainType = 'EV' | 'Hybrid' | 'PHEV' | 'ICE';

export type RepairStage = 'Pre-repair only' | 'During repair' | 'Repair complete';

export type FaultCategory =
  | 'Oil leaks or seepage'
  | 'ECU or sensor internal faults'
  | 'Software updates or program refreshes'
  | 'Battery and high-voltage (HV) components'
  | 'Charging system faults'
  | 'Powertrain, chassis or body component faults'
  | 'General / other (Tier 1 only)'
  | 'Engine / Performance'
  | 'Leaks / Fluids / Exhaust'
  | 'Transmission / Driveline / 4WD'
  | 'Brakes'
  | 'Steering / Suspension / Wheels & Tyres'
  | 'Body / Exterior / Interior'
  | 'Electrical / Battery / Charging'
  | 'A/C / Heating / Ventilation'
  | 'Safety / Security / Lighting'
  | 'Accessories / Controls / Other';

export interface TechnicianNotesThreeCs {
  concern?: string;
  cause?: string;
  correction?: string;
}

export type FlagReasonCode =
  | 'MISSING_SHOT'
  | 'UNREADABLE_VIN'
  | 'WRONG_ANGLE'
  | 'NO_SERIAL'
  | 'NO_DTC'
  | 'VIDEO_TOO_SHORT'
  | 'POOR_LIGHTING_BLUR'
  | 'INCORRECT_MEDIA_TYPE'
  | 'OTHER';

export type MediaType = 'image' | 'video' | 'document' | 'audio';

export interface UserProfile {
  username?: string;
  id: string;
  name: string;
  email: string;
  role: UserRole;
  defaultSiteId: string;
  authorizedSiteIds: string[];
}

export interface Site {
  id: string;
  code?: string;
  name: string;
  location: string;
  roPrefix: string;
  authorizedBrandIds: string[];
  isActive: boolean;
  latitude?: number;
  longitude?: number;
  geofenceRadiusMeters?: number;
  geofenceEnabled?: boolean;
}

export interface Brand {
  id: string;
  code?: string;
  name: string;
  description: string;
  seedChecklistReference: string;
  activeBrandPackId: string;
  isActive: boolean;
}

export interface BrandPackRule {
  id: string;
  ruleKey: string;
  name: string;
  description: string;
  mediaType: MediaType;
  tier: number;
  isMandatory: boolean;
  namingConvention: string;
  guidanceText?: string;
  exampleImageUrl?: string;
  faultCategorySpecific?: string[];
}

export interface BrandPack {
  id: string;
  brandId: string;
  brandName?: string;
  name: string;
  description?: string;
  version: number;
  status?: 'Active' | 'Draft' | 'Deprecated' | string;
  isPublished: boolean;
  publishedAt?: string;
  rules: BrandPackRule[];
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceItem {
  aiAnalysis?: {
    model: string;
    analyzedAt: string;
    original: Record<string, string>;
    reviews: { values: Record<string, string>; editedBy: string; editedAt: string }[];
    relevance?: PhotoRelevance;
  };
  /** Photo relevance verdict saved by the server check at upload. */
  relevance?: PhotoRelevance;
  id: string;
  ruleKey: string;
  name: string;
  mediaType: MediaType;
  originalFileName: string;
  oemFileName: string;
  storageUrl: string;
  thumbnailUrl?: string;
  ocrExtractedText?: string;
  ocrConfidence?: number;
  qualityStatus: 'PASS' | 'WARN_BLUR' | 'WARN_EXPOSURE' | 'FAIL';
  capturedAt: string;
  capturedBy: string;
  isVerifiedByClerk?: boolean;
}

export interface VoiceNote {
  id: string;
  pinnedToEvidenceKey?: string;
  transcript: string;
  originalAudioUrl?: string;
  durationSeconds: number;
  recordedBy: string;
  recordedAt: string;
  isEdited?: boolean;
}

export interface FlagItem {
  id: string;
  evidenceRuleKey: string;
  reasonCode: FlagReasonCode;
  instruction: string;
  flaggedBy: string;
  flaggedAt: string;
  resolved: boolean;
  resolvedAt?: string;
  technicianReply?: string;
  technicianNote?: string;
}

export interface ChecklistItem {
  ruleKey: string;
  name: string;
  category: 'Tier 1' | 'Tier 2' | 'Conditional';
  instruction: string;
  mediaType: MediaType;
  isMandatory: boolean;
  namingTemplate: string;
  isComplete: boolean;
  capturedItem?: EvidenceItem | null;
  activeFlag?: FlagItem | null;
}

export interface ChecklistSummary {
  totalRules: number;
  totalMandatory: number;
  completedMandatory: number;
  missingMandatoryKeys: string[];
  hasUnresolvedFlags: boolean;
  isReadyToSubmit: boolean;
}

export interface WarrantyCase {
  id: string;
  siteId: string;
  siteName: string;
  brandId: string;
  brandName: string;
  brandPackId: string;
  brandPackVersion: number;
  roNumber: string;
  claimNumber?: string;
  submissionType?: 'CLAIM' | 'PWA';
  concernType?: 'VISUAL' | 'OPERATIONAL' | 'BOTH';
  causalPartNumber?: string;
  status: CaseStatus;
  technicianId: string;
  technicianName: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;

  // Nested vehicle structure
  vehicle?: {
    vin: string;
    odometer: number;
    make: string;
    model: string;
    year: number;
    powertrain: PowertrainType;
  };
  // Flat vehicle properties
  vin?: string;
  odometer?: number;
  make?: string;
  model?: string;
  year?: number;
  powertrain?: PowertrainType;

  // Nested concern structure
  concern?: {
    title: string;
    faultCategory: FaultCategory;
    partReplaced: boolean;
    noiseFault: boolean;
    diagnosticsAvailable: boolean;
    repairStage: RepairStage;
  };
  // Flat concern properties
  concernTitle?: string;
  faultCategory?: FaultCategory;
  partReplaced?: boolean;
  noiseFault?: boolean;
  diagnosticsAvailable?: boolean;
  repairStage?: RepairStage;

  // Evidence & lists
  evidence?: EvidenceItem[];
  evidenceItems?: EvidenceItem[];
  voiceNotes?: VoiceNote[];
  flags?: FlagItem[];
  flagHistory?: FlagItem[];
  clerkNotes?: string[];
  technicianNotes?: TechnicianNotesThreeCs;
  checklist?: ChecklistItem[];
  checklistSummary?: ChecklistSummary;
}

export interface DashboardKPIs {
  totalCasesOpened: number;
  submittedSameDayPercent: number;
  activeFlaggedCases: number;
  avgWorkshopToSubmittedHours: number;
  activeRooftopsCount: number;
  activeBrandsCount: number;
}

export interface FlagReasonStat {
  reasonCode: FlagReasonCode;
  label: string;
  count: number;
  percent: number;
  percentage?: number;
}

export interface SitePerformance {
  siteId: string;
  siteName: string;
  roPrefix: string;
  totalCases: number;
  firstTimePassRate: number;
  avgHoursToSubmit: number;
  flaggedCount: number;
}

export interface SubmissionPackResponse {
  caseId: string;
  roNumber: string;
  claimNumber?: string;
  submissionType?: 'CLAIM' | 'PWA';
  concernType?: 'VISUAL' | 'OPERATIONAL' | 'BOTH';
  causalPartNumber?: string;
  brandName: string;
  siteName: string;
  generatedAt: string;
  summaryPdfUrl?: string;
  pdfSummaryDownloadUrl?: string;
  zipPackageUrl?: string;
  zipDownloadUrl?: string;
  zipFileName?: string;
  fileManifest?: {
    ruleKey: string;
    mediaType: string;
    originalName: string;
    standardizedName: string;
    storageUrl: string;
    ocrVerified: boolean;
    sizeBytes: number;
  }[];
  includedFiles?: {
    ruleKey?: string;
    mediaType?: string;
    originalName?: string;
    standardizedName?: string;
    storageUrl?: string;
    ocrVerified?: boolean;
    sizeBytes?: number;
    filename?: string;
    category?: string;
    evidenceRuleName?: string;
  }[];
}

export type RegistrationState = 'ACT' | 'NSW' | 'NT' | 'QLD' | 'SA' | 'TAS' | 'VIC' | 'WA';
export interface DecodedRegoVehicle {
  rego: string;
  state: RegistrationState;
  vin?: string;
  make: string;
  model: string;
  year: number | null;
  powertrain?: PowertrainType;
  provider: string;
  requiresManualConfirm: boolean;
}

export interface DecodedVehicle {
  vin: string;
  make: string;
  model: string;
  year: number;
  powertrain: PowertrainType;
  provider: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface LoanAgreementCustomer {
  name: string;
  dob: string;
  mobile: string;
  email: string;
  residentialAddress: string;
  licenceNumber: string;
  licenceState: string;
  licenceExpiry: string;
  licenceClass?: string;
  licencePhotoUrl?: string;
  licenceSighted: boolean;
}

export interface LoanAgreementVehicle {
  vin: string;
  rego: string;
  make: string;
  model: string;
  year: number;
  colour?: string;
  stockNumber?: string;
}

export interface LoanAgreementPhotos {
  front?: string;
  rear?: string;
  driverSide?: string;
  passengerSide?: string;
  odometerDash?: string;
}

export interface LoanAgreementOutbound {
  odometerOut: number;
  fuelLevelOutPercent: number;
  damageNotes?: string;
  photos?: LoanAgreementPhotos;
  issuedAt: string;
  issuedByStaffId: string;
  issuedByStaffName: string;
}

export interface LoanAgreementInbound {
  odometerIn?: number;
  fuelLevelInPercent?: number;
  returnDamageNotes?: string;
  photos?: LoanAgreementPhotos;
  returnedAt?: string;
  receivedByStaffId?: string;
  receivedByStaffName?: string;
  totalKmTravelled?: number;
  allowableKm?: number;
  excessKm?: number;
  excessKmChargeAmount?: number;
  hasDamageIncident?: boolean;
  applicableExcessBand?: string;
  applicableExcessAmount?: number;
  fuelShortagePercent?: number;
  fuelChargeAmount?: number;
  damageChargeAmount?: number;
  cleaningFeeAmount?: number;
  totalChargesDue?: number;
  securityDepositHeld?: number;
  depositRefundAmount?: number;
  netAmountDue?: number;
}

export interface LoanAgreementSignatures {
  borrowerSignatureDataUrl: string;
  borrowerSignedAt: string;
  readAndAgreed: boolean;
  electronicConsent: boolean;
  privacyNoticeAcknowledged: boolean;
  marketingConsent?: boolean;
  staffSignatureDataUrl?: string;
  staffSignedAt?: string;
}

export type LoanAgreementStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'DUE_SOON'
  | 'OVERDUE'
  | 'RETURNED'
  | 'DISPUTED';

export interface LoanReservation {
  id: string;
  siteId: string;
  loanerNumber: number;
  loanerName: string;
  customerName: string;
  customerMobile: string;
  startAt: string;
  endAt: string;
  status: 'RESERVED' | 'ISSUED' | 'CANCELLED' | 'RETURNED';
  agreementId?: string;
  rego?: string;
}

export type ReserveLoanerInput = Pick<LoanReservation,
  'siteId' | 'loanerNumber' | 'customerName' | 'customerMobile' | 'startAt' | 'endAt'> & { rego: string };

export interface LoanAgreement {
  id: string;
  agreementNumber: string;
  siteId: string;
  siteName: string;
  roNumber?: string;
  purpose: 'SERVICE_LOANER' | 'TEST_DRIVE' | 'COURTESY_LOAN' | 'DEMO';
  status: LoanAgreementStatus;
  customer: LoanAgreementCustomer;
  vehicle: LoanAgreementVehicle;
  loanStartDateTime: string;
  dueBackDateTime: string;
  dailyKmCap: number;
  excessKmRate: number;
  basicInsuranceExcess: number;
  securityDepositHeld?: number;
  depositPaymentMethod?: string;
  outbound: LoanAgreementOutbound;
  inbound?: LoanAgreementInbound;
  signatures?: LoanAgreementSignatures;
  pdfStorageUrl?: string;
  pdfSha256Hash?: string;
  templateVersion: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoanAgreementKpis {
  totalCars?: number;
  available: number;
  outNow: number;
  activeLoans?: number;
  activeTestDrives?: number;
  dueSoon: number;
  overdue: number;
}


export type HoistStatus = 'OPERATIONAL' | 'FAULT_IDENTIFIED' | 'OUT_OF_SERVICE';
export type HoistFacilityId =
  | 'hyundai_chery' | 'byd_kia' | 'southland' | 'dandenong_gwm' | 'dandenong_nissan'
  | 'cranbourne_hyundai' | 'cranbourne_multi' | 'frankston_chery' | 'general';
export type HoistFacility = HoistFacilityId | 'all';
export type InspectionStatus = 'PASS' | 'FAULT_IDENTIFIED' | 'TAGGED_OUT';
export type ChecklistItemStatus = 'PASS' | 'FAULT' | 'NA';
export type FaultSeverity = 'NONE' | 'MINOR' | 'MODERATE' | 'CRITICAL';

export interface Hoist {
  id: string;
  hoistNumber: number;
  name: string;
  facility: HoistFacilityId;
  facilityName: string;
  siteId: string;
  /** Every site sharing this workshop (e.g. all four Southland rooftops). */
  siteIds?: string[];
  /** Empty until a site records it; screens hide empty details instead of showing a placeholder. */
  brand: string;
  capacityKg: number | null;
  type: string;
  status: HoistStatus;
  lastInspectionDate?: string;
  lastInspectionStatus?: InspectionStatus;
  lastInspectedBy?: string;
  lastInspectedByName?: string;
  activeFaultNotes?: string;
  lockoutTagoutActive: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface HoistChecklistItem {
  itemId: string;
  title: string;
  status: ChecklistItemStatus;
  notes?: string;
  photoUrl?: string;
}

export interface HoistInspection {
  id: string;
  hoistId: string;
  hoistNumber: number;
  facility: HoistFacilityId;
  siteId: string;
  inspectorId: string;
  inspectorName: string;
  inspectorRole: string;
  shiftDate: string;
  shiftType: 'MORNING' | 'AFTERNOON' | 'NIGHT' | 'DAILY';
  status: InspectionStatus;
  checklistItems: HoistChecklistItem[];
  faultNotes?: string;
  faultSeverity: FaultSeverity;
  photos: string[];
  lockoutTagoutApplied: boolean;
  correctiveActionRequired: boolean;
  managerNotes?: string;
  signedAt: string;
  createdAt?: string;
}

export interface HoistSummary {
  totalHoists: number;
  inspectedToday: number;
  pendingToday: number;
  operational: number;
  faultIdentified: number;
  outOfService: number;
  todayDate: string;
}
export interface WarrantyBulletin {
  id: string;
  brandId: string;
  title: string;
  bulletinNumber: string;
  issueDate: string;
  effectiveDate: string;
  status: 'DRAFT' | 'PUBLISHED';
}
