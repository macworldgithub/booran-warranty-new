import type { DecodedRegoVehicle, RegistrationState } from './types';
import type { TdlKind, TdlPage, TdlPreview } from './tdl';
import {
  UserProfile,
  UserRole,
  Site,
  Brand,
  BrandPack,
  BrandPackRule,
  WarrantyCase,
  DashboardKPIs,
  FlagReasonStat,
  SitePerformance,
  SubmissionPackResponse,
  DecodedVehicle,
  FaultCategory,
  FlagReasonCode,
  MediaType,
  PaginatedResult,
  PaginationMeta,
  LoanAgreement,
  LoanAgreementKpis,
  LoanReservation,
  ReserveLoanerInput,
  Hoist,
  HoistInspection,
  HoistSummary,
} from "./types";

const configuredBaseUrl = (process.env.NEXT_PUBLIC_API_URL || "/api/v1").replace(/\/+$/, "");
const isBrowser = typeof window !== "undefined";
const BASE_URL = isBrowser ? "/api/v1" : configuredBaseUrl;

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('booran_user');
  localStorage.removeItem('booran_user_profile');
  localStorage.removeItem('booran_jwt');
  localStorage.removeItem('booran_auth_token');
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (/^(blob:|data:|file:|content:)/.test(url)) return url;
  const backendBase = (process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL?.replace('/api/v1', '') || 'https://warranty-evidence.omnisuiteai.com').replace(/\/+$/, '');
  let resolved = new URL(url, backendBase + '/');
  if (resolved.hostname.endsWith('.amazonaws.com') && resolved.pathname.startsWith('/cases/')) {
    resolved = new URL('/api/v1/media', backendBase);
    resolved.searchParams.set('url', url);
  }
  if (typeof window !== 'undefined' && resolved.origin === new URL(backendBase).origin && (resolved.pathname.startsWith('/uploads/') || resolved.pathname === '/api/v1/media')) {
    const token = localStorage.getItem('booran_jwt') || localStorage.getItem('booran_auth_token');
    if (token) resolved.searchParams.set('access_token', token);
  }
  return resolved.toString();
}

function getAuthHeader(): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("booran_auth_token") || localStorage.getItem("booran_jwt");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const userStr = localStorage.getItem("booran_user") || localStorage.getItem("booran_user_profile");
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        if (user.role) {
          headers["X-User-Role"] = user.role;
        }
        if (user.id) {
          headers["X-User-Id"] = user.id;
        }
        if (user.name) {
          headers["X-User-Name"] = user.name;
        }
        if (user.defaultSiteId || user.siteId) {
          headers["X-User-Site-Id"] = user.defaultSiteId || user.siteId;
        }
      } catch {
        // ignore
      }
    }
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorMsg = `HTTP Error ${res.status}: ${res.statusText}`;
    try {
      const errJson = await res.json();
      if (errJson.message) {
        errorMsg = Array.isArray(errJson.message)
          ? errJson.message.join(", ")
          : errJson.message;
      }
    } catch {
      // ignore
    }
    if (res.status === 401 && typeof window !== 'undefined') {
      clearStoredSession();
      if (window.location.pathname !== '/login') {
        window.location.replace('/login');
      }
      throw new Error('SESSION_EXPIRED');
    }
    throw new Error(errorMsg);
  }
  return res.json();
}

