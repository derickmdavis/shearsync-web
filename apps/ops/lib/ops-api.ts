export type OpsRole = "viewer" | "support" | "operator" | "admin";
export type Classification = "production" | "internal" | "test" | "demo" | "sandbox" | "unreviewed";
export type AccountListItem = { id: string; businessName: string; owner: { name: string | null; email: string | null }; location: string | null; createdAt: string; classification: Classification; commercialSubscription: { status: string; provider: string; billing_price_id?: string; current_period_ends_at?: string } | null; effectiveAccess: string; subscriptionStatus: string | null; counts: { clients: number; appointments: number; onlineBookings: number; formulas: number } };
export type AccountsPage = { data: AccountListItem[]; nextCursor: string | null; availability?: { lastMeaningfulActivity?: "not_collected" } };
export type AccountDetail = { identity: { id: string; businessName: string; owner: { name: string | null; email: string | null }; location: string | null; createdAt: string; classification: { classification: Classification; reason: string; effective_at: string } | null }; billing: { commercialSubscription: { status: string; provider: string } | null; effectiveAccess: string; legacySubscriptionStatus: string | null; trial: Record<string, unknown> | null }; configuration: { businessProfileConfigured: boolean; services: { total: number; active: number }; workingHoursConfigured: boolean; onboardingCompletion: { availability: "not_collected" } }; adoption: { clients: number; appointmentsByStatus: Record<string, number>; onlineBookings: number; formulas: number; services: number; enabledAutomations: number; bookingInquiries: number; waitlistActivity: number; campaigns: number; referralEvents: number }; communications: { sms: { monthlyLimit: number; used: number; trialUsed: number; trialAllowance: number }; emailUsage: { availability: "not_collected" }; confirmedDeliveryFailures: { availability: "not_collected" } }; milestones: Record<string, string | null> };
export class OpsApiError extends Error { constructor(message: string, public status: number, public code?: string) { super(message); } }

type TokenProvider = () => Promise<string>;
let tokenProvider: TokenProvider | null = null;
export function setOpsTokenProvider(provider: TokenProvider | null) { tokenProvider = provider; }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!tokenProvider) throw new Error("No active session.");
  let token = await tokenProvider();
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init?.body) headers.set("Content-Type", "application/json");
  const send = async () => { headers.set("Authorization", `Bearer ${token}`); return fetch(`/api/ops${path}`, { ...init, headers, cache: "no-store" }); };
  let response = await send();
  if (response.status === 401) { token = await tokenProvider(); response = await send(); }
  const payload = await response.json().catch(() => ({})) as { data?: T; error?: { message?: string; code?: string } };
  if (!response.ok) throw new OpsApiError(payload.error?.message ?? "The reporting service is unavailable.", response.status, payload.error?.code);
  return (payload.data ?? payload) as T;
}

export async function getOpsMe(): Promise<{ role: OpsRole }> { return request<{ role: OpsRole }>("/me"); }
export function getAccounts(filters: Record<string, string | undefined>) { const params = new URLSearchParams(); Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); }); return request<AccountsPage>(`/accounts?${params.toString()}`); }
export function getAccount(id: string) { return request<AccountDetail>(`/accounts/${encodeURIComponent(id)}`); }
export function updateClassification(id: string, classification: Exclude<Classification, "unreviewed">, reason: string) { return request<unknown>(`/accounts/${encodeURIComponent(id)}/classification`, { method: "PATCH", body: JSON.stringify({ classification, reason }) }); }