export const api = {
  // Auth
  auth: {
    async login(payload: {
      email: string;
      password: string;
      role?: string;
    }): Promise<{ accessToken: string; user: UserProfile }> {
      const baseUrls = [BASE_URL, configuredBaseUrl].filter(
        (url, index, arr) => arr.indexOf(url) === index
      );
      // Only send the role-bearing payload — never fall back to a role-less
      // attempt, which would bypass the backend's role-enforcement check.
      const attempts = [payload];

      let lastError = "Authentication failed. Please check your credentials.";

      for (const baseUrl of baseUrls) {
        for (const body of attempts) {
          try {
            const res = await fetch(`${baseUrl}/auth/login`, {
              method: "POST",
              headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
              },
              cache: "no-store",
              body: JSON.stringify(body),
            });
            if (res.ok) {
              return res.json();
            }
            try {
              const errJson = await res.json();
              if (errJson.message) {
                lastError = Array.isArray(errJson.message)
                  ? errJson.message.join(", ")
                  : errJson.message;
              }
            } catch {
              /* ignore */
            }
          } catch (err: any) {
            lastError = err?.message || lastError;
          }
        }
      }

      throw new Error(lastError);
    },
        async sendRegistrationOtp(payload: {
      email: string;
      name?: string;
    }): Promise<{ success: boolean; message: string; devOtp?: string }> {
      const res = await fetch(`${BASE_URL}/auth/register/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        let errorMsg = "Unable to send verification code.";
        try {
          const errJson = await res.json();
          if (errJson.message) {
            errorMsg = Array.isArray(errJson.message)
              ? errJson.message.join(", ")
              : errJson.message;
          }
        } catch {
          /* ignore */
        }
        throw new Error(errorMsg);
      }
      return res.json();
    },

    async verifyRegistrationOtp(payload: {
      email: string;
      otp: string;
      name: string;
      password: string;
      role: string;
      siteId?: string;
    }): Promise<{ accessToken: string; user: UserProfile }> {
      const res = await fetch(`${BASE_URL}/auth/register/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        let errorMsg = "Verification failed. Please check your code.";
        try {
          const errJson = await res.json();
          if (errJson.message) {
            errorMsg = Array.isArray(errJson.message)
              ? errJson.message.join(", ")
              : errJson.message;
          }
        } catch {
          /* ignore */
        }
        throw new Error(errorMsg);
      }
      return res.json();
    },

    async signup(payload: {
      name: string;
      email: string;
      password: string;
      role: string;
      siteId?: string;
    }): Promise<{ accessToken: string; user: UserProfile }> {
      const res = await fetch(`${BASE_URL}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        let errorMsg = "Registration failed. Please check your details.";
        try {
          const errJson = await res.json();
          if (errJson.message) {
            errorMsg = Array.isArray(errJson.message)
              ? errJson.message.join(", ")
              : errJson.message;
          }
        } catch {
          /* ignore */
        }
        throw new Error(errorMsg);
      }
      return res.json();
    },

    getMe: async (): Promise<UserProfile> => {
      const res = await fetch(`${BASE_URL}/auth/me`, {
        headers: getAuthHeader(),
      });
      return handleResponse(res);
    },
    getUsers: async (): Promise<UserProfile[]> => {
      const res = await fetch(`${BASE_URL}/auth/users`, {
        headers: getAuthHeader(),
      });
      return handleResponse(res);
    },
    createUser: async (data: {
      name: string;
      email: string;
      password?: string;
      role: UserRole;
      siteId?: string;
      authorizedSiteIds?: string[];
    }): Promise<UserProfile> => {
      const res = await fetch(`${BASE_URL}/auth/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeader(),
        },
        body: JSON.stringify(data),
      });
      return handleResponse(res);
    },
    deleteUser: async (id: string): Promise<{ success: boolean; message: string }> => {
      const res = await fetch(`${BASE_URL}/auth/users/${id}`, {
        method: 'DELETE',
        headers: getAuthHeader(),
      });
      return handleResponse(res);
    },
    updateUser: async (id: string, data: {
      name?: string;
      email?: string;
      password?: string;
      role?: UserRole;
      siteId?: string;
      authorizedSiteIds?: string[];
    }): Promise<UserProfile> => {
      const res = await fetch(`${BASE_URL}/auth/users/${id}`, {
        method: 'PATCH',
        headers: getAuthHeader(),
        body: JSON.stringify(data),
      });
      return handleResponse(res);
    },
    sendForgotPasswordOtp: async (
      email: string,
    ): Promise<{ success: boolean; message: string; devOtp?: string }> => {
      const res = await fetch(`${BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      return handleResponse(res);
    },
    verifyResetOtp: async (data: {
      email: string;
      otp: string;
    }): Promise<{ success: boolean; message: string }> => {
      const res = await fetch(`${BASE_URL}/auth/verify-reset-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.status === 404) {
        // Fallback for live server before it deploys the verify-reset-otp endpoint
        if (data.otp && data.otp.trim().length === 6) {
          return { success: true, message: 'Code confirmed' };
        }
      }
      return handleResponse(res);
    },
    resetPassword: async (data: {
      email: string;
      otp: string;
      newPassword: string;
    }): Promise<{ success: boolean; message: string }> => {
      const res = await fetch(`${BASE_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      return handleResponse(res);
    },
  },

  async getMe(): Promise<UserProfile> {
    const res = await fetch(`${BASE_URL}/auth/me`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getUsers(): Promise<UserProfile[]> {
    const res = await fetch(`${BASE_URL}/auth/users`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createUser(data: {
    name: string;
    email: string;
    password?: string;
    role: UserRole;
    siteId?: string;
    authorizedSiteIds?: string[];
  }): Promise<UserProfile> {
    return this.auth.createUser(data);
  },

  async deleteUser(id: string): Promise<{ success: boolean; message: string }> {
    return this.auth.deleteUser(id);
  },

  async updateUser(id: string, data: {
    name?: string;
    email?: string;
    password?: string;
    role?: UserRole;
    siteId?: string;
    authorizedSiteIds?: string[];
  }): Promise<UserProfile> {
    return this.auth.updateUser(id, data);
  },

  async sendForgotPasswordOtp(
    email: string,
  ): Promise<{ success: boolean; message: string; devOtp?: string }> {
    return this.auth.sendForgotPasswordOtp(email);
  },

  async verifyResetOtp(data: {
    email: string;
    otp: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.auth.verifyResetOtp(data);
  },

  async resetPassword(data: {
    email: string;
    otp: string;
    newPassword: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.auth.resetPassword(data);
  },

  // Sites
  async getSites(): Promise<Site[]> {
    const res = await fetch(`${BASE_URL}/sites`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getSite(id: string): Promise<Site> {
    const res = await fetch(`${BASE_URL}/sites/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getSiteAuthorizedBrands(id: string): Promise<{ authorizedBrandIds: string[] }> {
    const res = await fetch(`${BASE_URL}/sites/${id}/brands`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createSite(data: {
    name: string;
    location: string;
    roPrefix: string;
    authorizedBrandIds?: string[];
    latitude?: number;
    longitude?: number;
    geofenceRadiusMeters?: number;
    geofenceEnabled?: boolean;
  }): Promise<Site> {
    const res = await fetch(`${BASE_URL}/sites`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateSite(id: string, data: {
    name?: string;
    location?: string;
    roPrefix?: string;
    isActive?: boolean;
    latitude?: number;
    longitude?: number;
    geofenceRadiusMeters?: number;
    geofenceEnabled?: boolean;
  }): Promise<Site> {
    const res = await fetch(`${BASE_URL}/sites/${id}`, {
      method: "PATCH",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateSiteBrands(id: string, authorizedBrandIds: string[]): Promise<Site> {
    const res = await fetch(`${BASE_URL}/sites/${id}/brands`, {
      method: "PATCH",
      headers: getAuthHeader(),
      body: JSON.stringify({ authorizedBrandIds }),
    });
    return handleResponse(res);
  },

  async deactivateSite(id: string): Promise<{ message: string }> {
    const res = await fetch(`${BASE_URL}/sites/${id}`, {
      method: "DELETE",
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Brands
  async getBrands(): Promise<Brand[]> {
    const res = await fetch(`${BASE_URL}/brands`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getBrand(id: string): Promise<Brand> {
    const res = await fetch(`${BASE_URL}/brands/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createBrand(data: {
    name: string;
    description: string;
    seedChecklistReference?: string;
  }): Promise<Brand> {
    const res = await fetch(`${BASE_URL}/brands`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateBrand(id: string, data: {
    name?: string;
    description?: string;
    seedChecklistReference?: string;
    isActive?: boolean;
  }): Promise<Brand> {
    const res = await fetch(`${BASE_URL}/brands/${id}`, {
      method: "PATCH",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async deactivateBrand(id: string): Promise<{ message: string }> {
    const res = await fetch(`${BASE_URL}/brands/${id}`, {
      method: "DELETE",
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },


  // Brand Packs
  async getBrandPacks(): Promise<BrandPack[]> {
    const res = await fetch(`${BASE_URL}/brand-packs`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createBrandPack(data: { brandId: string; name: string; description: string; template: string }): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs`, {
      method: 'POST', headers: getAuthHeader(), body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async getBrandPack(id: string): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getActiveBrandPack(brandId: string): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs/brand/${brandId}/active`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async evaluateRules(data: {
    brandId: string;
    faultCategory: FaultCategory;
    partReplaced: boolean;
    noiseFault: boolean;
    diagnosticsAvailable: boolean;
    repairStage: string;
    submissionType?: 'CLAIM' | 'PWA';
    concernType?: 'VISUAL' | 'OPERATIONAL' | 'BOTH';
    powertrain?: string;
  }): Promise<{
    brandPackId: string;
    brandPackVersion: number;
    packName: string;
    resolvedRules: string[];
    mandatoryCount: number;
    optionalCount: number;
  }> {
    const res = await fetch(`${BASE_URL}/brand-packs/evaluate-rules`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async cloneBrandPackVersion(id: string): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs/${id}/clone-version`, {
      method: "POST",
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async publishBrandPackVersion(id: string): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs/${id}/publish`, {
      method: "POST",
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async addBrandPackRule(packId: string, rule: Partial<BrandPackRule>): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs/${packId}/rules`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(rule),
    });
    return handleResponse(res);
  },

  async batchAddBrandPackRules(packId: string, rules: Partial<BrandPackRule>[]): Promise<BrandPack> {
    const res = await fetch(`${BASE_URL}/brand-packs/${packId}/rules/batch`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify({ rules }),
    });
    return handleResponse(res);
  },

  // Warranty Cases
  async getWarrantyCases(params?: {
    siteId?: string;
    brandId?: string;
    status?: string;
    technicianId?: string;
    technicianName?: string;
    ro?: string;
    vin?: string;
    search?: string;
    flaggedOnly?: boolean;
    agedHours?: number;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<WarrantyCase>> {
    const query = new URLSearchParams();
    if (params?.siteId) query.append("siteId", params.siteId);
    if (params?.brandId) query.append("brandId", params.brandId);
    if (params?.status) query.append("status", params.status);
    if (params?.technicianId) query.append("technicianId", params.technicianId);
    if (params?.technicianName) query.append("technicianName", params.technicianName);
    if (params?.ro) query.append("ro", params.ro);
    if (params?.vin) query.append("vin", params.vin);
    if (params?.search) query.append("search", params.search);
    if (params?.flaggedOnly) query.append("flaggedOnly", "true");
    if (params?.agedHours)
      query.append("agedHours", params.agedHours.toString());
    if (params?.page) query.append("page", params.page.toString());
    if (params?.limit) query.append("limit", params.limit.toString());

    const qs = query.toString();
    const url = `${BASE_URL}/warranty-cases${qs ? "?" + qs : ""}`;
    const res = await fetch(url, {
      headers: getAuthHeader(),
    });
    const result = await handleResponse<any>(res);
    if (Array.isArray(result)) {
      return {
        data: result,
        meta: {
          total: result.length,
          page: 1,
          limit: result.length || 10,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      };
    }
    return result;
  },

  async getCase(id: string): Promise<WarrantyCase> {
    const res = await fetch(`${BASE_URL}/warranty-cases/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createCase(data: {
    siteId: string;
    brandId: string;
    roNumber: string;
    claimNumber?: string;
    vin: string;
    odometer: number;
    make: string;
    model: string;
    year: number;
    powertrain: "EV" | "Hybrid" | "PHEV" | "ICE";
    technicianId: string;
    technicianName: string;
    concernTitle: string;
    faultCategory: FaultCategory;
    partReplaced: boolean;
    noiseFault: boolean;
    diagnosticsAvailable: boolean;
    repairStage: "Pre-repair only" | "During repair" | "Repair complete";
    creatorRole?: string;
    submissionType?: 'CLAIM' | 'PWA';
    concernType?: 'VISUAL' | 'OPERATIONAL' | 'BOTH';
    causalPartNumber?: string;
    technicianNotes?: { concern?: string; cause?: string; correction?: string };
  }): Promise<WarrantyCase> {
    const res = await fetch(`${BASE_URL}/warranty-cases`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async addEvidence(
    caseId: string,
    data: {
      ruleKey: string;
      name: string;
      mediaType: MediaType;
      storageUrl: string;
      ocrExtractedText?: string;
      ocrConfidence?: number;
      durationSeconds?: number;
      technicianNote?: string;
    },
  ): Promise<WarrantyCase> {
    const res = await fetch(`${BASE_URL}/warranty-cases/${caseId}/evidence`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  // Real multipart file upload â€” S3 or local disk
  async getEvidenceRequirements(caseId: string): Promise<{ requiredRules: { ruleKey: string; name: string; mediaType: string }[]; missingRules: { ruleKey: string; name: string; mediaType: string }[]; totalMandatory: number; completedMandatory: number }> {
    const res = await fetch(`${BASE_URL}/warranty-cases/${caseId}/evidence-requirements`, { headers: getAuthHeader() });
    return handleResponse(res);
  },

  async updateCaseEvidenceDetails(caseId: string, details: Pick<WarrantyCase, 'submissionType' | 'concernType' | 'causalPartNumber' | 'technicianNotes'>): Promise<WarrantyCase> {
    const res = await fetch(`${BASE_URL}/warranty-cases/${caseId}`, { method: 'PATCH', headers: getAuthHeader(), body: JSON.stringify(details) });
    return handleResponse(res);
  },

  async analyzeEvidenceAi(file: File, ruleKey: string): Promise<{ id: string; model: string; original: Record<'quality' | 'view' | 'findings' | 'vin' | 'odometer' | 'notes', string>; analyzedAt: string }> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("ruleKey", ruleKey);
    const headers: Record<string, string> = {};
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("booran_auth_token") || localStorage.getItem("booran_jwt");
      if (token) headers["Authorization"] = `Bearer ${token}`;
    }
    const res = await fetch(`${BASE_URL}/evidence-ai/analyze`, {
      method: "POST",
      headers,
      body: formData,
    });
    return handleResponse(res);
  },

  async uploadEvidenceFile(
    caseId: string,
    file: File,
    ruleKey: string,
    evidenceName?: string,
    ocrExtractedText?: string,
  ): Promise<WarrantyCase> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("ruleKey", ruleKey);
    if (evidenceName) formData.append("evidenceName", evidenceName);
    if (ocrExtractedText) formData.append("ocrExtractedText", ocrExtractedText);

    // Build auth headers WITHOUT Content-Type â€” browser sets multipart boundary automatically
    const headers: Record<string, string> = {};
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("booran_auth_token") || localStorage.getItem("booran_jwt");
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const userStr = localStorage.getItem("booran_user") || localStorage.getItem("booran_user_profile");
      if (userStr) {
        try {
          const user = JSON.parse(userStr);
          if (user.role) headers["X-User-Role"] = user.role;
          if (user.id) headers["X-User-Id"] = user.id;
          if (user.name) headers["X-User-Name"] = user.name;
        } catch { /* ignore */ }
      }
    }

    const res = await fetch(`${BASE_URL}/warranty-cases/${caseId}/evidence/upload`, {
      method: "POST",
      headers,
      body: formData,
    });
    return handleResponse(res);
  },

  async addVoiceNote(
    caseId: string,
    data: {
      transcript?: string;
      durationSeconds?: number;
      recordedBy?: string;
      originalAudioUrl?: string;
      audioBase64?: string;
      pinnedToEvidenceKey?: string;
    },
  ): Promise<WarrantyCase> {
    const res = await fetch(
      `${BASE_URL}/warranty-cases/${caseId}/voice-notes`,
      {
        method: "POST",
        headers: getAuthHeader(),
        body: JSON.stringify(data),
      },
    );
    return handleResponse(res);
  },

  async uploadVoiceNote(
    caseId: string,
    file: Blob | File,
    pinnedToEvidenceKey?: string,
    recordedBy?: string,
  ): Promise<{ case: WarrantyCase; voiceNote: any; transcription: any }> {
    const formData = new FormData();
    formData.append("file", file, file instanceof File ? file.name : "voice_note.webm");
    if (pinnedToEvidenceKey) formData.append("pinnedToEvidenceKey", pinnedToEvidenceKey);
    if (recordedBy) formData.append("recordedBy", recordedBy);

    const headers: Record<string, string> = {};
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("booran_auth_token") || localStorage.getItem("booran_jwt");
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const userStr = localStorage.getItem("booran_user") || localStorage.getItem("booran_user_profile");
      if (userStr) {
        try {
          const user = JSON.parse(userStr);
          if (user.role) headers["X-User-Role"] = user.role;
          if (user.id) headers["X-User-Id"] = user.id;
          if (user.name) headers["X-User-Name"] = user.name;
        } catch { /* ignore */ }
      }
    }

    const res = await fetch(`${BASE_URL}/warranty-cases/${caseId}/voice-notes/upload`, {
      method: "POST",
      headers,
      body: formData,
    });
    return handleResponse(res);
  },

  async submitFromWorkshop(caseId: string): Promise<WarrantyCase> {
    const res = await fetch(
      `${BASE_URL}/warranty-cases/${caseId}/submit-from-workshop`,
      {
        method: "POST",
        headers: getAuthHeader(),
      },
    );
    return handleResponse(res);
  },

  async flagCase(
    caseId: string,
    data: {
      evidenceRuleKey: string;
      reasonCode: FlagReasonCode;
      instruction: string;
      flaggedBy: string;
    },
  ): Promise<WarrantyCase> {
    const res = await fetch(`${BASE_URL}/warranty-cases/${caseId}/flag`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async markSubmitted(
    caseId: string,
    data: {
      claimNumber: string;
      clerkNote?: string;
    },
  ): Promise<WarrantyCase> {
    const res = await fetch(
      `${BASE_URL}/warranty-cases/${caseId}/mark-submitted`,
      {
        method: "POST",
        headers: getAuthHeader(),
        body: JSON.stringify(data),
      },
    );
    return handleResponse(res);
  },

  // Vehicle / VIN Decoder
  async decodeRego(rego: string, state: RegistrationState, signal?: AbortSignal): Promise<DecodedRegoVehicle> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, 12000);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    try {
      const response = await fetch(`${BASE_URL}/vehicle/decode-rego`, {
        method: 'POST', headers: getAuthHeader(), signal: controller.signal,
        body: JSON.stringify({ rego: rego.replace(/[ -]/g, '').toUpperCase(), state }),
      });
      return await handleResponse(response);
    } catch (error) {
      if (controller.signal.aborted && !signal?.aborted) throw new Error('Vehicle lookup timed out. Please retry, or enter the VIN manually.');
      throw error;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  },

  async decodeVin(vin: string): Promise<DecodedVehicle> {
    const res = await fetch(`${BASE_URL}/vehicle/decode-vin`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify({ vin }),
    });
    return handleResponse(res);
  },

  getLiveVoiceWebSocketUrl(): string {
    if (typeof window === "undefined") return "";
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    let host = "warranty-evidence.omnisuiteai.com";
    if (process.env.NEXT_PUBLIC_API_URL) {
      try {
        host = new URL(process.env.NEXT_PUBLIC_API_URL).host;
      } catch {
        host = process.env.NEXT_PUBLIC_API_URL.replace(/^https?:\/\//, "").split("/")[0];
      }
    }
    return `${wsProto}//${host}/api/v1/voice-to-tech/live`;
  },

  async transcribeAudio(data: {
    audioUrl?: string;
    audioBase64?: string;
    technicianName?: string;
  }): Promise<{
    transcript: string;
    confidence: number;
    durationSeconds: number;
    model: string;
    engine: string;
  }> {
    const res = await fetch(`${BASE_URL}/voice-to-tech/transcribe`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  // Submission Pack Export
  async getSubmissionPack(caseId: string): Promise<SubmissionPackResponse> {
    const res = await fetch(`${BASE_URL}/submission-pack/${caseId}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async downloadSubmissionPack(url: string): Promise<Blob> {
    const res = await fetch(url, { headers: getAuthHeader() });
    if (!res.ok) {
      const error = await res.json().catch(() => ({ message: 'Download failed' }));
      throw new Error(error.message || 'Download failed');
    }
    return res.blob();
  },

  // Dashboard Analytics
  async getKPIs(siteId?: string): Promise<DashboardKPIs> {
    const query = siteId ? `?siteId=${encodeURIComponent(siteId)}` : '';
    const res = await fetch(`${BASE_URL}/dashboard/kpis${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getFlagReasons(siteId?: string): Promise<FlagReasonStat[]> {
    const query = siteId ? `?siteId=${encodeURIComponent(siteId)}` : '';
    const res = await fetch(`${BASE_URL}/dashboard/flag-reasons${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getSitePerformance(params?: {
    siteId?: string;
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<{ data: SitePerformance[]; meta: PaginationMeta }> {
    const query = new URLSearchParams();
    if (params?.siteId) query.set('siteId', params.siteId);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.search?.trim()) query.set('search', params.search.trim());
    const qs = query.toString();
    const res = await fetch(`${BASE_URL}/dashboard/sites-performance${qs ? `?${qs}` : ''}`, {
      headers: getAuthHeader(),
    });
    const payload = await handleResponse(res);
    return Array.isArray(payload)
      ? {
          data: payload,
          meta: {
            total: payload.length,
            page: 1,
            limit: payload.length || 10,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }
      : (payload as { data: SitePerformance[]; meta: PaginationMeta });
  },

  // Loan Vehicle Operations
  async getLoanReservations(siteId?: string): Promise<LoanReservation[]> {
    const query = siteId && siteId !== 'all' ? `?siteId=${encodeURIComponent(siteId)}` : '';
    const res = await fetch(`${BASE_URL}/loan-agreements/reservations${query}`, {
      headers: getAuthHeader(),
      cache: 'no-store',
    });
    return handleResponse(res);
  },

  async getTdl(kind: TdlKind, siteId: string, page = 1, q = '', signal?: AbortSignal): Promise<TdlPage> {
    const params = new URLSearchParams({ siteId, page: String(page), q });
    return handleResponse(await fetch(`${BASE_URL}/tdl/${kind}?${params}`, { headers: getAuthHeader(), cache: 'no-store', signal }));
  },

  async uploadTdl(kind: TdlKind, action: 'preview' | 'import', file: File, mapping?: Record<string, string>, sourceAsOf?: string): Promise<TdlPreview | { count: number; unmapped: number }> {
    const body = new FormData(); body.append('file', file);
    if (mapping) body.append('mapping', JSON.stringify(mapping));
    if (sourceAsOf) body.append('sourceAsOf', sourceAsOf);
    const headers = { ...getAuthHeader() } as Record<string, string>;
    delete headers['Content-Type'];
    return handleResponse(await fetch(`${BASE_URL}/tdl/${kind}/${action}`, { method: 'POST', headers, body, cache: 'no-store' }));
  },

  async reserveLoaner(data: ReserveLoanerInput): Promise<LoanReservation> {
    const res = await fetch(`${BASE_URL}/loan-agreements/reservations`, {
      method: 'POST', headers: getAuthHeader(), body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async cancelLoanReservation(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/loan-agreements/reservations/${encodeURIComponent(id)}/cancel`, {
      method: 'POST', headers: getAuthHeader(), body: JSON.stringify({}),
    });
    return handleResponse(res);
  },

  async getLoanAgreementKpis(siteId?: string): Promise<LoanAgreementKpis> {
    const query = siteId && siteId !== "all" ? `?siteId=${encodeURIComponent(siteId)}` : "";
    const res = await fetch(`${BASE_URL}/loan-agreements/kpis${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getLoanAgreements(siteId?: string, status?: string): Promise<LoanAgreement[]> {
    const params: string[] = [];
    if (siteId && siteId !== "all") params.push(`siteId=${encodeURIComponent(siteId)}`);
    if (status && status !== "all") params.push(`status=${encodeURIComponent(status)}`);
    const query = params.length > 0 ? `?${params.join("&")}` : "";
    const res = await fetch(`${BASE_URL}/loan-agreements${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getLoanAgreementById(id: string): Promise<LoanAgreement> {
    const res = await fetch(`${BASE_URL}/loan-agreements/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async issueLoanAgreement(data: any): Promise<LoanAgreement> {
    const res = await fetch(`${BASE_URL}/loan-agreements/issue`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async signLoanAgreement(id: string, data: {
    borrowerSignatureDataUrl: string;
    readAndAgreed: boolean;
    electronicConsent: boolean;
    privacyNoticeAcknowledged: boolean;
    staffName: string;
    deviceUserAgent: string;
  }): Promise<LoanAgreement> {
    const res = await fetch(`${BASE_URL}/loan-agreements/${encodeURIComponent(id)}/sign`, {
      method: 'POST', headers: getAuthHeader(), body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async returnLoanAgreement(id: string, data: any): Promise<LoanAgreement> {
    const res = await fetch(`${BASE_URL}/loan-agreements/${id}/return`, {
      method: "POST",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateLoanAgreement(id: string, data: any): Promise<LoanAgreement> {
    const res = await fetch(`${BASE_URL}/loan-agreements/${id}`, {
      method: "PATCH",
      headers: getAuthHeader(),
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async deleteLoanAgreement(id: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${BASE_URL}/loan-agreements/${id}`, {
      method: "DELETE",
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  getLoanAgreementPdfUrl(id: string): string {
    return `${BASE_URL}/loan-agreements/${id}/pdf`;
  },

  /** Downloads the agreement PDF with the user's session; a plain link cannot send the login. */
  async downloadLoanAgreementPdf(id: string, fileName: string): Promise<void> {
    const headers = { ...(getAuthHeader() as Record<string, string>) };
    delete headers["Content-Type"];
    const res = await fetch(`${BASE_URL}/loan-agreements/${id}/pdf`, { headers });
    if (!res.ok) {
      let message = `The PDF could not be downloaded (${res.status}).`;
      try { message = (await res.json())?.message || message; } catch { /* not JSON */ }
      throw new Error(message);
    }
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },

  // Geofence & Staff Presence
  async getGeofenceRoster(siteId: string): Promise<{
    siteId: string;
    onSiteCount: number;
    offSiteCount: number;
    totalTracked: number;
    roster: Array<{
      technicianId: string;
      technicianName: string;
      email: string;
      siteId: string;
      siteName?: string;
      status: 'ON_SITE' | 'OFF_SITE';
      distanceMeters: number;
      speedKmh: number;
      currentActivity: string;
      activeRoNumber?: string;
      lastPingAt: string;
    }>;
  }> {
    const res = await fetch(`${BASE_URL}/geofence/roster/${siteId}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getGeofenceEvents(siteId: string, limit = 50): Promise<Array<{
    technicianId: string;
    technicianName: string;
    eventType: 'ENTER' | 'EXIT';
    siteId: string;
    siteName?: string;
    distanceMeters?: number;
    activeRoNumber?: string;
    notes?: string;
    timestamp: string;
  }>> {
    const res = await fetch(`${BASE_URL}/geofence/events/${siteId}?limit=${limit}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getGeofenceSummary(): Promise<any> {
    const res = await fetch(`${BASE_URL}/geofence/summary`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  // Test Drives & Client Vehicle Road Test Logs
  async getTestDrives(params?: {
    siteId?: string;
    ro?: string;
    registration?: string;
    technicianId?: string;
    outcome?: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    items: Array<{
      id: string;
      repairOrder: string;
      registration: string;
      vin: string;
      vehicleLabel: string;
      make?: string;
      model?: string;
      year?: number;
      variant?: string;
      colour?: string;
      odometerKm?: number;
      customerName?: string;
      customerConcern?: string;
      technicianId: string;
      technicianName: string;
      siteId: string;
      siteName: string;
      startTime: string;
      endTime?: string;
      duration: string;
      durationSeconds: number;
      distanceKm: number;
      maxSpeedKph: number;
      avgSpeedKph?: number;
      outcome: 'Passed' | 'Flagged' | 'Pending';
      technicianNotes?: string;
      geofenceExitAt?: string;
      geofenceReturnAt?: string;
      geofenceAutoVerified: boolean;
      status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
      isLiveGps: boolean;
      routePoints?: Array<{
        latitude: number;
        longitude: number;
        speed: number;
        timestamp?: number;
        x: number;
        y: number;
      }>;
    }>;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    kpis: {
      totalDrives: number;
      passedCount: number;
      flaggedCount: number;
      autoVerifiedRate: number;
      avgMaxSpeed: number;
    };
  }> {
    const query = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
          query.set(key, String(val));
        }
      });
    }
    const res = await fetch(`${BASE_URL}/test-drives?${query.toString()}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getTestDriveById(id: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/test-drives/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async createTestDrive(data: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/test-drives`, {
      method: 'POST',
      headers: {
        ...getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateTestDrive(id: string, data: any): Promise<any> {
    const res = await fetch(`${BASE_URL}/test-drives/${id}`, {
      method: 'PUT',
      headers: {
        ...getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async deleteTestDrive(id: string): Promise<any> {
    const res = await fetch(`${BASE_URL}/test-drives/${id}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getHoists(facility?: string, siteId?: string): Promise<Hoist[]> {
    const params = new URLSearchParams();
    if (facility && facility !== 'all') params.append('facility', facility);
    if (siteId) params.append('siteId', siteId);
    const query = params.toString() ? '?' + params.toString() : '';
    const res = await fetch(`${BASE_URL}/hoists${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getHoistSummary(facility?: string, siteId?: string): Promise<HoistSummary> {
    const params = new URLSearchParams();
    if (facility && facility !== 'all') params.set('facility', facility);
    if (siteId) params.set('siteId', siteId);
    const query = params.size ? '?' + params.toString() : '';
    const res = await fetch(`${BASE_URL}/hoists/summary${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getHoistById(id: string): Promise<Hoist> {
    const res = await fetch(`${BASE_URL}/hoists/${id}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async getHoistInspections(params?: { hoistId?: string; facility?: string; siteId?: string; shiftDate?: string; limit?: number }): Promise<HoistInspection[]> {
    const searchParams = new URLSearchParams();
    if (params?.hoistId) searchParams.append('hoistId', params.hoistId);
    if (params?.siteId) searchParams.append('siteId', params.siteId);
    if (params?.facility && params.facility !== 'all') searchParams.append('facility', params.facility);
    if (params?.shiftDate) searchParams.append('shiftDate', params.shiftDate);
    if (params?.limit) searchParams.append('limit', String(params.limit));
    const query = searchParams.toString() ? '?' + searchParams.toString() : '';
    const res = await fetch(`${BASE_URL}/hoists/inspections${query}`, {
      headers: getAuthHeader(),
    });
    return handleResponse(res);
  },

  async submitHoistInspection(data: any): Promise<HoistInspection> {
    const res = await fetch(`${BASE_URL}/hoists/inspect`, {
      method: 'POST',
      headers: {
        ...getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },

  async updateHoist(id: string, data: any): Promise<Hoist> {
    const res = await fetch(`${BASE_URL}/hoists/${id}`, {
      method: 'PATCH',
      headers: {
        ...getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    return handleResponse(res);
  },
};
