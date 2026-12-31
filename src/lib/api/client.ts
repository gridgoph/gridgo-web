import { withRequestDeadline } from "@/lib/api/requestDeadline";
import { sendMultipart, UploadInterrupted } from "@/lib/api/multipart";
import { beginUpload } from "@/lib/upload-activity";
import { clearSharedReads, sharedRead } from "@/lib/api/sharedReads";
import { currentWorkerTurn, noteWorkerRefusal } from "@/lib/shop-device";
/**
 * Typed GRIDGO demo API client.
 *
 * All network calls go through this module — pages never call `fetch` directly.
 * The configured API origin comes from NEXT_PUBLIC_API_URL (default
 * http://127.0.0.1:8787). In `next dev`, the browser talks to that loopback
 * API through same-origin `/api/gridgo` so CORS never applies; production
 * builds still call the configured origin directly.
 *
 * Types are derived from observed responses on the running API. When docs and
 * server disagree, the server wins.
 */

import type {
  AccountDeletionRequest,
  ApprovalProofRead,
  ClientAccount,
  RiderPayout,
  RiderPayoutList,
  RiderPayoutRun,
  RiderPayoutStatus,
  ShopMoneyDesk,
  ShopMoneyPolicy,
  ShopMoneyRun,
  ShopMoneyShop,
  ShopMoneyTransfer,
  ShopMoneyTransferOutcome,
  ShopMoneyTransferStatus,
  ClientShopChatList,
  ClientShopChatPosted,
  ClientShopChatRead,
  Voucher,
  VoucherCampaign,
  VoucherCampaignInput,
  VoucherCampaignStatus,
  VoucherIssueRecipient,
  VoucherIssueReport,
  VoucherLedgerFilter,
  SurveyResponsesFilter,
  SurveyResponsesPage,
  PricingFeedbackFilter,
  PricingFeedbackReport,
  CheckoutExitFeedbackFilter,
  CheckoutExitFeedbackPage,
  VoucherLedgerPage,
  VoucherTab,
  LegalAcceptance,
  LegalDocument,
  LegalDraft,
  LegalVersion,
  PrivacyRequest,
  PrivacyRequestStatus,
  Announcement,
  HubCodeMismatch,
  HubHandoutLog,
  HubRecord,
  HubWaitingOrder,
  OrganizationAccount,
  StaffInvite,
  StaffInviteCreated,
  StaffMember,
  StaffRole,
  Basket,
  BasketInvoice,
  OrganizationStatement,
  OrganizationSummary,
  StatementPeriod,
  AuthMe,
  AuditEntry,
  AuditPage,
  CatalogItem,
  Claim,
  CreateSupplierServiceInput,
  CreateZoneInput,
  CreditBalance,
  CreditGrantResult,
  EligibleSuppliersResult,
  Escalation,
  HealthResult,
  FaultParty,
  FaultRemedy,
  Issue,
  LocationDiagnostics,
  LocationPing,
  RiderLocation,
  Notification,
  Order,
  PaymentInstallment,
  SupplierPerformance,
  PhysicalInvoiceRequest,
  PayoutMilestone,
  PayoutMilestoneCode,
  OperatingTiming,
  PlatformSettings,
  BigOrderAction,
  BigOrderDeal,
  BigOrderRequest,
  RequestReply,
  BigOrderDetail,
  BigOrderRow,
  BigOrderStatus,
  HeldPaymentRow,
  ProductLimit,
  PortalRole,
  PortalRoleProjection,
  PostAnnouncementInput,
  StoredFile,
  FileRetentionReport,
  FoundingTestersPage,
  TesterInvite,
  TesterInviteStatus,
  TesterInvitesPage,
  TesterReward,
  TesterRewardStatus,
  TesterRewardsPage,
  TesterBudget,
  SupplierService,
  PublicCatalogShop,
  PublicCatalogShopSummary,
  ShopRankings,
  Taxonomy,
  TaxonomyCategory,
  TaxonomyDeleteResult,
  TaxonomyFinish,
  TaxonomyMaterial,
  TaxonomySubcategory,
  UpdateSettingsInput,
  WaitingShop,
  WaitingShopDecision,
  WaitingShopApproval,
  WaitingShopResult,
  ServiceFeePreview,
  ServiceFeePreviewInput,
  UpdateSupplierServiceInput,
  UpdateZoneInput,
  ApprovalCaseDetail,
  ApprovalCaseQueue,
  ApprovalDecisionAction,
  ApprovalDecisionResult,
  RiderCommissionFree,
  RiderList,
  RiderListUser,
  RiderReuploadRequest,
  ShopMapAudience,
  ShopMapVisibilityDetail,
  ShopMapVisibilityRow,
  User,
  VerificationStatus,
  Zone,
  SupplierPayoutAccount,
  SupplierPayoutAccountPatch,
  IssueReport,
  IssueReportCounts,
  IssueReportListFilters,
  IssueReportStatus,
  IssueReportTriageCounts,
  IssueReportTriageInput,
  RecordTrackerDecisionInput,
  TrackerBoard,
  TrackerItem,
  TrackerStatus,
  RefundDestination,
  DeliveryPin,
  OrderChangeRequest,
  FileableRefundKind,
  RefundPreview,
  RefundRequest,
  RefundStatus,
  SettlementInput,
  SeasonPushDryRun,
  SeasonPushSettings,
  SeasonWindow,
  SeasonWindowInput,
  SeasonWindowsEnvelope,
  ProductionLapse,
  RescheduleQueue,
  RescheduleRequest,
  ShopFailureEvent,
  ShopHours,
  ShopKnock,
  ShopFileAccess,
  ExpressSettings,
  ShopHoursPatch,
  ShopRecovery,
  ShopRecoveryCause,
  SupplierProductionLapses,
  SupplierInvoiceEnvelope,
  SupplierInvoiceMonth,
  WebPushSubscriptionInput,
} from "@/lib/api/types";
import { apiInstallment, normalizeOrder, normalizeOrders } from "@/lib/payments";
import { acceptsReviewData, withReviewData } from "@/lib/review-data";
import {
  readShopMoney,
  readShopMoneySchedule,
  type MoneyPeriod,
  type ShopMoneyRead,
  type ShopMoneySchedule,
} from "@/lib/supplier-money";
import { previewParams, type ProductionTimeChoice } from "@/lib/production-time-choice";
import {
  normalizeShopHours,
  normalizeShopHoursList,
  type ShopHoursRow,
} from "@/lib/shop-hours";

const DEFAULT_API_BASE = "http://127.0.0.1:8787";

/** Same-origin prefix the browser uses in `next dev`. */
export const LOCAL_API_PROXY_PREFIX = "/api/gridgo";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The API origin this build was configured to call. Never the local proxy. */
export function getConfiguredApiBase(): string {
  const fromEnv =
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, "")
      : undefined;
  return fromEnv || DEFAULT_API_BASE;
}

export function isLoopbackApiBase(base: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(base).hostname);
  } catch {
    return false;
  }
}

function nodeEnv(): string {
  // Indexed access so tests can stub NODE_ENV; Vite/Next replace the
  // `process.env.NODE_ENV` member expression at compile time.
  return process.env["NODE_ENV"] ?? "";
}

/**
 * `next dev` only: the browser must not CORS-hit a loopback API. The API
 * answers unlisted origins with `403 origin_not_allowed` and no
 * `Access-Control-Allow-Origin`, which is exactly the local sign-in break.
 * Server code, Vitest, and production builds keep the configured origin.
 */
export function shouldUseLocalApiProxy(): boolean {
  if (nodeEnv() !== "development") return false;
  if (typeof window === "undefined") return false;
  const configured = getConfiguredApiBase();
  if (!isLoopbackApiBase(configured)) return false;
  try {
    return new URL(configured).origin !== window.location.origin;
  } catch {
    return false;
  }
}

export function getApiBase(): string {
  if (shouldUseLocalApiProxy()) return LOCAL_API_PROXY_PREFIX;
  return getConfiguredApiBase();
}

/**
 * High-level error category for recovery UI.
 * Prefer `kind` / `code` over string-matching `message`.
 */
export type ApiErrorKind =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "server"
  | "unknown";

function kindFromStatus(status: number): ApiErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 400 || status === 422) return "validation";
  if (status >= 500) return "server";
  return "unknown";
}

function parseErrorCode(body: unknown, status: number): string {
  if (typeof body === "object" && body && "error" in body) {
    return String((body as { error: string }).error);
  }
  return `http_${status}`;
}

export class ApiError extends Error {
  status: number;
  body: unknown;
  /** Snake_case code from `{ error: "…" }` when present. */
  code: string;
  kind: ApiErrorKind;

  constructor(status: number, body: unknown) {
    const code = parseErrorCode(body, status);
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
    this.code = code;
    this.kind = kindFromStatus(status);
  }

  /** Extra fields from the error body (e.g. `maxMinor`, `from`, `to`). */
  get details(): Record<string, unknown> {
    if (typeof this.body !== "object" || !this.body) return {};
    const out: Record<string, unknown> = {
      ...(this.body as Record<string, unknown>),
    };
    delete out.error;
    return out;
  }

  /** Typed read of a detail field. */
  detail<T = unknown>(key: string): T | undefined {
    return this.details[key] as T | undefined;
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

type TokenProviderOptions = { skipCache?: boolean };
type TokenProvider = (
  options?: TokenProviderOptions,
) => string | null | Promise<string | null>;

let tokenProvider: TokenProvider = () => null;

/** Wire the client to Clerk's rotating session token (called once from AuthProvider). */
export function setTokenProvider(provider: TokenProvider): void {
  if (tokenProvider !== provider) clearSharedReads();
  tokenProvider = provider;
}

/** Fresh Clerk JWT for Authorization. Never put this on a query string. */
export async function getAuthToken(
  options?: TokenProviderOptions,
): Promise<string | null> {
  return tokenProvider(options);
}

function buildQuery(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/** Workspace context selects a projection; the server still verifies membership. */
export function getWorkspaceRole(): PortalRole | null {
  if (typeof window === "undefined") return null;
  const tree = window.location.pathname.split("/")[1];
  return tree === "supplier"
    ? "supplier"
    : tree === "ops"
      ? "ops_admin"
      : tree === "admin"
        ? "super_admin"
        : null;
}

let testOperationsSession = false;

/**
 * A test operations login sees test data only, so every list read that takes
 * the review-data flag sends it (`src/lib/review-data.ts`). `RoleGate` sets
 * this from the Operations projection before the workspace mounts, and clears
 * it for every other tree.
 */
export function setTestOperationsSession(on: boolean): void {
  if (testOperationsSession !== on) clearSharedReads();
  testOperationsSession = on;
}

export function isTestOperationsSession(): boolean {
  return testOperationsSession;
}

async function send(
  path: string,
  init: RequestInit,
  signal: AbortSignal,
  accept: string,
  tokenOptions?: TokenProviderOptions,
): Promise<Response> {
  const role = path.startsWith("/auth/") ? null : getWorkspaceRole();
  if (
    testOperationsSession &&
    role === "ops_admin" &&
    (init.method ?? "GET").toUpperCase() === "GET" &&
    acceptsReviewData(path)
  ) {
    path = withReviewData(path);
  }
  const headers = await authorizedHeaders(path, init, signal, accept, tokenOptions);
  const response = await fetch(`${getApiBase()}${path}`, { ...init, headers, signal });
  const turn = turnOf(headers);
  if (turn !== undefined && response && typeof response === "object") sentTurn.set(response, turn);
  return response;
}

/** The shared-PC turn each request went out under, by its header object and its response. */
const sentTurn = new WeakMap<object, number>();

/** The turn a response's request was sent under; undefined for a bare Response. */
function turnOf(sent: object): number | undefined {
  return sentTurn.get(sent);
}

async function authorizedHeaders(
  path: string,
  init: RequestInit,
  signal: AbortSignal,
  accept: string,
  tokenOptions?: TokenProviderOptions,
): Promise<Record<string, string>> {
  const role = path.startsWith("/auth/") ? null : getWorkspaceRole();
  const headers: Record<string, string> = {
    Accept: accept,
    ...(role ? { "X-GRIDGO-Role": role } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !headers["Content-Type"] && !isFormData) {
    headers["Content-Type"] = "application/json";
  }
  // A shared shop PC: the picked person's turn rides on every request, and
  // the request remembers which turn sent it (see `failed`).
  const sent = currentWorkerTurn();
  if (sent.token) headers["X-GRIDGO-Worker-Token"] = sent.token;
  sentTurn.set(headers, sent.turn);
  signal.throwIfAborted();
  const token = await tokenProvider(tokenOptions);
  signal.throwIfAborted();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function parseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function failed(path: string, status: number, body: unknown, sentUnder?: number, previewUpload = false): ApiError {
  const error = new ApiError(status, body);
  // A worker refusal ends the turn that sent the request (never a later one)
  // before anyone can retry its token.
  if (error.kind === "forbidden") noteWorkerRefusal(error.code, sentUnder);
  // A disabled preview is indistinguishable from a missing feature on purpose.
  // Missing individual records have their own errors and must not end a preview.
  // One preview product answers the same 404 when it was deleted, so
  // `preview-products.ts` confirms access on its list before ending the preview.
  const route = path.split("?")[0];
  const previewProduct = /^\/(?:ops|me)\/preview-products\/(?!(?:options|preview|price-preview)(?:\/|$))[^/]/.test(route);
  const hiddenPreview = status === 404 && error.code === "not_found" && !previewProduct &&
    (previewUpload || /^\/(ops\/shop-codes|me\/shop-code|me\/shop-setup|me\/paper-prices|ops\/shops\/[^/]+\/paper-prices|(?:ops|me)\/(?:shop-photos|preview-products))(?:\/|$)/.test(route));
  if (hiddenPreview || (error.kind === "forbidden" && !path.startsWith("/auth/"))) notifyForbidden(error);
  return error;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  tokenOptions?: TokenProviderOptions,
): Promise<T> {
  if (typeof FormData !== "undefined" && init.body instanceof FormData) {
    return multipartRequest<T>(path, init.body, init, tokenOptions);
  }
  const read = () =>
    withRequestDeadline(init.signal, async (signal) => {
      const res = await send(path, init, signal, "application/json", tokenOptions);
      const data = parseBody(await res.text());
      if (!res.ok) throw failed(path, res.status, data, turnOf(res));
      return data as T;
    });
  if ((init.method ?? "GET").toUpperCase() !== "GET") {
    clearSharedReads();
    try {
      return await read();
    } finally {
      clearSharedReads();
    }
  }
  // A caller-owned abort signal/deadline or token refresh stays independent.
  if (init.signal || tokenOptions || init.headers) return read();
  return shareRoleRead(path, read);
}

// Lists read by both the shell and its desks. Query strings (including page
// cursors) stay part of the key. Never replace complete lists with one page.
const SHARED_LIST_PATHS = new Set([
  "/settings",
  "/orders",
  "/jobs",
  "/users",
  "/claims",
  "/escalations",
  "/approval-cases",
  "/ops/issue-reports",
  "/ops/shop-failures",
  "/ops/reschedule-requests",
  "/refund-requests",
  "/ops/catalog-reviews",
  "/ops/product-type-requests",
  "/ops/product-setup-requests",
  "/ops/colour-price-checks",
  "/ops/quote-requests",
  "/admin/privacy-requests",
  "/ops/client-shop-chats",
  "/support-chat/threads",
  "/credits/balance",
  "/admin/tracker",
]);

/** Also used by the support-chat transport, which owns its own HTTP errors. */
export function shareRoleRead<T>(path: string, read: () => Promise<T>): Promise<T> {
  if (typeof window === "undefined" || !SHARED_LIST_PATHS.has(path.split("?")[0])) {
    return read();
  }
  const role = getWorkspaceRole();
  const scopedPath =
    testOperationsSession && role === "ops_admin" && acceptsReviewData(path)
      ? withReviewData(path)
      : path;
  return sharedRead(JSON.stringify([getApiBase(), role, scopedPath]), read);
}

async function multipartRequest<T>(
  path: string,
  body: FormData,
  init: RequestInit,
  tokenOptions?: TokenProviderOptions,
): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort(init.signal?.reason);
  if (init.signal?.aborted) cancel();
  else init.signal?.addEventListener("abort", cancel, { once: true });
  const file = body.get("file");
  const update = beginUpload(file instanceof File ? file.name : "File", () => {
    controller.abort(new UploadInterrupted("upload_cancelled", "Upload cancelled."));
  });
  try {
    // A stuck Clerk token still times out in 20s, before any bytes are sent.
    const headers = await withRequestDeadline(controller.signal, (signal) =>
      authorizedHeaders(path, init, signal, "application/json", tokenOptions),
    );
    const response = await sendMultipart(
      `${getApiBase()}${path}`,
      body,
      headers,
      controller.signal,
      update,
    );
    const data = parseBody(response.text);
    if (response.status < 200 || response.status >= 300)
      throw failed(path, response.status, data, turnOf(headers), body.get("purpose") === "shop_photo");
    update({ phase: "stored" });
    return data as T;
  } catch (error) {
    update({ phase: "failed", error });
    throw error;
  } finally {
    init.signal?.removeEventListener("abort", cancel);
  }
}

/** Shared JSON transport for endpoint modules, including workspace revocation checks. */
export { request as apiRequest };

/** Raw bytes from an authenticated endpoint; errors still carry `{ error }`. */
export async function requestBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  return withRequestDeadline(init.signal, async (signal) => {
    const res = await send(path, init, signal, "*/*");
    if (!res.ok) throw failed(path, res.status, parseBody(await res.text()), turnOf(res));
    return res.blob();
  });
}

type ForbiddenListener = (error: ApiError) => void;
const forbiddenListeners = new Set<ForbiddenListener>();

/**
 * Hear workspace 403s and hidden preview routes. `RoleGate` uses it to re-check its
 * projection, so access withdrawn mid-session (a suspended shop) ends the
 * workspace instead of being retried by every page and rail count. `/auth/*`
 * denials are excluded: `RoleGate` reads those directly.
 */
export function onForbidden(listener: ForbiddenListener): () => void {
  forbiddenListeners.add(listener);
  return () => {
    forbiddenListeners.delete(listener);
  };
}

function notifyForbidden(error: ApiError): void {
  for (const listener of forbiddenListeners) {
    try {
      listener(error);
    } catch {
      /* A listener never changes the caller's error. */
    }
  }
}

// ---------------------------------------------------------------------------
// Clerk identity + Postgres authorization
// ---------------------------------------------------------------------------

export async function getAuthMe(options?: {
  signal?: AbortSignal;
  refreshToken?: boolean;
}): Promise<AuthMe> {
  return request<AuthMe>(
    "/auth/me",
    { signal: options?.signal },
    options?.refreshToken ? { skipCache: true } : undefined,
  );
}

const PORTAL_PROJECTION_PATH: Record<PortalRole, string> = {
  supplier: "/auth/me/supplier",
  ops_admin: "/auth/me/ops",
  super_admin: "/auth/me/admin",
};

/**
 * Authorize one portal surface from its fixed API projection. The requested
 * role is converted to a path locally and never sent as client-controlled JSON.
 */
export async function getPortalRoleProjection<R extends PortalRole>(
  role: R,
  options?: { refreshToken?: boolean },
): Promise<PortalRoleProjection<R>> {
  return request<PortalRoleProjection<R>>(
    PORTAL_PROJECTION_PATH[role],
    { headers: { "X-GRIDGO-Role": role } },
    options?.refreshToken ? { skipCache: true } : undefined,
  );
}

// ---------------------------------------------------------------------------
// Orders / jobs
// ---------------------------------------------------------------------------

/**
 * Staff may add test orders with `includeReviewData` (Orders queue and
 * Finished work, "Show test orders"); without it the API leaves them out.
 */
export async function listOrders(options?: { includeReviewData?: boolean }): Promise<Order[]> {
  const result = await request<{ orders: Order[] }>(
    options?.includeReviewData ? withReviewData("/orders") : "/orders",
  );
  return normalizeOrders(result.orders);
}

/** Supplier job inbox — 403 for non-supplier roles. */
export async function listJobs(scope?: ShopRequest): Promise<Order[]> {
  const result = await request<{ jobs: Order[] }>("/jobs", shopRequestInit(scope));
  if (scope && !Array.isArray(result?.jobs))
    throw failed("/jobs", 502, { error: "invalid_jobs_response" });
  return normalizeOrders(result.jobs);
}

export async function getOrder(orderId: string): Promise<Order> {
  const result = await request<{ order: Order }>(`/orders/${orderId}`);
  return normalizeOrder(result.order);
}

export type CreateOrderInput = {
  productId: string;
  title?: string;
  quantity?: number;
  size?: string;
  material?: string;
  finish?: string;
  deadline?: string | null;
  address?: string;
  zone?: string;
  artworkName?: string | null;
  submit?: boolean;
};

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  const result = await request<{ order: Order }>("/orders", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizeOrder(result.order);
}

export type TransitionExtra = {
  supplierId?: string;
  riderId?: string;
  matchingServiceIds?: string[];
  /**
   * Legacy quote field. The supplier portal accept path does not send this:
   * an assigned job already has its price. Older callers that still issue a
   * `supplier_accepted` quote may pass the asking price in minor units.
   */
  supplierSubtotalMinor?: number;
  promisedDate?: string | null;
  reason?: string;
  note?: string;
  /**
   * The shop's tick that it read the client's special instructions. Required
   * on acceptance when any note is nonempty
   * (`409 special_instructions_acknowledgement_required`).
   */
  specialInstructionsRead?: boolean;
  [key: string]: unknown;
};

export async function transitionOrder(
  orderId: string,
  state: string,
  extra: TransitionExtra = {},
): Promise<Order> {
  const result = await request<{ order: Order }>(`/orders/${orderId}/transition`, {
    method: "POST",
    body: JSON.stringify({ state, ...extra }),
  });
  return normalizeOrder(result.order);
}

/**
 * Super Admin only. Takes the order off every list and app; the record and the
 * reason stay on the audit log and no money moves. `confirmEmail` is the
 * client's exact email, which the API checks itself.
 */
export async function removeOrder(
  orderId: string,
  input: { reason: string; confirmEmail: string },
): Promise<{ id: string; removedAt: string }> {
  return request<{ id: string; removedAt: string }>(
    `/ops/orders/${encodeURIComponent(orderId)}/remove`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/** One quality-check tick, written to the audit log as it is ticked. */
export async function recordQaTick(
  orderId: string,
  checkId: string,
  checked: boolean,
): Promise<void> {
  await request(`/orders/${orderId}/qa-checks`, {
    method: "POST",
    body: JSON.stringify({ checkId, checked }),
  });
}

/** Audited artwork download. `all` saves every artwork file on the order. */
export async function downloadOrderArtwork(
  orderId: string,
  target: { fileId: string } | { all: true },
): Promise<{ files: { fileId: string; filename: string; url: string }[] }> {
  return request(`/orders/${orderId}/artwork-downloads`, {
    method: "POST",
    body: JSON.stringify(target),
  });
}

/** Tell the client in the existing support thread: a message, or a hold. */
export async function postQaClientAction(
  orderId: string,
  action: "message" | "hold",
  note: string,
): Promise<{ ok: boolean; threadId: string }> {
  return request(`/orders/${orderId}/qa-actions`, {
    method: "POST",
    body: JSON.stringify({ action, note }),
  });
}

/** GRIDGO's answer to the shop's finished, unpacked product photos. */
export type FinishedProductsDecision =
  | { decision: "approved" }
  | { decision: "rejected"; note: string };

/**
 * Approve or send back a rider-packs order's finished-product photos
 * (Operations / Super Admin; `gridgo-api/docs/SHOP_HANDOVER_API.md`).
 * Approval lets the shop call a rider; sending back returns the job to
 * production and the shop reads `note` word for word.
 */
export async function reviewFinishedProducts(
  orderId: string,
  review: FinishedProductsDecision,
): Promise<Order> {
  const result = await request<{ order: Order }>(
    `/orders/${encodeURIComponent(orderId)}/production-review`,
    { method: "POST", body: JSON.stringify(review) },
  );
  return normalizeOrder(result.order);
}

/**
 * Release a collected order at the GRIDGO Office counter.
 *
 * The second of a collected order's two endings. The rider's proof said the
 * package reached our shelf; this says it left with the client, which is the
 * point any balance has to be settled and the issue window starts.
 */
export async function recordCollection(
  orderId: string,
  receivedBy: string,
): Promise<Order> {
  const result = await request<{ order: Order }>(`/orders/${orderId}/collection`, {
    method: "POST",
    body: JSON.stringify({ receivedBy }),
  });
  return normalizeOrder(result.order);
}

// ---------------------------------------------------------------------------
// Digital payment — in full at checkout, or a downpayment then the balance
// on an order placed on 75/25. A `not_required` balance answers 409
// `balance_not_required` to submit, confirm and reject alike.
// ---------------------------------------------------------------------------

/**
 * Client only — the owning client submits the QR transfer reference.
 * Included so this module is the complete spine; the portal has no client role.
 */
export async function submitPayment(
  orderId: string,
  installment: PaymentInstallment,
  input: { method?: string; reference: string },
): Promise<Order> {
  const result = await request<{ order: Order }>(
    `/orders/${orderId}/payments/${installment}/submit`,
    {
      method: "POST",
      body: JSON.stringify({ method: input.method ?? "qr_manual", ...input }),
    },
  );
  return normalizeOrder(result.order);
}

/**
 * Ops / Super Admin — when the printed invoice will reach the office.
 * The print job's promised date is a different field. This reloads the order
 * because the promise route returns the request, not the order.
 */
export async function promisePhysicalInvoice(
  orderId: string,
  promisedDeliveryAt: string,
): Promise<Order> {
  await request<{ request: PhysicalInvoiceRequest }>(
    `/orders/${orderId}/physical-invoice`,
    { method: "PATCH", body: JSON.stringify({ promisedDeliveryAt }) },
  );
  return getOrder(orderId);
}

/**
 * Ops / Super Admin — the manual confirmation that lets an order leave payment.
 * Confirming the downpayment (the full payment, on an upfront order) moves the
 * order to `payment_authorized`.
 */
export async function confirmPayment(
  orderId: string,
  installment: PaymentInstallment,
  input: { note?: string } = {},
): Promise<Order> {
  const result = await request<{ order: Order }>(
    `/orders/${orderId}/payments/${apiInstallment(installment)}/confirm`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeOrder(result.order);
}

/**
 * Ops / Super Admin — the money did not arrive, or the reference does not match.
 * Returns the installment to `not_submitted` so the client can submit again,
 * and carries the reason back to them.
 */
export async function rejectPayment(
  orderId: string,
  installment: PaymentInstallment,
  input: { reason: string },
): Promise<Order> {
  const result = await request<{ order: Order }>(
    `/orders/${orderId}/payments/${apiInstallment(installment)}/reject`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeOrder(result.order);
}

// ---------------------------------------------------------------------------
// Multi-shop baskets (gridgo-api docs/MULTI_SHOP_CHECKOUT_API.md)
// ---------------------------------------------------------------------------

function normalizeBasket(basket: Basket): Basket {
  return {
    ...basket,
    groups: (basket.groups ?? []).map((group) => ({
      ...group,
      order: normalizeOrder(group.order),
    })),
  };
}

/** Ops / Super Admin: every basket, each with its live groups. */
export async function listBaskets(): Promise<Basket[]> {
  const result = await request<{ baskets: Basket[] }>("/baskets");
  return (result.baskets ?? []).map(normalizeBasket);
}

/** One basket: the single payment and every shop group's own order. */
export async function getBasket(basketId: string): Promise<Basket> {
  const result = await request<{ basket: Basket }>(
    `/baskets/${encodeURIComponent(basketId)}`,
  );
  return normalizeBasket(result.basket);
}

/** The basket's one immutable receipt (the same one every group's invoice route returns). */
export async function getBasketInvoice(basketId: string): Promise<BasketInvoice> {
  const result = await request<{ invoice: BasketInvoice }>(
    `/baskets/${encodeURIComponent(basketId)}/invoice`,
  );
  return result.invoice;
}

/**
 * Ops / Super Admin. Confirms the one transfer for every group at once. A
 * group's own `/orders/:id/payments/...` routes answer `409
 * basket_payment_required`; this is the only way.
 */
export async function confirmBasketPayment(basketId: string): Promise<Basket> {
  const result = await request<{ basket: Basket }>(
    `/baskets/${encodeURIComponent(basketId)}/payment/confirm`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return normalizeBasket(result.basket);
}

/** Ops / Super Admin. Sends the one transfer back for every group; the reason is the client's to read. */
export async function rejectBasketPayment(
  basketId: string,
  input: { reason: string },
): Promise<Basket> {
  const result = await request<{ basket: Basket }>(
    `/baskets/${encodeURIComponent(basketId)}/payment/reject`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return normalizeBasket(result.basket);
}

// ---------------------------------------------------------------------------
// Organizations and statements (gridgo-api docs/ORGANIZATION_MONEY_API.md)
// ---------------------------------------------------------------------------

/** Ops / Super Admin. Up to 50 organizations per page, keyset by user id. */
export async function listOrganizations(
  after?: string,
): Promise<{ organizations: OrganizationSummary[]; nextCursor: string | null }> {
  const result = await request<{
    organizations: (OrganizationSummary | null)[];
    nextCursor: string | null;
  }>(`/ops/organizations${buildQuery({ after })}`);
  return {
    organizations: (result.organizations ?? []).filter(
      (row): row is OrganizationSummary => row !== null,
    ),
    nextCursor: result.nextCursor ?? null,
  };
}

function statementQuery(period: StatementPeriod, format: "json" | "pdf" | "csv"): string {
  return buildQuery(
    period.period === "custom"
      ? { period: "custom", from: period.from, to: period.to, format }
      : { period: period.period, format },
  );
}

/** Ops / Super Admin. The same statement the organization exports, for one period. */
export async function getOrganizationStatement(
  clientId: string,
  period: StatementPeriod,
): Promise<OrganizationStatement> {
  const result = await request<{ statement: OrganizationStatement }>(
    `/ops/organizations/${encodeURIComponent(clientId)}/statements${statementQuery(period, "json")}`,
  );
  return result.statement;
}

/**
 * Ops / Super Admin. The statement as the PDF or CSV file the organization
 * downloads. Generated on demand by the API and never stored.
 */
export async function downloadOrganizationStatement(
  clientId: string,
  period: StatementPeriod,
  format: "pdf" | "csv",
): Promise<Blob> {
  return withRequestDeadline(undefined, async (signal) => {
    const role = getWorkspaceRole();
    const headers: Record<string, string> = {
      Accept: format === "pdf" ? "application/pdf" : "text/csv",
      ...(role ? { "X-GRIDGO-Role": role } : {}),
    };
    const token = await tokenProvider();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(
      `${getApiBase()}/ops/organizations/${encodeURIComponent(clientId)}/statements${statementQuery(period, format)}`,
      { headers, signal },
    );
    if (!res.ok) {
      const text = await res.text();
      let data: unknown = text;
      try {
        data = JSON.parse(text);
      } catch {
        /* keep the text */
      }
      const error = new ApiError(res.status, data);
      if (error.kind === "forbidden") notifyForbidden(error);
      throw error;
    }
    return res.blob();
  });
}

// ---------------------------------------------------------------------------
// Milestone payouts
// ---------------------------------------------------------------------------

/**
 * Ops / Super Admin — release one milestone share of the supplier's own price.
 * `409 pof_required` when no Proof of Fulfilment is attached,
 * `409 milestone_not_reached` when production has not got there yet,
 * `409 payout_held` while a claim holds the order.
 */
export type ReleaseMilestoneInput = {
  note?: string;
  /** The wallet's reference number, as shown on the receipt. Optional. */
  reference?: string;
  /** A ready `payout_receipt` upload from `uploadPayoutReceipt`. Optional. */
  receiptFileId?: string;
  /**
   * The whole transfer, sent only on a final stage that carries paid change
   * extras: the stage's amount plus every unreleased extra
   * (`409 supplement_payout_amount_mismatch` otherwise). Such a release also
   * needs `reference` and `receiptFileId`.
   */
  amountMinor?: number;
};

/**
 * Ops / Super Admin. JPEG, PNG or WebP, 15 MiB. Stores the wallet receipt
 * screenshot; it is bound to a share by passing its id to `releaseMilestone`.
 */
export async function uploadPayoutReceipt(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "payout_receipt");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

/**
 * Shop evidence for one payout part. JPEG, PNG, WebP, or PDF.
 * The upload alone files nothing; `attachFulfilmentProof` binds it.
 */
export async function uploadFulfilmentProof(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "fulfilment_proof");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

/** The stages a shop files its own proof for, across every payout plan. */
export type ShopProofMilestoneCode = "production_started" | "printing" | "packaging_qc";

/**
 * Bind an uploaded file to one payout milestone. The order state does not move.
 * A file backs one milestone, so each part needs its own upload. The API
 * accepts only a file-taking stage of the order's own plan
 * (`400 invalid_milestone_code` lists the allowed ones).
 */
export async function attachFulfilmentProof(
  fileId: string,
  orderId: string,
  milestoneCode: ShopProofMilestoneCode | string,
): Promise<{ file: StoredFile; order: Order }> {
  const result = await request<{ file: StoredFile; order: Order }>(
    `/files/${fileId}/attach`,
    {
      method: "POST",
      body: JSON.stringify({ orderId, milestoneCode }),
    },
  );
  return { ...result, order: normalizeOrder(result.order) };
}

/**
 * Supplier. Upload a progress photo of the job (JPEG, PNG or WebP). Like a
 * proof, the upload alone shows nobody anything; `attachProductionPhoto` binds
 * it to the order.
 */
export async function uploadProductionPhoto(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "production_photo");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

/**
 * Bind a progress photo to the order while it is `production` or
 * `supplier_self_qc` (`409 production_photo_upload_not_allowed` otherwise).
 * It lets the job be packed and shows in the client's gallery; it never
 * satisfies or releases a payout stage.
 */
export async function attachProductionPhoto(
  fileId: string,
  orderId: string,
): Promise<{ file: StoredFile; order?: Order }> {
  const result = await request<{ file: StoredFile; order?: Order }>(
    `/files/${fileId}/attach`,
    {
      method: "POST",
      body: JSON.stringify({ orderId }),
    },
  );
  return result.order ? { ...result, order: normalizeOrder(result.order) } : result;
}

/**
 * Store a packing photo: the finished prints packed and ready for a rider.
 * Separate evidence from the progress photo; neither counts for the other.
 */
export async function uploadPackingPhoto(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "packing_photo");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

/**
 * Bind a packing photo to the order while it is `production` or
 * `supplier_self_qc`. It lets the job be marked Ready for dispatch and tells
 * the client their order is packed; it changes no state or payout stage.
 */
export async function attachPackingPhoto(
  fileId: string,
  orderId: string,
): Promise<{ file: StoredFile; order?: Order }> {
  return attachProductionPhoto(fileId, orderId);
}

/**
 * Store a photo of the finished, unpacked work on a rider-packs job
 * (`gridgo-api/docs/SHOP_HANDOVER_API.md`). JPEG, PNG or WebP. It is not on
 * the job until `attachFinishedProductPhoto`.
 */
export async function uploadFinishedProductPhoto(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "finished_product_photo");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

/**
 * Put a finished-work photo on the job, only while it is `production`
 * (`409 finished_product_photo_upload_not_allowed` otherwise). It moves no
 * state until `submitFinishedProducts`.
 */
export async function attachFinishedProductPhoto(
  fileId: string,
  orderId: string,
): Promise<{ file: StoredFile; order?: Order }> {
  return attachProductionPhoto(fileId, orderId);
}

/**
 * Send every finished-work photo on the job that GRIDGO has not reviewed yet
 * for review (the assigned shop). The job moves `production →
 * supplier_self_qc` and waits for `reviewFinishedProducts`;
 * `409 finished_product_photo_required` when there is no new photo.
 */
export async function submitFinishedProducts(orderId: string): Promise<Order> {
  const result = await request<{ order: Order }>(
    `/orders/${encodeURIComponent(orderId)}/production-finished`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return normalizeOrder(result.order);
}

/**
 * Ops / Super Admin. Stores the receipt screenshot first, then releases the
 * share with its id and the reference, so a refused screenshot never leaves
 * a released share with no proof behind it.
 */
export async function releaseMilestoneWithReceipt(
  orderId: string,
  code: PayoutMilestoneCode | string,
  decision: { note: string; reference: string; receipt: File | null; amountMinor?: number },
): Promise<{ order: Order; milestone: PayoutMilestone }> {
  const receipt = decision.receipt ? await uploadPayoutReceipt(decision.receipt) : null;
  return releaseMilestone(orderId, code, {
    note: decision.note,
    ...(decision.reference ? { reference: decision.reference } : {}),
    ...(receipt ? { receiptFileId: receipt.fileId } : {}),
    ...(decision.amountMinor !== undefined ? { amountMinor: decision.amountMinor } : {}),
  });
}

export async function releaseMilestone(
  orderId: string,
  code: PayoutMilestoneCode | string,
  input: ReleaseMilestoneInput = {},
): Promise<{ order: Order; milestone: PayoutMilestone }> {
  const result = await request<{ order: Order; milestone: PayoutMilestone }>(
    `/orders/${orderId}/milestones/${code}/release`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return { ...result, order: normalizeOrder(result.order) };
}

// ---------------------------------------------------------------------------
// Notifications / catalog / health
// ---------------------------------------------------------------------------

export async function listNotifications(): Promise<Notification[]> {
  const result = await request<{ notifications: Notification[] }>("/notifications");
  return result.notifications;
}

export async function listCatalog(): Promise<CatalogItem[]> {
  const result = await request<{ catalog: CatalogItem[] }>("/catalog");
  return result.catalog;
}

export async function health(): Promise<HealthResult> {
  return request("/health");
}

// ---------------------------------------------------------------------------
// Platform settings — issue window length and delivery distance bands
// ---------------------------------------------------------------------------

/**
 * The API answers `{ version, settings }`. The version rides along on the
 * settings object because every write has to quote it back: `PATCH /settings`
 * is a compare-and-swap and refuses a stale `expectedVersion` with 409.
 */
type SettingsEnvelope = {
  version: number;
  settings: Omit<PlatformSettings, "version" | "operatingStatus">;
  operatingStatus?: OperatingTiming;
};

/** The settings with their version and, when the API sends it, today's operating status. */
function withVersion(result: SettingsEnvelope): PlatformSettings {
  return {
    ...result.settings,
    version: result.version,
    ...(result.operatingStatus ? { operatingStatus: result.operatingStatus } : {}),
  };
}

export type PricingFigure = { known: boolean; minor?: number };
export type PricingStats = { average: number | null; median: number | null; count: number };
export type PricingPeriod = {
  funnel: {
    counts: Record<string, number>;
    dropOff: number;
    open: number;
    paidInTime: number;
    reached: number;
    exitQuestion: { asked: boolean; message: string | null; answers: { answer: string; count: number }[] };
  };
  operations: {
    note: string;
    qualityCheck: PricingStats;
    firstAction: PricingStats;
    manualInterventions: number;
  };
  reprints: { recorded: boolean; rate: number | null; cost: PricingFigure; borneBy: string | null; note: string };
  refunds: { orders: number; rate: number | null; gridgo: PricingFigure; shop: PricingFigure; rider: PricingFigure };
  prices: {
    byCategory: ({ id: string; label: string } & PricingStats)[];
    byBracket: ({ id: string; label: string } & PricingStats)[];
  };
  earnings: ({
    orderId: string;
    fee: PricingFigure;
    effectiveFeeBps: number | null;
    remains: PricingFigure;
    paymentFeeMinor: PricingFigure;
    voucherMinor: PricingFigure;
    discountMinor: PricingFigure;
    reprintShareMinor: PricingFigure;
    refundShareMinor: PricingFigure;
    deliveryAbsorbedMinor: PricingFigure;
  })[];
};
export type PricingReport = {
  scope: string;
  brackets: { id: string; label: string }[];
  filters: { from: string; to: string; category: string; bracket: string; accountType: string; cohort: string };
  /** The range actually read (gridgo-api#253): the last 30 days when no dates were sent. */
  range?: { from: string; to: string; defaultDays: number; maxDays: number };
  compareRange?: { from: string; to: string } | null;
  settings: { version: number | null; fixedCostsMinor: number | null; paymentFeeBps: number | null };
  period: PricingPeriod;
  compare: PricingPeriod | null;
  completedThisMonth: number;
  breakEven: { known: boolean; orders: number | null };
};

export async function getPricing(query: Record<string, string>): Promise<PricingReport> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const search = params.toString();
  return request<PricingReport>(`/admin/pricing${search ? `?${search}` : ""}`);
}

export async function getSettings(): Promise<PlatformSettings> {
  return withVersion(await request<SettingsEnvelope>("/settings"));
}

/**
 * Super Admin only. Any field may be sent on its own; `expectedVersion` is
 * the version the caller last read, so two people cannot overwrite each other.
 * A 409 `settings_version_conflict` means reload and look again.
 */
export async function updateSettings(
  input: UpdateSettingsInput & { expectedVersion: number },
): Promise<PlatformSettings> {
  return withVersion(
    await request<SettingsEnvelope>("/settings", {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  );
}

const waitingShopsPath = "/ops/supplier-onboarding/waiting-shops";

export async function listWaitingShops(): Promise<WaitingShop[]> {
  return (await request<{ shops: WaitingShop[] }>(waitingShopsPath)).shops;
}

export function approveWaitingShop({ shopId, ...decision }: WaitingShopDecision) {
  return request<WaitingShopApproval>(`${waitingShopsPath}/${encodeURIComponent(shopId)}/approve`, {
    method: "POST",
    body: JSON.stringify(decision),
  });
}

export async function approveSelectedWaitingShops(shops: WaitingShopDecision[]) {
  const { results } = await request<{ results: WaitingShopResult[] }>(`${waitingShopsPath}/approve`, {
    method: "POST",
    body: JSON.stringify({ shops }),
  });
  return results;
}

/**
 * Ops / Super Admin, read-only. The six reference shop prices under today's
 * service fee table and under `serviceFeeBrackets`. Writes nothing. A stale
 * `expectedVersion` is `409 settings_version_conflict`, as on save.
 */
export async function previewServiceFee(
  input: ServiceFeePreviewInput,
): Promise<ServiceFeePreview> {
  return request<ServiceFeePreview>("/settings/service-fee/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// Shop hours (gridgo-api docs/SHOP_HOURS_API.md)
//
// Every write carries the shop's shared profile version (`expectedVersion`);
// a stale one is `409 supplier_profile_stale`. Answers are read through
// `normalizeShopHours`, so a field the API adds later never breaks a screen.
// ---------------------------------------------------------------------------

function shopHoursOf(path: string, raw: unknown): ShopHours {
  const hours = normalizeShopHours(
    raw && typeof raw === "object" ? (raw as { hours?: unknown }).hours : null,
  );
  if (!hours) throw failed(path, 502, { error: "invalid_shop_hours_response" });
  return hours;
}

/** Supplier. The signed-in shop's own hours. */
// ---------------------------------------------------------------------------
// Express document jobs (gridgo-api docs/EXPRESS_API.md). Owner and Staff.
// ---------------------------------------------------------------------------

export function listShopKnocks(scope?: ShopRequest) {
  return request<{ count: number; knocks: ShopKnock[] }>("/me/knocks?limit=100", shopRequestInit(scope));
}

export function getShopKnock(id: string) {
  return request<{ knock: ShopKnock }>(`/me/knocks/${encodeURIComponent(id)}`);
}

export function declineShopKnock(id: string) {
  return request<{ knock: ShopKnock }>(`/me/knocks/${encodeURIComponent(id)}/decline`, {
    method: "POST",
    body: "{}",
  });
}

/** Opens an offer for this shop. The normal Express acceptance still follows. */
export function acceptShopKnock(id: string) {
  return request<{ knock: ShopKnock; orderId: string; order: Order }>(
    `/me/knocks/${encodeURIComponent(id)}/accept`,
    { method: "POST", body: "{}" },
  );
}

/**
 * Take an Express offer within its answer window. `specialInstructionsRead` is
 * sent only when the order has notes. Repeating it is harmless.
 */
export async function acceptExpressJob(
  orderId: string,
  specialInstructionsRead: boolean,
): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/express/accept`, {
    method: "POST",
    body: JSON.stringify(specialInstructionsRead ? { specialInstructionsRead: true } : {}),
  });
}

/** Pass an Express offer on; GRIDGO moves it to the next nearest Express shop. */
export async function declineExpressJob(orderId: string, reason: string): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/express/decline`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/**
 * Close a ready Express pickup with the client's six-digit code. A wrong code
 * is `409 express_pickup_code_mismatch`; five wrong ones lock the counter with
 * `429 express_pickup_attempts_exceeded` and `retryAfter`.
 *
 * `cashReceived` says the counter took the cash GRIDGO named in
 * `expressOrder.counterCollection`; it is sent only then, as the phone app
 * does. A cash order without it is `409 express_cash_confirmation_required`.
 */
export async function enterExpressPickupCode(
  orderId: string,
  code: string,
  options?: { cashReceived?: boolean },
): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/express/pickup`, {
    method: "POST",
    body: JSON.stringify(options?.cashReceived ? { code, cashReceived: true } : { code }),
  });
}

/**
 * Tell GRIDGO a client file was opened in the browser or saved on this PC,
 * after it happened. The delete-files reminder reads these back from
 * `order.fileAccesses`.
 */
export async function recordShopFileAccess(
  orderId: string,
  fileId: string,
  input: { jobId: string; action: "opened" | "downloaded"; deviceId: string },
): Promise<ShopFileAccess[] | null> {
  const result = await request<{ fileAccesses?: ShopFileAccess[] }>(
    `/orders/${encodeURIComponent(orderId)}/files/${encodeURIComponent(fileId)}/access`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return Array.isArray(result?.fileAccesses) ? result.fileAccesses : null;
}

/** Owner only. The shop-wide Express switch. */
export async function getExpressSettings(): Promise<ExpressSettings> {
  return request<ExpressSettings>("/me/express-settings");
}

/** Owner only. A stale version is `409 shop_profile_stale`. */
export async function updateExpressSettings(
  expressEnabled: boolean,
  expectedVersion: number,
): Promise<ExpressSettings> {
  return request<ExpressSettings>("/me/express-settings", {
    method: "PATCH",
    body: JSON.stringify({ expressEnabled, expectedVersion }),
  });
}

export type ShopRequest = { shopId: string; signal: AbortSignal };
export function shopRequestInit(scope?: ShopRequest): RequestInit {
  return scope ? { headers: { "X-GRIDGO-Shop-Id": scope.shopId }, signal: scope.signal, cache: "no-store" } : {};
}

export async function getMyShopHours(scope?: ShopRequest): Promise<ShopHours> {
  return shopHoursOf("/me/shop-hours", await request<unknown>("/me/shop-hours", shopRequestInit(scope)));
}

export type SupplierShopPin = { lat: number; lng: number; label: string };

/** The shop's own record from `GET /me/supplier-profile`. Email is read-only. */
export type SupplierProfile = {
  userId: string;
  shopName: string;
  contactName: string;
  phone: string | null;
  email: string | null;
  shop: SupplierShopPin | null;
  version: number;
  pickupAvailable?: boolean;
};

export type SupplierProfilePatch = {
  shopName?: string;
  contactName?: string;
  phone?: string;
  shop?: SupplierShopPin;
};

/** Supplier. Own shop name, contact, phone, and printing pin. */
export async function getSupplierProfile(): Promise<SupplierProfile> {
  const result = await request<{ profile: SupplierProfile }>("/me/supplier-profile");
  return result.profile;
}

/** Supplier. Writes the version the profile was read at. `409 supplier_profile_stale`. */
export async function updateSupplierProfile(
  version: number,
  patch: SupplierProfilePatch,
): Promise<SupplierProfile> {
  const result = await request<{ profile: SupplierProfile }>("/me/supplier-profile", {
    method: "PATCH",
    ...versioned(version, patch),
  });
  return result.profile;
}

export type PublishedProductType = {
  code: string;
  name: string;
  categoryCode: string;
  examples?: string[];
};

export type ProductTypeRequest = {
  id: string;
  supplierId: string;
  categoryCode: string;
  name: string;
  description: string;
  status: "pending" | "approved" | "needs_revision" | string;
  reason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

/** Supplier. Published types this shop may file a listing under. */
export async function listMyProductTypes(q?: string): Promise<PublishedProductType[]> {
  const search = buildQuery({ q });
  const result = await request<{ productTypes: PublishedProductType[] }>(
    `/me/product-types${search}`,
  );
  return result.productTypes ?? [];
}

/** Supplier. This shop's own requests for a type GRIDGO has not published. */
export async function listMyProductTypeRequests(): Promise<ProductTypeRequest[]> {
  const result = await request<{ requests: ProductTypeRequest[] }>("/me/product-type-requests");
  return result.requests ?? [];
}

/** Supplier. Asking does not grant a service line. */
export async function createProductTypeRequest(input: {
  categoryCode: string;
  name: string;
  description: string;
}): Promise<ProductTypeRequest> {
  const result = await request<{ request: ProductTypeRequest }>("/me/product-type-requests", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.request;
}

/** Supplier. Give back an accepted job before the rider collects it. */
export async function cancelShopJob(orderId: string, reason: string): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/shop-cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Supplier. One later ready-by request. The promise does not move until the client accepts. */
export async function requestShopDeadline(
  orderId: string,
  input: { reason: string; proposedReadyBy: string },
): Promise<unknown> {
  return request(`/orders/${encodeURIComponent(orderId)}/reschedule-request`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Supplier. This shop's own deadline requests. */
export async function listMyRescheduleRequests(): Promise<unknown> {
  return request("/me/reschedule-requests");
}

/**
 * Supplier. Change the week and closures (`schedule`, which clears today's
 * extension), Temporarily closed, or today's extension (`null` ends it).
 */
export async function updateMyShopHours(
  expectedVersion: number,
  patch: ShopHoursPatch,
  scope?: ShopRequest,
): Promise<ShopHours> {
  return shopHoursOf(
    "/me/shop-hours",
    await request<unknown>("/me/shop-hours", {
      ...shopRequestInit(scope),
      method: "PATCH",
      body: JSON.stringify({ ...patch, expectedVersion }),
    }),
  );
}

/** Ops / Super Admin. Every shop's hours and open status. */
export async function listShopHours(): Promise<ShopHoursRow[]> {
  return normalizeShopHoursList(await request<unknown>("/ops/shops/hours"));
}

/** Ops / Super Admin. One shop's hours; `404 supplier_profile_not_found` for an unknown shop. */
export async function getShopHours(supplierId: string): Promise<ShopHours> {
  const path = `/ops/shops/${encodeURIComponent(supplierId)}/hours`;
  return shopHoursOf(path, await request<unknown>(path));
}

/**
 * Ops / Super Admin. Staff may switch Temporarily closed only, with a reason
 * (1–2,000 characters, `400 reason_required`) kept in the audit log. Hours
 * and extensions are the shop's (`403 forbidden`).
 */
export async function setShopTemporarilyClosed(
  supplierId: string,
  input: { expectedVersion: number; temporarilyClosed: boolean; reason: string },
): Promise<ShopHours> {
  const path = `/ops/shops/${encodeURIComponent(supplierId)}/hours`;
  return shopHoursOf(
    path,
    await request<unknown>(path, { method: "PATCH", body: JSON.stringify(input) }),
  );
}

// ---------------------------------------------------------------------------
// Shop map visibility (gridgo-api docs/SHOP_MAP_VISIBILITY_API.md)
// ---------------------------------------------------------------------------

/** Ops / Super Admin. Every shop's Clients, Other shops and Riders switches. */
export async function listShopMapVisibility(): Promise<ShopMapVisibilityRow[]> {
  const result = await request<{ shops?: ShopMapVisibilityRow[] }>("/ops/shops/map-visibility");
  return result.shops ?? [];
}

/** Ops / Super Admin. One shop's switches and its latest 100 changes, newest first. */
export async function getShopMapVisibility(supplierId: string): Promise<ShopMapVisibilityDetail> {
  return request<ShopMapVisibilityDetail>(
    `/ops/shops/${encodeURIComponent(supplierId)}/map-visibility`,
  );
}

/**
 * Ops / Super Admin. Send only the switches that change, with the current
 * version (`409 shop_map_visibility_stale` when someone else saved first) and
 * an optional reason of up to 2,000 characters kept in the shop's history.
 */
export async function updateShopMapVisibility(
  supplierId: string,
  input: { expectedVersion: number; reason?: string } & Partial<Record<ShopMapAudience, boolean>>,
): Promise<ShopMapVisibilityDetail> {
  return request<ShopMapVisibilityDetail>(
    `/ops/shops/${encodeURIComponent(supplierId)}/map-visibility`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

// ---------------------------------------------------------------------------
// Late-production penalties (gridgo-api docs/PRODUCTION_PENALTIES_API.md)
// ---------------------------------------------------------------------------

/** Ops / Super Admin. One shop's late finishes, newest first. */
export async function listSupplierProductionLapses(
  supplierId: string,
): Promise<SupplierProductionLapses> {
  return request<SupplierProductionLapses>(
    `/users/${encodeURIComponent(supplierId)}/production-lapses`,
  );
}

// Shop performance (gridgo-api docs/SUPPLIER_PERFORMANCE_API.md): warnings only.

/** Ops / Super Admin. Every shop's performance, one entry per shop profile. */
export async function listShopPerformance(): Promise<SupplierPerformance[]> {
  const result = await request<{ shops: SupplierPerformance[] }>(`/ops/shops/performance`);
  return result.shops;
}

/** Ops / Super Admin. One shop's performance; `404 supplier_not_found` otherwise. */
export async function getShopPerformance(supplierId: string): Promise<SupplierPerformance> {
  const result = await request<{ performance: SupplierPerformance }>(
    `/ops/shops/${encodeURIComponent(supplierId)}/performance`,
  );
  return result.performance;
}

/**
 * Super Admin. Exempts one order and shop from performance counts. A retry
 * returns the existing declaration and never replaces its reason.
 */
export async function recordPerformanceNoFault(
  orderId: string,
  input: { reason: string; supplierId?: string },
): Promise<SupplierPerformance> {
  const result = await request<{ performance: SupplierPerformance }>(
    `/orders/${encodeURIComponent(orderId)}/performance-no-fault`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.performance;
}

/**
 * Ops / Super Admin. Records that the shop on an overdue, unfinished order
 * could not be reached, which makes the lapse severe. Audited; the reason is
 * required (`400 reason_required`). `409 production_deadline_not_missed` when
 * the order is finished, not active or not yet late.
 */
export async function recordProductionNoCommunication(
  orderId: string,
  reason: string,
): Promise<ProductionLapse[]> {
  const result = await request<{ lapses: ProductionLapse[] }>(
    `/orders/${encodeURIComponent(orderId)}/production-no-communication`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
  return result.lapses;
}

// ---------------------------------------------------------------------------
// Shop acceptance, recovery and deadline requests
// (gridgo-api SHOP_RECOVERY_API.md, ORDER_RESCHEDULE_API.md)
// ---------------------------------------------------------------------------

/**
 * Ops / Super Admin. Every timeout, decline and cancellation a shop has had,
 * optionally for one shop, each with its order's current recovery.
 */
export async function listShopFailures(
  filter: { supplierId?: string } = {},
): Promise<ShopFailureEvent[]> {
  const query = filter.supplierId
    ? `?supplierId=${encodeURIComponent(filter.supplierId)}`
    : "";
  const result = await request<{ events: ShopFailureEvent[] }>(
    `/ops/shop-failures${query}`,
  );
  return result.events ?? [];
}

/** The order's recovery as this caller may read it; `null` when there is none. */
export async function getShopRecovery(orderId: string): Promise<ShopRecovery | null> {
  const result = await request<{ recovery: ShopRecovery | null }>(
    `/orders/${encodeURIComponent(orderId)}/shop-recovery`,
  );
  return result.recovery ?? null;
}

/**
 * Ops / Super Admin. Opens a recovery for a late shop, a GRIDGO-caused move or
 * a client-caused move (gridgo-api#225). It never moves the order: the client
 * chooses. The reason (1–2,000 characters) is audited.
 */
export async function startShopRecovery(
  orderId: string,
  body: { cause: ShopRecoveryCause; reason: string },
): Promise<ShopRecovery | null> {
  const result = await request<{ recovery: ShopRecovery | null }>(
    `/orders/${encodeURIComponent(orderId)}/shop-recovery/start`,
    { method: "POST", body: JSON.stringify(body) },
  );
  return result.recovery ?? null;
}

/**
 * Ops / Super Admin. Deadline requests, newest first. `totalRequests` is the
 * lifetime count for the shop filter, before the status filter.
 */
export async function listRescheduleRequests(
  filter: { status?: string; supplierId?: string } = {},
): Promise<RescheduleQueue> {
  const params = new URLSearchParams();
  if (filter.status) params.set("status", filter.status);
  if (filter.supplierId) params.set("supplierId", filter.supplierId);
  const query = params.toString();
  const result = await request<RescheduleQueue>(
    `/ops/reschedule-requests${query ? `?${query}` : ""}`,
  );
  return { totalRequests: result.totalRequests ?? 0, requests: result.requests ?? [] };
}

/**
 * Ops / Super Admin. Records an agreed continuation under the current terms
 * and releases only this request's hold. The reason is required and audited.
 */
export async function resolveRescheduleRequest(
  orderId: string,
  body: { requestId: string; reason: string },
): Promise<RescheduleRequest> {
  const result = await request<{ request: RescheduleRequest }>(
    `/orders/${encodeURIComponent(orderId)}/reschedule-request/resolve`,
    { method: "POST", body: JSON.stringify(body) },
  );
  return result.request;
}

/** Hosted payment-QR path checkout and this portal fetch without a signed URL. */
export function paymentQrPublicPath(fileId?: string): string {
  return fileId
    ? `/public/payment-qr?v=${encodeURIComponent(fileId)}`
    : "/public/payment-qr";
}

/**
 * Super Admin only. JPEG, PNG or WebP, 5 MiB. Uploads `purpose=payment_qr`
 * then activates that file as the platform receiving plate.
 */
export async function uploadPaymentQr(file: File): Promise<PlatformSettings> {
  const body = new FormData();
  body.append("purpose", "payment_qr");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return withVersion(
    await request<SettingsEnvelope>("/settings/payment-qr", {
      method: "POST",
      body: JSON.stringify({
        fileId: uploaded.file.fileId,
        reason: "Replaced the payment QR from the portal",
      }),
    }),
  );
}

// ---------------------------------------------------------------------------
// Where a shop gets paid — the receiving QR the release desk scans
// ---------------------------------------------------------------------------

/** Supplier. `null` until the shop has set one up. */
export async function getMyPayoutAccount(scope?: ShopRequest): Promise<SupplierPayoutAccount | null> {
  const result = await request<{ payoutAccount: SupplierPayoutAccount | null }>(
    "/me/payout-account",
    shopRequestInit(scope),
  );
  if (scope && result.payoutAccount && result.payoutAccount.supplierId !== scope.shopId)
    throw new Error("Unexpected payout account");
  return result.payoutAccount;
}

/**
 * Supplier. Creates the account on a first save (`version` null) and updates
 * it afterwards against the version it was read at; a stale one is
 * `409 payout_account_stale`, never a silent overwrite.
 */
export async function updateMyPayoutAccount(
  version: number | null,
  patch: SupplierPayoutAccountPatch,
  scope?: ShopRequest,
): Promise<SupplierPayoutAccount> {
  const init = shopRequestInit(scope);
  const result = await request<{ payoutAccount: SupplierPayoutAccount }>(
    "/me/payout-account",
    {
      ...init,
      method: "PATCH",
      headers: version != null ? { ...init.headers, "If-Match": String(version) } : init.headers,
      body: JSON.stringify({ ...patch, expectedVersion: version }),
    },
  );
  if (scope && result.payoutAccount.supplierId !== scope.shopId)
    throw new Error("Unexpected payout account");
  return result.payoutAccount;
}

/** Supplier. Removes the account and retires its plate. */
export async function removeMyPayoutAccount(version: number): Promise<void> {
  await request<{ payoutAccount: null }>("/me/payout-account", {
    method: "DELETE",
    headers: { "If-Match": String(version) },
  });
}

/**
 * Supplier. JPEG, PNG or WebP, 5 MiB. Stores the plate only; it becomes the
 * one Operations scans when its `fileId` is saved as `qrFileId`.
 */
export async function uploadPayoutQr(file: File, scope?: ShopRequest): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "supplier_payout_qr");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    ...shopRequestInit(scope),
    method: "POST",
    body,
  });
  return uploaded.file;
}

/** Ops / Super Admin, or the owning supplier. */
export async function getSupplierPayoutAccount(
  userId: string,
): Promise<SupplierPayoutAccount | null> {
  const result = await request<{
    userId: string;
    payoutAccount: SupplierPayoutAccount | null;
  }>(`/users/${encodeURIComponent(userId)}/payout-account`);
  return result.payoutAccount;
}

// ---------------------------------------------------------------------------
// Escalations — a rider failed a pickup check and must not transport
// ---------------------------------------------------------------------------

export async function listEscalations(filters?: {
  status?: string;
  orderId?: string;
}): Promise<Escalation[]> {
  const q = buildQuery({
    status: filters?.status,
    orderId: filters?.orderId,
  });
  const result = await request<{ escalations: Escalation[] }>(`/escalations${q}`);
  return result.escalations;
}

/** Ops / Super Admin. The rider is notified and must repeat all six checks. */
export async function resolveEscalation(
  escalationId: string,
  input: { resolution: string },
): Promise<Escalation> {
  const result = await request<{ escalation: Escalation }>(
    `/escalations/${escalationId}/resolve`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.escalation;
}

// ---------------------------------------------------------------------------
// Files — Proof of Fulfilment and pickup-failure evidence
// ---------------------------------------------------------------------------

export async function getFile(fileId: string): Promise<StoredFile> {
  const result = await request<{ file: StoredFile }>(`/files/${encodeURIComponent(fileId)}`);
  return result.file;
}

/** Five-minute signed GET for the stored object. */
export async function getFileDownloadUrl(
  fileId: string,
  options: { deviceId?: string; scope?: ShopRequest } = {},
): Promise<string> {
  // A shop's artwork read is recorded per device (gridgo-api EXPRESS_API.md).
  const init = shopRequestInit(options.scope);
  const result = await request<{ url: string }>(
    `/files/${encodeURIComponent(fileId)}/download-url`,
    options.deviceId ? { ...init, headers: { ...init.headers, "X-GRIDGO-Device-Id": options.deviceId } } : init,
  );
  return result.url;
}

/**
 * The file's bytes through the API's own origin, under the same read rule as
 * the signed link. The receipt reader uses it because a browser may refuse a
 * storage address on the local network (dev storage) that the API can reach.
 */
/**
 * GRIDGO's unbranded document sample (guided sign-up), uploaded once per
 * generated listing. Signed in with Clerk; `/auth/` paths carry no role.
 */
export async function getSignupDocumentSample(): Promise<Blob> {
  return requestBlob("/auth/clerk/supplier-signup/document-sample");
}

export async function getFileContent(fileId: string): Promise<Blob> {
  return requestBlob(`/files/${fileId}/content`);
}

/**
 * Early deletion (contract "DELETE /files/:fileId" in STORAGE_API.md). Super
 * Admin only from this portal, always with a written reason the API keeps in
 * the audit log. Cannot be undone; an open case answers `409 file_retention_hold`.
 */
export async function deleteFileEarly(
  fileId: string,
  reason: string,
): Promise<StoredFile> {
  const result = await request<{ file: StoredFile }>(
    `/files/${encodeURIComponent(fileId)}`,
    {
      method: "DELETE",
      body: JSON.stringify({ reason }),
    },
  );
  return result.file;
}

/** Super Admin. Read-only counts of what the next retention pass would delete. */
export async function getFileRetention(): Promise<FileRetentionReport> {
  return request<FileRetentionReport>("/admin/files/retention");
}

// ---------------------------------------------------------------------------
// Pilot Credits — a non-cash grant ledger. Never a way to pay for an order.
// ---------------------------------------------------------------------------

export async function creditBalance(clientId?: string): Promise<CreditBalance> {
  const q = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  return request(`/credits/balance${q}`);
}

/** Super Admin only. Not a purchase — pilot grant instrument. */
export async function grantCredits(input: {
  clientId: string;
  amountMinor: number;
  reason?: string;
}): Promise<CreditGrantResult> {
  return request("/credits/grant", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// Web Push for the installed supplier app (contract: gridgo-api
// docs/WEB_PUSH_API.md). Supplier only; `503 web_push_unavailable` means the
// server has no VAPID keys yet. The browser side lives in `src/lib/pwa/`.
// ---------------------------------------------------------------------------

/** The server's VAPID application server key (base64url). */
export async function getWebPushPublicKey(): Promise<string> {
  const result = await request<{ publicKey: string }>("/web-push/public-key");
  return result.publicKey;
}

/** Saves (or refreshes) this browser's subscription for the signed-in shop. */
export async function subscribeWebPush(subscription: WebPushSubscriptionInput): Promise<void> {
  await request<{ ok: true }>("/web-push/subscribe", {
    method: "POST",
    body: JSON.stringify({ subscription }),
  });
}

/** Stops pushes to this browser. Unknown endpoints succeed too. */
export async function unsubscribeWebPush(
  endpoint: string,
  init: Pick<RequestInit, "signal"> = {},
): Promise<void> {
  await request<{ ok: true }>("/web-push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint }),
    signal: init.signal,
  });
}

// ---------------------------------------------------------------------------
// Platform announcements — Super Admin only in this portal, and there is no
// unsend. Live contract: POST /announcements. There is no GET list and no
// pre-send audience-count route; do not invent either.
// ---------------------------------------------------------------------------

/**
 * Irreversible. Writes one notification per targeted account and, for
 * `everyone`, also pushes to unclaimed (never-signed-in / signed-out) phones.
 * Push `data` is {type:"announcement"} — no destination URL.
 */
export async function postAnnouncement(
  input: PostAnnouncementInput,
): Promise<Announcement> {
  const payload: PostAnnouncementInput = {
    audience: input.audience,
    title: input.title,
    body: input.body,
  };
  if (input.imageUrl) payload.imageUrl = input.imageUrl;
  const result = await request<{ announcement: Announcement }>("/announcements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return result.announcement;
}

/** Hosted broadcast picture path FCM and the apps fetch without a signed URL. */
export function announcementImagePublicPath(fileId: string): string {
  return `/public/announcement-images/${fileId}`;
}

/**
 * Super Admin / Operations. JPEG, PNG or WebP, 1 MiB. Returns the path to send
 * as `imageUrl` on POST /announcements.
 */
export async function uploadAnnouncementImage(file: File): Promise<string> {
  const body = new FormData();
  body.append("purpose", "announcement_image");
  body.append("file", file);
  const result = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return announcementImagePublicPath(result.file.fileId);
}

// ---------------------------------------------------------------------------
// Season windows — Super Admin only. Contract: gridgo-api
// docs/SEASON_WINDOWS_API.md. Saving a window never notifies a client; only
// the push switch (off by default) lets the scheduler send one notice per
// window when its banner opens.
// ---------------------------------------------------------------------------

/** Every window, past ones included, plus the server's Manila `today`. */
export async function listSeasonWindows(): Promise<SeasonWindowsEnvelope> {
  return request<SeasonWindowsEnvelope>("/admin/season-windows");
}

export async function createSeasonWindow(
  input: SeasonWindowInput,
): Promise<SeasonWindow> {
  const result = await request<{ window: SeasonWindow }>("/admin/season-windows", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.window;
}

/** Sends only the changed fields; a stale version is `409 season_window_version_conflict`. */
export async function updateSeasonWindow(
  id: string,
  expectedVersion: number,
  changes: Partial<SeasonWindowInput>,
): Promise<SeasonWindow> {
  const result = await request<{ window: SeasonWindow }>(
    `/admin/season-windows/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ ...changes, expectedVersion }) },
  );
  return result.window;
}

export async function deleteSeasonWindow(
  id: string,
  expectedVersion: number,
): Promise<void> {
  await request<{ ok: true }>(`/admin/season-windows/${encodeURIComponent(id)}`, {
    method: "DELETE",
    body: JSON.stringify({ expectedVersion }),
  });
}

export async function getSeasonPushSettings(): Promise<SeasonPushSettings> {
  return request<SeasonPushSettings>("/admin/season-windows/push-settings");
}

/**
 * Turning this on lets the next scheduler tick notify every client with a
 * registered phone for each window whose banner is showing. `reason` is
 * required (1–500 characters) and lands in the audit log.
 */
export async function updateSeasonPushSettings(input: {
  enabled: boolean;
  expectedVersion: number;
  reason: string;
}): Promise<SeasonPushSettings> {
  return request<SeasonPushSettings>("/admin/season-windows/push-settings", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** Who would be notified, counted without sending or changing anything. */
export async function seasonPushDryRun(): Promise<SeasonPushDryRun> {
  return request<SeasonPushDryRun>("/admin/season-windows/push-dry-run", {
    method: "POST",
    body: "{}",
  });
}

// ---------------------------------------------------------------------------
// Users, roles, verification
// ---------------------------------------------------------------------------

/**
 * `foundingTester` narrows client rows to accounts that have (true) or have
 * not yet (false) earned the label; the API answers it only with `role=client`.
 */
export async function listUsers(
  role?: RoleOrString,
  filter: { foundingTester?: boolean } = {},
): Promise<User[]> {
  const q = buildQuery({ role, foundingTester: filter.foundingTester });
  const result = await request<{ users: User[] }>(`/users${q}`);
  return result.users;
}

/**
 * Ops / Super Admin: every rider with their dashboard status, their case id
 * for the review link and Starter progress. `documentStatusCounts` covers the
 * whole list; an older API sends none.
 */
export async function listRiders(): Promise<RiderList> {
  const result = await request<{
    users: RiderListUser[];
    documentStatusCounts?: RiderList["documentStatusCounts"];
  }>(`/users?role=rider`);
  return { users: result.users ?? [], documentStatusCounts: result.documentStatusCounts ?? null };
}

export async function getUser(userId: string): Promise<User> {
  const result = await request<{ user: User }>(`/users/${userId}`);
  return result.user;
}

/** The same `GET /users/:id`, read for a client: its Founding User progress. */
export async function getClientAccount(userId: string): Promise<ClientAccount> {
  const result = await request<{ user: ClientAccount }>(
    `/users/${encodeURIComponent(userId)}`,
  );
  return result.user;
}

/** Operations/Super Admin: every client's missions, read-only, by offset. */
export async function listFoundingTesters(
  page: { offset?: number; limit?: number } = {},
): Promise<FoundingTestersPage> {
  return request<FoundingTestersPage>(
    `/ops/founding-testers${buildQuery({ offset: page.offset ?? 0, limit: page.limit ?? 100 })}`,
  );
}

/**
 * Operations/Super Admin: recorded tester sign-up form responses, newest
 * first. Contract: gridgo-api docs/FOUNDING_TESTER_API.md.
 */
export async function listTesterInvites(
  filter: { status?: TesterInviteStatus; inviterId?: string } = {},
  page: { offset?: number; limit?: number } = {},
): Promise<TesterInvitesPage> {
  return request<TesterInvitesPage>(
    `/ops/tester-invites${buildQuery({ status: filter.status, inviterId: filter.inviterId, offset: page.offset ?? 0, limit: page.limit ?? 100 })}`,
  );
}

/** Operations/Super Admin: record one form response (code + email). Issues nothing. */
export async function recordTesterInvite(input: {
  code: string;
  email: string;
}): Promise<TesterInvite> {
  const result = await request<{ invite: TesterInvite }>("/ops/tester-invites", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.invite;
}

/** Operations/Super Admin: retry every unmatched form response. Issues nothing. */
export async function matchTesterInvites(): Promise<{ matched: number; unmatched: number }> {
  return request<{ matched: number; unmatched: number }>("/ops/tester-invites/match", {
    method: "POST",
    body: "{}",
  });
}

/** Operations/Super Admin: tester rewards, newest first, with this month's budget. */
export async function listTesterRewards(
  filter: { status?: TesterRewardStatus; clientId?: string } = {},
  page: { offset?: number; limit?: number } = {},
): Promise<TesterRewardsPage> {
  return request<TesterRewardsPage>(
    `/ops/tester-rewards${buildQuery({ status: filter.status, clientId: filter.clientId, offset: page.offset ?? 0, limit: page.limit ?? 100 })}`,
  );
}

/** Super Admin: void an issued or paused reward (both referral vouchers together). */
export async function voidTesterReward(
  rewardId: string,
  reason: string,
): Promise<{ reward: TesterReward; budget: TesterBudget }> {
  return request<{ reward: TesterReward; budget: TesterBudget }>(
    `/admin/tester-rewards/${encodeURIComponent(rewardId)}/void`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

/** Super Admin: try a paused reward again; it may stay paused or become blocked. */
export async function resumeTesterReward(
  rewardId: string,
  reason: string,
): Promise<{ reward: TesterReward; budget: TesterBudget }> {
  return request<{ reward: TesterReward; budget: TesterBudget }>(
    `/admin/tester-rewards/${encodeURIComponent(rewardId)}/resume`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

/** Super Admin only. */
export async function updateUserRole(
  userId: string,
  input: { role: User["role"]; reason?: string },
): Promise<User> {
  const result = await request<{ user: User }>(`/users/${userId}/role`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return result.user;
}

/** Super Admin only. Reason is required for suspend, remove, and restore. */
export async function updateUserAccount(
  userId: string,
  input: { status: "suspended" | "removed" | "active"; reason: string },
): Promise<User> {
  const result = await request<{ user: User }>(`/users/${userId}/account`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return result.user;
}

export async function listApprovalCases(params?: {
  status?: string;
  kind?: string;
  cursor?: string;
}): Promise<ApprovalCaseQueue> {
  const q = buildQuery({
    status: params?.status,
    kind: params?.kind,
    cursor: params?.cursor,
  });
  return request<ApprovalCaseQueue>(`/approval-cases${q}`);
}

export async function getApprovalCase(caseId: string): Promise<ApprovalCaseDetail> {
  return request<ApprovalCaseDetail>(`/approval-cases/${encodeURIComponent(caseId)}`);
}

export async function decideApprovalCase(
  caseId: string,
  action: ApprovalDecisionAction,
  input: {
    expectedVersion: number;
    requestId: string;
    reason?: string;
    note?: string;
    /** Restore only: suspended-with-account lines to bring back in the same step. */
    restoreServiceIds?: string[];
  },
): Promise<ApprovalDecisionResult> {
  return request<ApprovalDecisionResult>(
    `/approval-cases/${encodeURIComponent(caseId)}/${action}`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/**
 * Operations / Super Admin, rider case under review: ask the rider to retake
 * the named documents, each with the reason the rider reads word for word
 * (gridgo-api docs/RIDER_ONBOARDING_API.md). Answers with the fresh detail.
 */
export async function requestRiderReupload(
  caseId: string,
  input: RiderReuploadRequest,
): Promise<ApprovalCaseDetail & { replayed?: boolean }> {
  return request<ApprovalCaseDetail & { replayed?: boolean }>(
    `/approval-cases/${encodeURIComponent(caseId)}/needs-reupload`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/**
 * Operations / Super Admin: send the rider "Please upload your documents in
 * the GRIDGO Rider app." An exact retry with the same `requestId` sends
 * nothing more (`replayed: true`); `409 rider_reminder_not_available` when
 * nothing is left to upload or staff owe the next step.
 */
export async function remindRider(
  caseId: string,
  input: { requestId: string },
): Promise<{ ok: boolean; replayed: boolean }> {
  return request<{ ok: boolean; replayed: boolean }>(
    `/approval-cases/${encodeURIComponent(caseId)}/remind`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/** Operations / Super Admin: a rider's commission-free period, view only. */
export async function getRiderCommissionFree(userId: string): Promise<RiderCommissionFree> {
  const result = await request<{ commissionFree: RiderCommissionFree }>(
    `/ops/riders/${encodeURIComponent(userId)}/commission-free`,
  );
  return result.commissionFree;
}

/**
 * Ops / Super Admin, pending business case only: ask for the otherwise
 * optional Mayor's or Barangay permit. The reason reaches the applicant, and
 * approval is refused until a corrected revision includes the permit.
 */
export async function requestBusinessPermit(
  caseId: string,
  input: { expectedVersion: number; reason: string },
): Promise<{ businessPermitRequired: true; version: number }> {
  return request(
    `/approval-cases/${encodeURIComponent(caseId)}/request-business-permit`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

// ---------------------------------------------------------------------------
// Organization accounts (gridgo-api docs/ORGANIZATION_ACCOUNTS_API.md)
// ---------------------------------------------------------------------------

/** Ops / Super Admin. The account with its full dated officer history. */
export async function getOrganization(userId: string): Promise<OrganizationAccount> {
  const result = await request<{ organization: OrganizationAccount }>(
    `/ops/organizations/${encodeURIComponent(userId)}`,
  );
  return result.organization;
}

/**
 * Ops / Super Admin. One audited in-app notice to the organization account
 * (the shared login the current officer uses), never to past officers. Keep
 * one `idempotencyKey` per wording so a retry cannot send it twice.
 */
export async function sendOrganizationNotice(
  userId: string,
  input: { title: string; body: string },
  idempotencyKey: string,
): Promise<{ notificationId: string }> {
  return request(`/ops/organizations/${encodeURIComponent(userId)}/notice`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// Invited staff — Super Admin only (gridgo-api docs/HUB_HANDOVER_API.md)
// ---------------------------------------------------------------------------

export async function listStaffRoles(): Promise<StaffRole[]> {
  const result = await request<{ roles: StaffRole[] }>("/admin/staff/roles");
  return result.roles;
}

export async function createStaffRole(input: StaffRole): Promise<StaffRole> {
  const result = await request<{ role: StaffRole }>("/admin/staff/roles", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.role;
}

export async function listStaffInvites(): Promise<StaffInvite[]> {
  const result = await request<{ invites: StaffInvite[] }>("/admin/staff/invites");
  return result.invites;
}

/** The code comes back once, here, and is never readable again. */
export async function createStaffInvite(input: {
  roleCode: string;
  expiresInDays?: number;
}): Promise<StaffInviteCreated> {
  return request<StaffInviteCreated>("/admin/staff/invites", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Stops an unused code working. A staff member who already joined keeps access. */
export async function revokeStaffInvite(inviteId: string): Promise<void> {
  await request(`/admin/staff/invites/${encodeURIComponent(inviteId)}/revoke`, {
    method: "POST",
  });
}

export async function listStaff(): Promise<StaffMember[]> {
  const result = await request<{ staff: StaffMember[] }>("/admin/staff");
  return result.staff;
}

/** Reassign a role, or suspend (`active: false`) / restore a staff profile. */
export async function updateStaffMember(
  userId: string,
  input: { roleCode: string; active: boolean },
): Promise<StaffMember> {
  const result = await request<{ profile: StaffMember }>(
    `/admin/staff/${encodeURIComponent(userId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.profile;
}

// ---------------------------------------------------------------------------
// Pick-up hub — Operations and Super Admin
// ---------------------------------------------------------------------------

export async function getHub(): Promise<{ hub: HubRecord; sop: string[] }> {
  return request("/ops/hub");
}

/** Newest first; `before` is the previous page's `nextCursor`. */
export async function listHubHandouts(params?: {
  before?: string | null;
  limit?: number;
}): Promise<HubHandoutLog> {
  const q = buildQuery({ before: params?.before, limit: params?.limit });
  return request<HubHandoutLog>(`/ops/hub/handouts${q}`);
}

export async function listHubWaiting(): Promise<HubWaitingOrder[]> {
  const result = await request<{ orders: HubWaitingOrder[] }>("/ops/hub/unclaimed");
  return result.orders;
}

export async function listHubCodeMismatches(): Promise<HubCodeMismatch[]> {
  const result = await request<{ escalations: HubCodeMismatch[] }>(
    "/ops/hub/escalations",
  );
  return result.escalations;
}

/** Ops / Super Admin — supplier or rider only. */
export async function setUserVerification(
  userId: string,
  input: { status: VerificationStatus; reason?: string; note?: string },
): Promise<User> {
  const result = await request<{ user: User }>(`/users/${userId}/verification`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.user;
}

type RoleOrString = User["role"] | string;

// ---------------------------------------------------------------------------
// Zones & fees
// ---------------------------------------------------------------------------

export async function listZones(): Promise<Zone[]> {
  const result = await request<{ zones: Zone[] }>("/zones");
  return result.zones;
}

/** Super Admin only. */
export async function createZone(input: CreateZoneInput): Promise<Zone> {
  const result = await request<{ zone: Zone }>("/zones", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.zone;
}

/** Super Admin only. `zoneId` may be id or code. */
export async function updateZone(zoneId: string, input: UpdateZoneInput): Promise<Zone> {
  const result = await request<{ zone: Zone }>(`/zones/${zoneId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return result.zone;
}

// ---------------------------------------------------------------------------
// Taxonomy
// ---------------------------------------------------------------------------

export async function getTaxonomy(): Promise<Taxonomy> {
  const result = await request<{ taxonomy: Taxonomy }>("/taxonomy");
  return result.taxonomy;
}

export async function listCatalogShops(filters?: {
  categoryCode?: string;
  cursor?: string | null;
}): Promise<{ shops: PublicCatalogShopSummary[]; nextCursor: string | null }> {
  const q = buildQuery({
    categoryCode: filters?.categoryCode,
    cursor: filters?.cursor,
  });
  const result = await request<{
    shops?: PublicCatalogShopSummary[];
    nextCursor?: string | null;
  }>(`/catalog/shops${q}`);
  return {
    shops: result.shops ?? [],
    nextCursor: result.nextCursor ?? null,
  };
}

export async function listAllCatalogShops(
  categoryCode?: string,
): Promise<PublicCatalogShopSummary[]> {
  const shops: PublicCatalogShopSummary[] = [];
  let cursor: string | null = null;
  do {
    const page = await listCatalogShops({ categoryCode, cursor });
    shops.push(...page.shops);
    cursor = page.nextCursor;
  } while (cursor);
  return shops;
}

/**
 * Every shop ranked by what clients said — overall, or within one category,
 * where the shop's cheapest listing price rides beside the stars.
 */
export async function getShopRankings(
  categoryCode?: string | null,
): Promise<ShopRankings> {
  const q = buildQuery({ categoryCode: categoryCode || undefined });
  return request<ShopRankings>(`/admin/shop-rankings${q}`);
}

export async function getCatalogShop(supplierId: string): Promise<PublicCatalogShop> {
  const result = await request<{ shop: PublicCatalogShop }>(
    `/catalog/shops/${encodeURIComponent(supplierId)}`,
  );
  return result.shop;
}

export async function createTaxonomyCategory(input: {
  code: string;
  name: string;
  bestFor?: string;
  sortOrder?: number;
  productFamilyIds?: string[];
  active?: boolean;
}): Promise<TaxonomyCategory> {
  const result = await request<{ category: TaxonomyCategory }>("/taxonomy/categories", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.category;
}

export async function updateTaxonomyCategory(
  idOrCode: string,
  input: {
    name?: string;
    bestFor?: string;
    sortOrder?: number;
    productFamilyIds?: string[];
    active?: boolean;
  },
): Promise<TaxonomyCategory> {
  const result = await request<{ category: TaxonomyCategory }>(
    `/taxonomy/categories/${idOrCode}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.category;
}

/**
 * Super Admin only. The API refuses (409) an entry the build ships
 * (`catalog_entry_shipped`) or one shops, orders, or legacy codes still stand
 * on (`catalog_entry_in_use`, with `usage: CatalogEntryUsage`); nothing cascades.
 */
export async function deleteTaxonomyCategory(
  idOrCode: string,
): Promise<TaxonomyDeleteResult> {
  return request<TaxonomyDeleteResult>(
    `/taxonomy/categories/${encodeURIComponent(idOrCode)}`,
    { method: "DELETE" },
  );
}

export async function createTaxonomySubcategory(input: {
  code: string;
  name: string;
  categoryCode: string;
  examples?: string[];
  sortOrder?: number;
  active?: boolean;
}): Promise<TaxonomySubcategory> {
  const result = await request<{ subcategory: TaxonomySubcategory }>(
    "/taxonomy/subcategories",
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.subcategory;
}

export async function updateTaxonomySubcategory(
  idOrCode: string,
  input: {
    name?: string;
    categoryCode?: string;
    examples?: string[];
    sortOrder?: number;
    active?: boolean;
  },
): Promise<TaxonomySubcategory> {
  const result = await request<{ subcategory: TaxonomySubcategory }>(
    `/taxonomy/subcategories/${idOrCode}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.subcategory;
}

/** Super Admin only; same refusals as `deleteTaxonomyCategory`. */
export async function deleteTaxonomySubcategory(
  idOrCode: string,
): Promise<TaxonomyDeleteResult> {
  return request<TaxonomyDeleteResult>(
    `/taxonomy/subcategories/${encodeURIComponent(idOrCode)}`,
    { method: "DELETE" },
  );
}

export async function createTaxonomyMaterial(input: {
  code: string;
  name: string;
  categoryCodes?: string[];
  active?: boolean;
}): Promise<TaxonomyMaterial> {
  const result = await request<{ material: TaxonomyMaterial }>("/taxonomy/materials", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.material;
}

export async function updateTaxonomyMaterial(
  idOrCode: string,
  input: {
    name?: string;
    categoryCodes?: string[];
    active?: boolean;
  },
): Promise<TaxonomyMaterial> {
  const result = await request<{ material: TaxonomyMaterial }>(
    `/taxonomy/materials/${idOrCode}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.material;
}

export async function createTaxonomyFinish(input: {
  code: string;
  name: string;
  categoryCodes?: string[];
  active?: boolean;
}): Promise<TaxonomyFinish> {
  const result = await request<{ finish: TaxonomyFinish }>("/taxonomy/finishes", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.finish;
}

export async function updateTaxonomyFinish(
  idOrCode: string,
  input: {
    name?: string;
    categoryCodes?: string[];
    active?: boolean;
  },
): Promise<TaxonomyFinish> {
  const result = await request<{ finish: TaxonomyFinish }>(
    `/taxonomy/finishes/${idOrCode}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.finish;
}

// ---------------------------------------------------------------------------
// Supplier services
// ---------------------------------------------------------------------------

export async function listSupplierServices(filters?: {
  supplierId?: string;
  state?: string;
}): Promise<SupplierService[]> {
  const q = buildQuery({
    supplierId: filters?.supplierId,
    state: filters?.state,
  });
  const result = await request<{ services: SupplierService[] }>(`/supplier-services${q}`);
  return result.services;
}

export async function getSupplierService(serviceId: string): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>(
    `/supplier-services/${serviceId}`,
  );
  return result.service;
}

export async function createSupplierService(
  input: CreateSupplierServiceInput,
): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>("/supplier-services", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.service;
}

export async function updateSupplierService(
  serviceId: string,
  input: UpdateSupplierServiceInput,
): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>(
    `/supplier-services/${serviceId}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.service;
}

export async function submitSupplierService(serviceId: string): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>(
    `/supplier-services/${serviceId}/submit`,
    { method: "POST" },
  );
  return result.service;
}

export async function verifySupplierService(
  serviceId: string,
  input?: { reason?: string },
): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>(
    `/supplier-services/${serviceId}/verify`,
    { method: "POST", body: JSON.stringify(input ?? {}) },
  );
  return result.service;
}

export async function suspendSupplierService(
  serviceId: string,
  input: { reason: string },
): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>(
    `/supplier-services/${serviceId}/suspend`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.service;
}

export async function withdrawSupplierService(
  serviceId: string,
): Promise<SupplierService> {
  const result = await request<{ service: SupplierService }>(
    `/supplier-services/${serviceId}/withdraw`,
    { method: "POST" },
  );
  return result.service;
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

export async function getEligibleSuppliers(
  orderId: string,
): Promise<EligibleSuppliersResult> {
  return request(`/orders/${orderId}/eligible-suppliers`);
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

export async function listClaims(filters?: {
  orderId?: string;
  status?: string;
}): Promise<Claim[]> {
  const q = buildQuery({
    orderId: filters?.orderId,
    status: filters?.status,
  });
  const result = await request<{ claims: Claim[] }>(`/claims${q}`);
  return result.claims;
}

export async function getClaim(claimId: string): Promise<Claim> {
  const result = await request<{ claim: Claim }>(`/claims/${claimId}`);
  return result.claim;
}

export async function createClaim(input: {
  orderId: string;
  reason: string;
  /** When false, claim is raised without hold (status `open`). Default holds. */
  hold?: boolean;
}): Promise<Claim> {
  const result = await request<{ claim: Claim }>("/claims", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.claim;
}

export async function holdClaim(
  claimId: string,
  input: { reason: string },
): Promise<Claim> {
  const result = await request<{ claim: Claim }>(`/claims/${claimId}/hold`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.claim;
}

export async function releaseClaim(
  claimId: string,
  input: { reason: string },
): Promise<Claim> {
  const result = await request<{ claim: Claim }>(`/claims/${claimId}/release`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.claim;
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

export async function listIssues(filters?: {
  orderId?: string;
  status?: string;
}): Promise<Issue[]> {
  const q = buildQuery({
    orderId: filters?.orderId,
    status: filters?.status,
  });
  const result = await request<{ issues: Issue[] }>(`/issues${q}`);
  return result.issues ?? [];
}

export async function getIssue(issueId: string): Promise<Issue> {
  const result = await request<{ issue: Issue }>(`/issues/${issueId}`);
  return result.issue;
}

/** Client only, while order is `issue_window_open`. Auto-creates a payout hold. */
export async function reportOrderIssue(
  orderId: string,
  input: { description?: string; reason?: string; kind?: string },
): Promise<{ issue: Issue; claim: Claim }> {
  return request(`/orders/${orderId}/issues`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function resolveIssue(
  issueId: string,
  input: {
    resolution?: string;
    reason?: string;
    status?: "resolved" | "dismissed";
    releasePayout?: boolean;
    /** Required once the case carries a fault decision (`409 issue_stale`). */
    expectedVersion?: number;
  },
): Promise<Issue> {
  const result = await request<{ issue: Issue }>(`/issues/${issueId}/resolve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.issue;
}

/**
 * Ops / Super Admin. Records a human fault and remedy finding on a problem
 * report. Moves no money and changes no claim. GRIDGO funding above ₱1,000
 * recorded by Operations waits for Super Admin (`status: awaiting_approval`).
 */
export async function recordIssueDecision(
  issueId: string,
  input: {
    expectedVersion: number;
    fault: FaultParty;
    remedy: FaultRemedy;
    reason: string;
    evidenceIds: string[];
    alternativesReason?: string;
    costMinor: number;
    gridgoCostMinor: number;
  },
): Promise<Issue> {
  const result = await request<{ issue: Issue }>(
    `/issues/${encodeURIComponent(issueId)}/decision`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.issue;
}

/** Super Admin. Approves only the current pending decision. */
export async function approveIssueDecision(
  issueId: string,
  input: { expectedVersion: number; decisionId: string; reason: string },
): Promise<Issue> {
  const result = await request<{ issue: Issue }>(
    `/issues/${encodeURIComponent(issueId)}/approve-decision`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.issue;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

/**
 * The full log is Super Admin only. Operations may read only its workspace
 * records: `action` of `order.production_override`, `order.transition_refused`,
 * `file.early_delete` or `file.retention_delete`, or `entityType: "file"` with
 * an `entityId`; any other scope is `403`. `__tests__/ops-audit-scope.test.ts`
 * holds the call sites outside the admin tree to that.
 */
export async function listAudit(filters?: {
  entityType?: string;
  entityId?: string;
  orderId?: string;
  actorId?: string;
  action?: string;
  limit?: number;
}): Promise<AuditEntry[]> {
  const q = buildQuery({
    entityType: filters?.entityType,
    entityId: filters?.entityId,
    orderId: filters?.orderId,
    actorId: filters?.actorId,
    action: filters?.action,
    limit: filters?.limit,
  });
  const result = await request<{ audit: AuditEntry[] }>(`/audit${q}`);
  return result.audit;
}

/** Search, filters and paging the permanent log accepts (AUDIT_API.md). */
export type AuditPageQuery = {
  settingsSection?: "supplierOnboarding";
  q?: string;
  person?: string;
  actorId?: string;
  action?: string;
  orderId?: string;
  entityType?: string;
  entityId?: string;
  /** UTC date or timestamp; inclusive. */
  from?: string;
  /** UTC date or timestamp; inclusive. */
  to?: string;
  limit?: number;
  offset?: number;
};

function auditPage(
  body: { audit?: AuditEntry[]; limit?: number; offset?: number; nextOffset?: number | null },
  query: AuditPageQuery,
): AuditPage {
  const legacy = !("nextOffset" in body);
  return {
    audit: body.audit ?? [],
    limit: body.limit ?? query.limit ?? 100,
    offset: body.offset ?? query.offset ?? 0,
    nextOffset: legacy ? null : (body.nextOffset ?? null),
    legacy,
  };
}

/**
 * Super Admin. One page of the whole log, newest first, with every filter
 * applied by the API. The Audit log screen only; Operations is refused.
 */
export async function listAuditPage(query: AuditPageQuery = {}): Promise<AuditPage> {
  const body = await request<Parameters<typeof auditPage>[0]>(
    `/audit${buildQuery({ ...query })}`,
  );
  return auditPage(body, query);
}

/**
 * Ops / Super Admin. One order's entries, including shared basket payment
 * and file records. The API scopes Operations to the correction and deletion
 * records, so this is safe from either tree. Unknown order: `404 order_not_found`.
 */
export async function listOrderAudit(
  orderId: string,
  query: Omit<AuditPageQuery, "orderId"> = {},
): Promise<AuditPage> {
  const body = await request<Parameters<typeof auditPage>[0]>(
    `/orders/${encodeURIComponent(orderId)}/audit${buildQuery({ ...query })}`,
  );
  return auditPage(body, query);
}

/**
 * The log as the API's CSV (its quoting and formula escaping), every page.
 * `to` must be pinned by the caller so new entries cannot move the pages;
 * pages follow `X-Next-Offset`, and each repeats the header, so later headers
 * are dropped. `onPage` hears how many pages have arrived.
 */
export async function downloadAuditCsv(
  query: AuditPageQuery & { to: string },
  options: { orderId?: string; onPage?: (pages: number) => void } = {},
): Promise<Blob> {
  const base = options.orderId ? `/orders/${encodeURIComponent(options.orderId)}/audit` : "/audit";
  const parts: string[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const path = `${base}${buildQuery({ ...query, limit: 5000, offset, format: "csv" })}`;
    const page: { text: string; next: number | null } = await withRequestDeadline(
      undefined,
      async (signal) => {
        const res = await send(path, {}, signal, "text/csv");
        const text = await res.text();
        if (!res.ok) throw failed(path, res.status, parseBody(text), turnOf(res));
        const header = res.headers.get("X-Next-Offset");
        const next = header === null || header === "" ? null : Number(header);
        return { text, next: Number.isSafeInteger(next) ? next : null };
      },
    );
    parts.push(parts.length === 0 ? page.text : page.text.replace(/^[^\n]*\n/, ""));
    options.onPage?.(parts.length);
    offset = page.next !== null && page.next > offset ? page.next : null;
  }
  return new Blob(parts, { type: "text/csv;charset=utf-8" });
}

// ---------------------------------------------------------------------------
// Dispatch (ops visibility + location read used by portal)
// ---------------------------------------------------------------------------

export async function listDispatchOffers(): Promise<Order[]> {
  const result = await request<{ offers: Order[] }>("/dispatch/offers");
  return normalizeOrders(result.offers);
}

export async function getDispatchLocation(orderId: string): Promise<LocationPing | null> {
  const result = await request<{ ping: LocationPing | null }>(
    `/dispatch/${orderId}/location`,
  );
  return result.ping;
}

export async function listRiderLocations(): Promise<RiderLocation[]> {
  const result = await request<{ riders: RiderLocation[] }>("/ops/riders/locations");
  return result.riders;
}

/**
 * Ops/Super Admin. The current assignment's freshness and up to 100 recent
 * receive gaps, coordinate-free (gridgo-api#229).
 */
export async function getLocationDiagnostics(orderId: string): Promise<LocationDiagnostics> {
  return request<LocationDiagnostics>(
    `/ops/orders/${encodeURIComponent(orderId)}/location-diagnostics`,
  );
}

/** Rider only — included so the client surface is complete. */
export async function acceptDispatchOffer(orderId: string): Promise<Order> {
  const result = await request<{ order: Order }>(`/dispatch/${orderId}/accept`, {
    method: "POST",
  });
  return normalizeOrder(result.order);
}

/** Rider only. */
export async function postDispatchLocation(
  orderId: string,
  input: { lat: number; lng: number; accuracy?: number | null },
): Promise<LocationPing> {
  const result = await request<{ ping: LocationPing }>(`/dispatch/${orderId}/location`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.ping;
}

/**
 * Rider only. Records delivery evidence and atomically opens the issue window.
 * Requires a settled balance (confirmed, or `not_required` on an order paid up
 * front) and a delivered Proof of Fulfilment on the order.
 */
export async function recordDelivery(
  orderId: string,
  input: { evidenceFileId: string; evidenceType?: "photo" | "signature" },
): Promise<Order> {
  const result = await request<{ order: Order }>(`/dispatch/${orderId}/delivery`, {
    method: "POST",
    body: JSON.stringify({ evidenceType: "photo", ...input }),
  });
  return normalizeOrder(result.order);
}

// ---------------------------------------------------------------------------
// Shop listings — /me/catalog-items. Contract: gridgo-api docs/SUPPLIER_CATALOG_API.md
// ---------------------------------------------------------------------------

function versioned(version: number | null, body?: Record<string, unknown>): RequestInit {
  const headers: Record<string, string> = {};
  if (version != null) headers["If-Match"] = String(version);
  const payload =
    body == null
      ? version != null
        ? { expectedVersion: version }
        : undefined
      : { ...body, ...(version != null ? { expectedVersion: version } : {}) };
  return {
    headers,
    body: payload ? JSON.stringify(payload) : undefined,
  };
}

export type CatalogListQuery = {
  q?: string | null;
  sort?: string | null;
  subcategoryCode?: string | null;
  active?: boolean | null;
  limit?: number | null;
  cursor?: string | null;
};

export async function listCatalogItems(query: CatalogListQuery = {}): Promise<unknown> {
  const params = new URLSearchParams();
  const q = (query.q ?? "").trim();
  if (q) params.set("q", q);
  if (query.sort) params.set("sort", query.sort);
  if (query.subcategoryCode) params.set("subcategoryCode", query.subcategoryCode);
  if (query.active != null) params.set("active", query.active ? "true" : "false");
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.cursor) params.set("cursor", query.cursor);
  const search = params.toString();
  return request<unknown>(`/me/catalog-items${search ? `?${search}` : ""}`);
}

export async function getCatalogItem(itemId: string): Promise<unknown> {
  return request<unknown>(`/me/catalog-items/${encodeURIComponent(itemId)}`);
}

/** Staff index of every shop's listings. Shop is on each row. */
export type StaffCatalogQuery = {
  q?: string | null;
  subcategoryCode?: string | null;
  supplierId?: string | null;
  minPriceMinor?: number | null;
  maxPriceMinor?: number | null;
  /** Only listings whose shop is asked to check their production time. */
  productionTimeReview?: "required" | null;
  limit?: number | null;
  cursor?: string | null;
};

export async function listStaffCatalogItems(
  query: StaffCatalogQuery = {},
): Promise<unknown> {
  const params = new URLSearchParams();
  const q = (query.q ?? "").trim();
  if (q) params.set("q", q);
  if (query.subcategoryCode) params.set("subcategoryCode", query.subcategoryCode);
  if (query.supplierId) params.set("supplierId", query.supplierId);
  if (query.minPriceMinor != null)
    params.set("minPriceMinor", String(query.minPriceMinor));
  if (query.maxPriceMinor != null)
    params.set("maxPriceMinor", String(query.maxPriceMinor));
  if (query.productionTimeReview) params.set("productionTimeReview", query.productionTimeReview);
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.cursor) params.set("cursor", query.cursor);
  const search = params.toString();
  return request<unknown>(`/ops/catalog-items${search ? `?${search}` : ""}`);
}

/**
 * Ops / Super Admin. Draft cart pages that fall in a colour tier their shop
 * has not priced (up to 100). Read through `readColourPriceChecks`.
 */
export async function listColourPriceChecks(): Promise<unknown> {
  return request<unknown>("/ops/colour-price-checks");
}

/**
 * Ops / Super Admin. Express price discussions that ended (agreed, disagreed
 * or timed out), newest first. Read through `readPriceChangesPage`.
 */
export async function listExpressPriceChanges(options: {
  limit: number;
  offset: number;
  includeReviewData?: boolean;
}): Promise<unknown> {
  const path = `/ops/express/price-changes?limit=${options.limit}&offset=${options.offset}`;
  return request<unknown>(options.includeReviewData ? withReviewData(path) : path);
}

/**
 * The Express "File replaced" log (gridgo-api#532), newest first, for
 * Operations and Super Admin. Read through `readFileReplacementsPage`.
 */
export async function listExpressFileReplacements(options: {
  limit: number;
  offset: number;
  includeReviewData?: boolean;
}): Promise<unknown> {
  const path = `/ops/express/file-replacements?limit=${options.limit}&offset=${options.offset}`;
  return request<unknown>(options.includeReviewData ? withReviewData(path) : path);
}

export async function getStaffCatalogItem(itemId: string): Promise<unknown> {
  return request<unknown>(`/ops/catalog-items/${encodeURIComponent(itemId)}`);
}

export async function suspendStaffCatalogItem(
  itemId: string,
  reason: string,
): Promise<unknown> {
  return request<unknown>(`/catalog-items/${encodeURIComponent(itemId)}/suspend`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function restoreStaffCatalogItem(itemId: string): Promise<unknown> {
  return request<unknown>(`/catalog-items/${encodeURIComponent(itemId)}/restore`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// ---------------------------------------------------------------------------
// Listing review (gridgo-api#154). Contract: gridgo-api
// docs/SUPPLIER_CATALOG_API.md#listing-review-and-product-type-picker
// ---------------------------------------------------------------------------

export type ReviewQueueStatus = "pending" | "approved" | "needs_revision";

/** Up to 50 listings in one review state; `after` is the last item id read. */
export async function listCatalogReviews(
  status: ReviewQueueStatus = "pending",
  after?: string | null,
): Promise<unknown> {
  const params = new URLSearchParams({ status });
  if (after) params.set("after", after);
  return request<unknown>(`/ops/catalog-reviews?${params.toString()}`);
}

export type CatalogReviewDecision =
  | { status: "approved"; photosUnbranded: true }
  /**
   * Only for a template price check on a product that shows GRIDGO's stock
   * photos alone (`skipsPhotoChecks` in `@/lib/listing-review`): there is no
   * shop photo to attest, and the API accepts the approval without it.
   */
  | { status: "approved" }
  | { status: "needs_revision"; reason: string };

export async function decideCatalogReview(
  itemId: string,
  expectedVersion: number,
  decision: CatalogReviewDecision,
): Promise<unknown> {
  return request<unknown>(`/ops/catalog-reviews/${encodeURIComponent(itemId)}/decision`, {
    method: "POST",
    body: JSON.stringify({ expectedVersion, ...decision }),
  });
}

/** The approved version clients see now, for comparing a pending change. */
export async function getStaffPublicCatalogItem(itemId: string): Promise<unknown> {
  return request<unknown>(`/ops/catalog/items/${encodeURIComponent(itemId)}`);
}

export async function listProductTypeRequests(
  status?: ReviewQueueStatus | null,
  after?: string | null,
): Promise<unknown> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (after) params.set("after", after);
  const search = params.toString();
  return request<unknown>(`/ops/product-type-requests${search ? `?${search}` : ""}`);
}

// ---------------------------------------------------------------------------
// Featured Prints, the client Home row (gridgo-client#239). Contract: gridgo-api
// docs/FEATURED_PRINTS_API.md. Operations and Super Admin read and replace it.
// ---------------------------------------------------------------------------

export async function getFeaturedPrints(): Promise<unknown> {
  return request<unknown>("/admin/featured-prints");
}

/** Replaces the whole ordered list; a stale `expectedVersion` is `409`. */
export async function saveFeaturedPrints(input: {
  expectedVersion: number;
  catalogItemIds: string[];
  reason: string;
}): Promise<unknown> {
  return request<unknown>("/admin/featured-prints", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export type ProductTypeDecision =
  | { status: "approved"; code: string }
  | { status: "needs_revision"; reason: string };

export async function decideProductTypeRequest(
  requestId: string,
  expectedVersion: number,
  decision: ProductTypeDecision,
): Promise<unknown> {
  return request<unknown>(
    `/ops/product-type-requests/${encodeURIComponent(requestId)}/decision`,
    { method: "POST", body: JSON.stringify({ expectedVersion, ...decision }) },
  );
}

/** Send a listing (back) to Operations. Fails `409 listing_incomplete` with `blockers`. */
export async function submitCatalogItemForReview(
  itemId: string,
  version: number | null,
): Promise<unknown> {
  return request<unknown>(`/me/catalog-items/${encodeURIComponent(itemId)}/submit`, {
    method: "POST",
    ...versioned(version, {}),
  });
}

/** Whether matching can use each of this shop's listings, and the missing steps. */
/**
 * The Owner's verification summary, papers and ledger (gridgo-api#411,
 * `SUPPLIER_VERIFICATION_API.md`). Staff are refused; an older API answers
 * 404. Read it through `readShopVerification` in `src/lib/shop-verification.ts`.
 */
export async function getMySupplierVerification(): Promise<unknown> {
  return request<unknown>("/me/supplier-verification");
}

/**
 * Operations / Super Admin: shops on the verification queue, with their
 * papers, days left, the amount paid before verification and money to
 * recover. `status` is the approval status (default pending). No decision
 * history here; decisions stay on `/approval-cases` (Super Admin).
 */
export async function listSupplierVerificationQueue(
  params: { status?: string; cursor?: string | null } = {},
): Promise<unknown> {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.cursor) search.set("cursor", params.cursor);
  const qs = search.toString();
  return request<unknown>(`/ops/supplier-verification${qs ? `?${qs}` : ""}`);
}

/** One shop on the verification queue, with its verification ledger. */
export async function getSupplierVerificationDetail(supplierId: string): Promise<unknown> {
  return request<unknown>(`/ops/supplier-verification/${encodeURIComponent(supplierId)}`);
}

/**
 * A home printer's staff record (gridgo-api `HOME_PRINTERS_API.md`): level,
 * pause, weekly jobs, the private pin and the current evidence file ids.
 * `404 home_printer_not_found` (or a 404 from an API without the route) means
 * the supplier is not a home printer. Operations and Super Admin.
 */
export async function getHomePrinter(supplierId: string): Promise<unknown> {
  return request<unknown>(`/ops/home-printers/${encodeURIComponent(supplierId)}`);
}

/**
 * Grant Starter after reading the ID: the date of birth the reviewer read and
 * the current Starter evidence file ids they looked at. Audited; never grants
 * Verified. Operations and Super Admin.
 */
export async function approveHomeStarter(
  supplierId: string,
  body: { expectedVersion: number; dateOfBirth: string; reviewedFileIds: string[] },
): Promise<unknown> {
  return request<unknown>(`/ops/home-printers/${encodeURIComponent(supplierId)}/starter`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getSupplierReadiness(): Promise<unknown> {
  return request<unknown>("/me/supplier-readiness");
}

export async function listMySupplierServices(): Promise<unknown> {
  return request<unknown>("/me/supplier-services");
}

export async function createCatalogItem(body: Record<string, unknown>): Promise<unknown> {
  return request<unknown>("/me/catalog-items", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateCatalogItem(
  itemId: string,
  version: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(`/me/catalog-items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    ...versioned(version, body),
  });
}

/**
 * The dates a client would be offered if this listing took `choice`, before
 * it is saved. Advisory; read through `normalizePreview`. Contract: "Preview
 * before saving" in gridgo-api docs/SCHEDULING_API.md.
 */
export async function previewProductionTime(
  itemId: string,
  choice: ProductionTimeChoice,
  days?: number,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/production-time-preview?${previewParams(choice, days)}`,
  );
}

/**
 * One production time on every listing the shop has, hidden and drafts
 * included. `expectedVersions` names each of them; a stale or missing one is
 * `409 catalog_items_stale` and nothing changes.
 */
export async function applyProductionTimeToAll(
  productionTime: ProductionTimeChoice,
  expectedVersions: Record<string, number>,
): Promise<unknown> {
  return request<unknown>("/me/catalog-items/production-time", {
    method: "POST",
    body: JSON.stringify({ productionTime, expectedVersions }),
  });
}

export async function deleteCatalogItem(
  itemId: string,
  version: number | null,
): Promise<unknown> {
  return request<unknown>(`/me/catalog-items/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
    ...versioned(version),
  });
}

export async function putCatalogItemFileFormats(
  itemId: string,
  version: number | null,
  mode: "inherit" | "override",
  formatCodes: string[],
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/file-formats`,
    {
      method: "PUT",
      ...versioned(version, { mode, formatCodes }),
    },
  );
}

export async function createCatalogOptionGroup(
  itemId: string,
  itemVersion: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/option-groups`,
    {
      method: "POST",
      ...versioned(itemVersion, body),
    },
  );
}

export async function updateCatalogOptionGroup(
  itemId: string,
  groupId: string,
  groupVersion: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/option-groups/${encodeURIComponent(groupId)}`,
    { method: "PATCH", ...versioned(groupVersion, body) },
  );
}

export async function deleteCatalogOptionGroup(
  itemId: string,
  groupId: string,
  groupVersion: number | null,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/option-groups/${encodeURIComponent(groupId)}`,
    { method: "DELETE", ...versioned(groupVersion) },
  );
}

export async function createCatalogOption(
  groupId: string,
  groupVersion: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-option-groups/${encodeURIComponent(groupId)}/options`,
    {
      method: "POST",
      ...versioned(groupVersion, body),
    },
  );
}

export async function updateCatalogOption(
  groupId: string,
  optionId: string,
  groupVersion: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-option-groups/${encodeURIComponent(groupId)}/options/${encodeURIComponent(optionId)}`,
    { method: "PATCH", ...versioned(groupVersion, body) },
  );
}

export async function deleteCatalogOption(
  groupId: string,
  optionId: string,
  groupVersion: number | null,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-option-groups/${encodeURIComponent(groupId)}/options/${encodeURIComponent(optionId)}`,
    { method: "DELETE", ...versioned(groupVersion) },
  );
}

export async function listCatalogItemPrepSteps(itemId: string): Promise<unknown> {
  return request<unknown>(`/me/catalog-items/${encodeURIComponent(itemId)}/prep-steps`);
}

export async function createCatalogItemPrepStep(
  itemId: string,
  version: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(`/me/catalog-items/${encodeURIComponent(itemId)}/prep-steps`, {
    method: "POST",
    ...versioned(version, body),
  });
}

export async function updateCatalogItemPrepStep(
  itemId: string,
  stepId: string,
  version: number | null,
  body: Record<string, unknown>,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/prep-steps/${encodeURIComponent(stepId)}`,
    { method: "PATCH", ...versioned(version, body) },
  );
}

export async function deleteCatalogItemPrepStep(
  itemId: string,
  stepId: string,
  version: number | null,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/prep-steps/${encodeURIComponent(stepId)}`,
    { method: "DELETE", ...versioned(version) },
  );
}

/** The complete id list, in the order a client should read the steps. */
export async function reorderCatalogItemPrepSteps(
  itemId: string,
  version: number | null,
  stepIds: string[],
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/prep-steps/reorder`,
    { method: "POST", ...versioned(version, { stepIds }) },
  );
}

export async function listListingStarters(subcategoryCode: string): Promise<unknown> {
  const q = buildQuery({ subcategoryCode });
  return request<unknown>(`/listing-starters${q}`);
}

export async function listAcceptedFileFormats(q?: string): Promise<
  Array<{
    code: string;
    displayName: string;
    inputKind: "file" | "url";
    uploadable?: boolean;
  }>
> {
  const search = buildQuery({ q });
  const result = await request<{
    formats?: Array<{
      code: string;
      displayName: string;
      inputKind: "file" | "url";
      uploadable?: boolean;
    }>;
  }>(`/accepted-file-formats${search}`);
  return result.formats ?? [];
}

export async function uploadCatalogItemPhoto(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "catalog_item_photo");
  body.append("file", file);
  const result = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return result.file;
}

export async function attachCatalogItemPhoto(
  fileId: string,
  catalogItemId: string,
  sortOrder: number,
  altText?: string,
): Promise<unknown> {
  const payload: Record<string, unknown> = { catalogItemId, sortOrder };
  if (altText) payload.altText = altText;
  return request<unknown>(`/files/${encodeURIComponent(fileId)}/attach`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Board order of the samples that stay. The first id is the wide sample.
 * A shorter list takes the missing photos off the listing. The stored files
 * stay; this does not call file DELETE.
 */
export async function reorderCatalogPhotos(
  itemId: string,
  fileIds: string[],
  expectedVersion: number,
): Promise<unknown> {
  return request<unknown>(
    `/me/catalog-items/${encodeURIComponent(itemId)}/photos/reorder`,
    {
      method: "POST",
      ...versioned(expectedVersion, { fileIds }),
    },
  );
}

// ---------------------------------------------------------------------------
// Public issue reports — Operations and Super Admin
// ---------------------------------------------------------------------------

/**
 * Newest first; `status` null lists every status. `limit` (API cap 500) and
 * `before` (the id of the last report already shown) page the list; `counts`
 * are always the totals per status and `triageCounts` the triage totals,
 * whatever the filters.
 */
export async function listIssueReports(
  status: IssueReportStatus | "priorities" | null,
  page: { limit?: number; before?: string | null } = {},
  filters: IssueReportListFilters = {},
): Promise<{ reports: IssueReport[]; counts: IssueReportCounts; triageCounts?: IssueReportTriageCounts }> {
  return request(
    `/ops/issue-reports${buildQuery({
      status: status === "priorities" || status === null ? undefined : status,
      priority: status === "priorities" || filters.priority ? "true" : undefined,
      since: filters.since || undefined,
      limit: page.limit,
      before: page.before,
      validity: filters.validity?.length ? filters.validity.join(",") : undefined,
      triageCategory: filters.triageCategory?.length ? filters.triageCategory.join(",") : undefined,
      label: filters.label || undefined,
      aiReviewed: filters.aiReviewed === undefined ? undefined : String(filters.aiReviewed),
    })}`,
  );
}

/** One report, wherever it sits; the same projection as the list. */
export async function getIssueReport(id: string): Promise<IssueReport> {
  return request<IssueReport>(`/ops/issue-reports/${encodeURIComponent(id)}`);
}

/** Workflow, priority and triage are separate writes; the API refuses a mix. */
export async function updateIssueReport(
  id: string,
  input:
    | {
        status: IssueReportStatus;
        publishedIn?: string | null;
        trackerIssueUrl?: string | null;
      }
    | { priority: boolean }
    | { triage: IssueReportTriageInput },
): Promise<IssueReport> {
  return request<IssueReport>(`/ops/issue-reports/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/**
 * Staff confirm a real bug (Operations and Super Admin). Idempotent; the
 * first call marks it valid and a bug and decides the reporter's one-time
 * voucher. `409 issue_report_not_confirmable` (spam or duplicate),
 * `403 issue_report_self_confirmation` (the confirmer sent it).
 */
export async function confirmIssueReportBug(id: string): Promise<IssueReport> {
  return request<IssueReport>(`/ops/issue-reports/${encodeURIComponent(id)}/confirm-bug`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// ---------------------------------------------------------------------------
// Super Admin Tracker — the captain's sheet, read from GitHub issues by the
// API. Super Admin only; `503 tracker_not_configured` until the server has
// its GitHub token. Contract: gridgo-api docs/TRACKER_API.md.
// ---------------------------------------------------------------------------

/** The tracker's own file purpose: PNG, JPEG, WebP or PDF, 10 MB, 6 per decision. */
export const TRACKER_ATTACHMENT_PURPOSE = "tracker_decision";

function trackerItemPath(item: Pick<TrackerItem, "repo" | "number">): string {
  return `/admin/tracker/${encodeURIComponent(item.repo)}/${encodeURIComponent(String(item.number))}`;
}

/** Writes answer the updated item, bare or as `{ item }`. */
function unwrapTrackerItem(result: TrackerItem | { item: TrackerItem }): TrackerItem {
  return "item" in result ? result.item : result;
}

/** Every tracker item, in report order. `refresh` skips the API's 60 s GitHub cache. */
export async function getTracker(options?: { refresh?: boolean }): Promise<TrackerBoard> {
  return request<TrackerBoard>(
    `/admin/tracker${buildQuery({ refresh: options?.refresh ? 1 : undefined })}`,
  );
}

/** Sets a shared priority label without changing workflow state. */
export async function setTrackerPriority(
  item: Pick<TrackerItem, "repo" | "number">,
  priority: boolean,
): Promise<TrackerItem> {
  return unwrapTrackerItem(
    await request<TrackerItem | { item: TrackerItem }>(
      `${trackerItemPath(item)}/priority`,
      { method: "PATCH", body: JSON.stringify({ priority }) },
    ),
  );
}

/** Stores one status label on the GitHub issue (and closes/reopens it). */
export async function setTrackerStatus(
  item: Pick<TrackerItem, "repo" | "number">,
  input: { status: TrackerStatus; note?: string },
): Promise<TrackerItem> {
  const payload: { status: TrackerStatus; note?: string } = { status: input.status };
  const note = input.note?.trim();
  if (note) payload.note = note;
  const result = await request<TrackerItem | { item: TrackerItem }>(
    `${trackerItemPath(item)}/status`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return unwrapTrackerItem(result);
}

/** Upload one decision attachment. The upload alone files nothing. */
export async function uploadTrackerAttachment(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", TRACKER_ATTACHMENT_PURPOSE);
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

/** Only while the item is `needs-decision`; firstmate is told straight away. */
export async function recordTrackerDecision(
  item: Pick<TrackerItem, "repo" | "number">,
  input: RecordTrackerDecisionInput,
): Promise<TrackerItem> {
  const payload: RecordTrackerDecisionInput = { text: input.text };
  if (input.attachmentIds?.length) payload.attachmentIds = input.attachmentIds;
  if (input.status) payload.status = input.status;
  const result = await request<TrackerItem | { item: TrackerItem }>(
    `${trackerItemPath(item)}/decisions`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  return unwrapTrackerItem(result);
}

/** A short-lived signed link to one decision attachment. Fetch it on click. */
export async function getTrackerAttachmentUrl(
  decisionId: string,
  attachmentId: string,
): Promise<string> {
  const result = await request<{ url: string }>(
    `/admin/tracker/decisions/${encodeURIComponent(decisionId)}/attachments/${encodeURIComponent(attachmentId)}`,
  );
  return result.url;
}

// ---------------------------------------------------------------------------
// Client refunds (gridgo-api/docs/REFUNDS_API.md)
//
// Approval reserves money; it never sends any. Operations pays by hand to the
// client's own receiving QR and records the wallet screenshot as transfer
// evidence. Every write carries an `Idempotency-Key` (a retry with the same
// key and body replays the saved answer) and, on an existing request, the
// `expectedVersion` the screen was showing (`409 refund_stale` otherwise).
// ---------------------------------------------------------------------------

/** A fresh opaque key for one refund command. Reuse it only to retry the same body. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
}

function refundCommand(key: string, body: Record<string, unknown>): RequestInit {
  return {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(body),
  };
}

async function refundWrite(
  path: string,
  key: string,
  body: Record<string, unknown>,
): Promise<RefundRequest> {
  const result = await request<{ refund: RefundRequest }>(path, refundCommand(key, body));
  return result.refund;
}

// ---------------------------------------------------------------------------
// Delivery pin (gridgo-api docs/DELIVERY_PIN_API.md)
//
// Operations' only writes on a pin: verifying or rejecting the client's QR
// transfer for a dearer pin. Each carries an `Idempotency-Key` and the
// `expectedVersion` of the pin on screen (`409 delivery_pin_stale` otherwise).
// A cheaper pin's credit is paid through the refund case, never `/settle`.
// ---------------------------------------------------------------------------

async function deliveryPinWrite(
  orderId: string,
  action: "confirm" | "reject",
  key: string,
  body: Record<string, unknown>,
): Promise<DeliveryPin> {
  const result = await request<{ deliveryPin: DeliveryPin }>(
    `/orders/${encodeURIComponent(orderId)}/delivery-pin/payment/${action}`,
    refundCommand(key, body),
  );
  return result.deliveryPin;
}

/** Verify the exact surcharge: applies the new pin in the same step. */
export async function confirmDeliveryPinPayment(
  orderId: string,
  input: { expectedVersion: number; amountMinor: number; reason: string },
  key: string,
): Promise<DeliveryPin> {
  return deliveryPinWrite(orderId, "confirm", key, input);
}

/** No matching transfer: the original pin stays and the client may send a new proof. */
export async function rejectDeliveryPinPayment(
  orderId: string,
  input: { expectedVersion: number; reason: string },
  key: string,
): Promise<DeliveryPin> {
  return deliveryPinWrite(orderId, "reject", key, input);
}

// ---------------------------------------------------------------------------
// Special instructions and change requests (gridgo-api docs/ORDER_CHANGES_API.md)
//
// The shop asks; the client answers and pays; Operations and Super Admin
// verify or reject the client's transfer. Every write carries an
// `Idempotency-Key` (one per body: a retry replays the first answer) and every
// action on an existing request its `expectedVersion`.
// ---------------------------------------------------------------------------

export type OrderChangeInput = {
  /** Omitted only on an older order without lines. */
  lineItemId?: string;
  reason: string;
  proposedSpec?: string;
  /**
   * The shop's extra. On a colour correction the server derives it from the
   * corrected pages; when sent it must match.
   */
  extraPrincipalMinor?: number;
  /**
   * Every selected original page exactly once, with the shop's corrected
   * coverage and sheet rate (gridgo-api docs/COLOUR_PRICING_API.md).
   */
  colourCorrection?: {
    pages: Array<{ fileId: string; page: number; strongColourBps: number; sheetPriceMinor: number }>;
  };
};

/** Supplier. Ask the client to approve a change to the job. */
export async function requestOrderChange(
  orderId: string,
  input: OrderChangeInput,
  key: string,
): Promise<OrderChangeRequest> {
  const result = await request<{ changeRequest: OrderChangeRequest }>(
    `/orders/${encodeURIComponent(orderId)}/change-requests`,
    refundCommand(key, input),
  );
  return result.changeRequest;
}

async function changePaymentWrite(
  orderId: string,
  changeId: string,
  action: "confirm" | "reject",
  key: string,
  body: Record<string, unknown>,
): Promise<OrderChangeRequest> {
  const result = await request<{ changeRequest: OrderChangeRequest }>(
    `/orders/${encodeURIComponent(orderId)}/change-requests/${encodeURIComponent(changeId)}/payment/${action}`,
    refundCommand(key, body),
  );
  return result.changeRequest;
}

/** Ops / Super Admin. Verify the exact transfer: applies the change in the same step. */
export async function confirmChangePayment(
  orderId: string,
  changeId: string,
  input: { expectedVersion: number; amountMinor: number; reason: string },
  key: string,
): Promise<OrderChangeRequest> {
  return changePaymentWrite(orderId, changeId, "confirm", key, input);
}

/** Ops / Super Admin. No matching transfer: back to waiting for payment; the client reads `reason`. */
export async function rejectChangePayment(
  orderId: string,
  changeId: string,
  input: { expectedVersion: number; reason: string },
  key: string,
): Promise<OrderChangeRequest> {
  return changePaymentWrite(orderId, changeId, "reject", key, input);
}

/**
 * Supplier. Decline an offered job with the reason GRIDGO records (≤ 2,000
 * characters; `400 shop_cancel_reason_required` when blank). The job goes
 * back for another shop.
 */
export async function declineJob(orderId: string, reason: string): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/decline`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Ops / Super Admin see every request; an optional exact status filter. */
export async function listRefunds(status?: RefundStatus): Promise<RefundRequest[]> {
  const result = await request<{ refunds: RefundRequest[] }>(
    `/refund-requests${buildQuery({ status })}`,
  );
  return result.refunds ?? [];
}

export async function listOrderRefunds(orderId: string): Promise<RefundRequest[]> {
  const result = await request<{ refunds: RefundRequest[] }>(
    `/orders/${encodeURIComponent(orderId)}/refund-requests`,
  );
  return result.refunds ?? [];
}

export async function getRefund(refundId: string): Promise<RefundRequest> {
  const result = await request<{ refund: RefundRequest }>(
    `/refund-requests/${encodeURIComponent(refundId)}`,
  );
  return result.refund;
}

/**
 * Operations files for the client (late filing: Super Admin only). Staff never
 * send a destination: only the client can supply their receiving QR.
 */
export async function fileRefundRequest(
  orderId: string,
  input: {
    kind: FileableRefundKind;
    reason: string;
    evidenceFileIds?: string[];
    /** A prohibited-item cancellation from the file check (cancellation only). */
    reasonCode?: "prohibited_item";
  },
  key: string,
): Promise<RefundRequest> {
  const result = await request<{ refund: RefundRequest }>(
    `/orders/${encodeURIComponent(orderId)}/refund-requests`,
    refundCommand(key, { ...input, evidenceFileIds: input.evidenceFileIds ?? [] }),
  );
  return result.refund;
}

/** Ops / Super Admin evidence for a request they file. JPEG, PNG or WebP, 15 MiB. */
export async function uploadRefundEvidence(file: File): Promise<StoredFile> {
  return uploadPurpose("refund_evidence", file);
}

/** The wallet screenshot of a client refund transfer. JPEG, PNG or WebP, 15 MiB. */
export async function uploadRefundReceipt(file: File): Promise<StoredFile> {
  return uploadPurpose("refund_receipt", file);
}

export async function uploadSupportChatImage(file: File): Promise<StoredFile> {
  return uploadPurpose("support_chat_image", file);
}

/** A shop paper. Count it as sent only after `attachVerificationDocument` succeeds. */
export async function uploadVerificationDocument(file: File): Promise<StoredFile> {
  return uploadPurpose("verification_document", file);
}

/** `documentType` is `valid_id`, `id_selfie`, `business_permit` or the older `sample_work`; any other field is `400 unexpected_target_field`. */
export async function attachVerificationDocument(
  fileId: string,
  documentType: string,
): Promise<StoredFile> {
  const result = await request<{ file: StoredFile }>(`/files/${encodeURIComponent(fileId)}/attach`, {
    method: "POST",
    body: JSON.stringify({ documentType }),
  });
  return result.file;
}

async function uploadPurpose(purpose: string, file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", purpose);
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", {
    method: "POST",
    body,
  });
  return uploaded.file;
}

export async function reviewRefund(
  refund: Pick<RefundRequest, "id" | "version">,
  input: { reason: string; destinationVerified: true; substantiated?: boolean },
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/review`, key, {
    expectedVersion: refund.version,
    ...input,
  });
}

/** Read-only calculation; needs no idempotency key. */
export async function previewRefundSettlement(
  refund: Pick<RefundRequest, "id" | "version">,
  input: SettlementInput,
): Promise<RefundPreview> {
  return request<RefundPreview>(`/refund-requests/${refund.id}/settlement-preview`, {
    method: "POST",
    body: JSON.stringify({ expectedVersion: refund.version, ...input }),
  });
}

export async function settleRefund(
  refund: Pick<RefundRequest, "id" | "version">,
  input: SettlementInput & {
    totalMinor: number;
    reason: string;
    workStopped: true;
    shopAgreement: string;
    deliveryEvidence: string;
    /** Required on a voucher order: `false` gives the client the voucher back. */
    clientCaused?: boolean;
  },
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/settle`, key, {
    expectedVersion: refund.version,
    ...input,
  });
}

export async function rejectRefund(
  refund: Pick<RefundRequest, "id" | "version">,
  reason: string,
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/reject`, key, {
    expectedVersion: refund.version,
    reason,
  });
}

/** Reserve one payer before anyone sends. `provider`/`sourceWallet` name the sending wallet. */
export async function reserveRefundPayment(
  refund: Pick<RefundRequest, "id" | "version">,
  input: {
    reason: string;
    destinationRevision: RefundDestination["revision"];
    destinationVerified: true;
    provider: string;
    sourceWallet: string;
  },
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/payment-attempts`, key, {
    expectedVersion: refund.version,
    ...input,
  });
}

export async function reconcileRefundPayment(
  refund: Pick<RefundRequest, "id" | "version">,
  input:
    | { reason: string; outcome: "unknown" }
    | { reason: string; outcome: "failed"; noTransferConfirmed: true },
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/reconcile`, key, {
    expectedVersion: refund.version,
    ...input,
  });
}

export async function recordRefundPayment(
  refund: Pick<RefundRequest, "id" | "version">,
  input: {
    reason: string;
    attemptId: string;
    amountMinor: number;
    reference: string;
    receiptFileId: string;
    paidAt: string;
  },
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/payments`, key, {
    expectedVersion: refund.version,
    ...input,
  });
}

/** The shop's separately labelled settlement payout: exact amount, current QR, reference and receipt. */
export async function recordSupplierSettlementPayout(
  refund: Pick<RefundRequest, "id" | "version">,
  input: {
    reason: string;
    amountMinor: number;
    payoutAccountVersion: number;
    destinationVerified: true;
    reference: string;
    receiptFileId: string;
  },
  key: string,
): Promise<RefundRequest> {
  return refundWrite(`/refund-requests/${refund.id}/supplier-payout`, key, {
    expectedVersion: refund.version,
    ...input,
  });
}

export function listAccountDeletionRequests(status: 'pending' | 'done', offset = 0) {
  return request<{ requests: AccountDeletionRequest[]; nextOffset: number | null }>(`/ops/account-deletion-requests${buildQuery({ status, offset })}`);
}
export function completeAccountDeletionRequest(id: string) {
  return request<{ request: AccountDeletionRequest }>(`/ops/account-deletion-requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'done', confirmed: true }) });
}

// ---------------------------------------------------------------------------
// GRIDGO-funded vouchers (gridgo-api#204, docs/VOUCHERS_API.md)
// ---------------------------------------------------------------------------

/** Super Admin. Every campaign, newest last (the API's order). */
export async function listVoucherCampaigns(): Promise<VoucherCampaign[]> {
  const result = await request<{ campaigns: VoucherCampaign[] }>("/admin/voucher-campaigns");
  return result.campaigns ?? [];
}

export async function getVoucherCampaign(id: string): Promise<VoucherCampaign> {
  const result = await request<{ campaign: VoucherCampaign }>(
    `/admin/voucher-campaigns/${encodeURIComponent(id)}`,
  );
  return result.campaign;
}

/** Super Admin. Always starts as a draft. `409 voucher_code_exists`. */
export async function createVoucherCampaign(
  input: VoucherCampaignInput,
): Promise<VoucherCampaign> {
  const result = await request<{ campaign: VoucherCampaign }>("/admin/voucher-campaigns", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.campaign;
}

/** Super Admin. Draft terms only: `409 voucher_campaign_immutable` once launched or issued. */
export async function updateVoucherCampaign(
  id: string,
  input: Partial<VoucherCampaignInput>,
): Promise<VoucherCampaign> {
  const result = await request<{ campaign: VoucherCampaign }>(
    `/admin/voucher-campaigns/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.campaign;
}

/** Super Admin. An unissued draft only. */
export async function deleteVoucherCampaign(id: string): Promise<void> {
  await request<{ ok: true }>(`/admin/voucher-campaigns/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Super Admin. draft → active/ended; active → paused/ended; paused → active/ended. */
export async function setVoucherCampaignStatus(
  id: string,
  status: Exclude<VoucherCampaignStatus, "draft">,
): Promise<VoucherCampaign> {
  const result = await request<{ campaign: VoucherCampaign }>(
    `/admin/voucher-campaigns/${encodeURIComponent(id)}/status`,
    { method: "POST", body: JSON.stringify({ status }) },
  );
  return result.campaign;
}

/**
 * Super Admin. Issue an assigned campaign to 1–1,000 addresses. The report
 * carries personal information: keep it on screen, never store it.
 */
export async function issueVoucherCampaign(
  id: string,
  recipients: VoucherIssueRecipient[],
): Promise<VoucherIssueReport> {
  return request<VoucherIssueReport>(
    `/admin/voucher-campaigns/${encodeURIComponent(id)}/issue`,
    { method: "POST", body: JSON.stringify({ recipients }) },
  );
}

/** Super Admin. Available vouchers only; the reason is required (≤ 1,000). */
export async function voidVoucher(id: string, reason: string): Promise<Voucher> {
  const result = await request<{ voucher: Voucher }>(
    `/admin/vouchers/${encodeURIComponent(id)}/void`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
  return result.voucher;
}

/** Super Admin. A void, unexpired voucher goes back to available, same expiry. */
export async function reissueVoucher(id: string, reason: string): Promise<Voucher> {
  const result = await request<{ voucher: Voucher }>(
    `/admin/vouchers/${encodeURIComponent(id)}/reissue`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
  return result.voucher;
}

/** Operations and Super Admin: one client's wallet, read-only. */
export async function lookupClientVouchers(
  clientId: string,
  tab: VoucherTab = "all",
): Promise<{ serverTime: string; vouchers: Voucher[] }> {
  return request<{ serverTime: string; vouchers: Voucher[] }>(
    `/ops/vouchers${buildQuery({ clientId, tab })}`,
  );
}

/** Super Admin. Newest first; `limit` 1–500. */
export async function listVoucherLedger(
  filter: VoucherLedgerFilter = {},
  page: { offset?: number; limit?: number } = {},
): Promise<VoucherLedgerPage> {
  return request<VoucherLedgerPage>(
    `/admin/voucher-redemptions${buildQuery({ ...filter, offset: page.offset, limit: page.limit })}`,
  );
}

/** Super Admin. Every matching row as `voucher-ledger.csv` (no paging). */
export async function downloadVoucherLedger(filter: VoucherLedgerFilter = {}): Promise<Blob> {
  return requestBlob(
    `/admin/voucher-redemptions${buildQuery({ ...filter, format: "csv" })}`,
    { headers: { Accept: "text/csv" } },
  );
}

// ---------------------------------------------------------------------------
// Post-order survey responses (SURVEY_API.md)
// ---------------------------------------------------------------------------

/** Super Admin. Newest submission first; `limit` 1–500. Aggregates cover every match. */
export async function listSurveyResponses(
  filter: SurveyResponsesFilter = {},
  page: { offset?: number; limit?: number } = {},
): Promise<SurveyResponsesPage> {
  return request<SurveyResponsesPage>(
    `/admin/survey-responses${buildQuery({ ...filter, offset: page.offset, limit: page.limit })}`,
  );
}

/** Super Admin. Every matching response as `survey-responses.csv` (no paging). */
export async function downloadSurveyResponses(filter: SurveyResponsesFilter = {}): Promise<Blob> {
  return requestBlob(
    `/admin/survey-responses${buildQuery({ ...filter, format: "csv" })}`,
    { headers: { Accept: "text/csv" } },
  );
}

// ---------------------------------------------------------------------------
// Pricing feedback (PRICING_FEEDBACK_API.md)
// ---------------------------------------------------------------------------

/** Super Admin. Counts and percentages for every pricing question and the checkout exit question. */
export async function getPricingFeedback(filter: PricingFeedbackFilter = {}): Promise<PricingFeedbackReport> {
  return request<PricingFeedbackReport>(`/admin/pricing-feedback${buildQuery({ ...filter })}`);
}

/** Super Admin. `pricing-feedback.csv`: one row per option of every question. */
export async function downloadPricingFeedback(filter: PricingFeedbackFilter = {}): Promise<Blob> {
  return requestBlob(`/admin/pricing-feedback${buildQuery({ ...filter, format: "csv" })}`, {
    headers: { Accept: "text/csv" },
  });
}

/** Super Admin. Each checkout exit question, newest asked first; `limit` 1–500. */
export async function listCheckoutExitFeedback(
  filter: CheckoutExitFeedbackFilter = {},
  page: { offset?: number; limit?: number } = {},
): Promise<CheckoutExitFeedbackPage> {
  return request<CheckoutExitFeedbackPage>(
    `/admin/checkout-exit-feedback${buildQuery({ ...filter, offset: page.offset, limit: page.limit })}`,
  );
}

/** Super Admin. Every matching exit answer as `checkout-exit-feedback.csv` (no paging). */
export async function downloadCheckoutExitFeedback(filter: CheckoutExitFeedbackFilter = {}): Promise<Blob> {
  return requestBlob(`/admin/checkout-exit-feedback${buildQuery({ ...filter, format: "csv" })}`, {
    headers: { Accept: "text/csv" },
  });
}

// ---------------------------------------------------------------------------
// Legal documents, acceptance evidence and privacy requests (LEGAL_API.md)
// ---------------------------------------------------------------------------

/** Ops / Super Admin. Every document with its draft and published versions. */
export async function listLegalDocuments(): Promise<LegalDocument[]> {
  const result = await request<{ documents: LegalDocument[] }>("/admin/legal/documents");
  return result.documents;
}

/** Ops / Super Admin. One document; `null` when it does not exist. */
export async function getLegalDocument(documentId: string): Promise<LegalDocument | null> {
  const result = await request<{ documents: LegalDocument[] }>(
    `/admin/legal/documents/${encodeURIComponent(documentId)}`,
  );
  return result.documents[0] ?? null;
}

/** Super Admin. `409 document_exists` when the ID is taken. */
export function createLegalDocument(id: string, draft: LegalDraft) {
  return request<{ id: string; revision: number; draft: LegalDraft }>("/admin/legal/documents", {
    method: "POST",
    body: JSON.stringify({ id, draft }),
  });
}

/**
 * Super Admin. Merges the changed fields into the draft; the published
 * versions never change. A stale revision is `409 legal_document_changed`.
 */
export function updateLegalDraft(
  documentId: string,
  expectedRevision: number,
  draft: Partial<LegalDraft>,
) {
  return request<{ id: string; revision: number; draft: LegalDraft }>(
    `/admin/legal/documents/${encodeURIComponent(documentId)}`,
    { method: "PATCH", body: JSON.stringify({ expectedRevision, draft }) },
  );
}

/** Super Admin. Publishes the stored draft as the next immutable version. */
export function publishLegalDocument(documentId: string, expectedRevision: number) {
  return request<{ document: LegalVersion; revision: number }>(
    `/admin/legal/documents/${encodeURIComponent(documentId)}/publish`,
    { method: "POST", body: JSON.stringify({ expectedRevision }) },
  );
}

/** Super Admin. Only an unpublished, non-launch document (`409 published_document_retained`). */
export function deleteLegalDocument(documentId: string, expectedRevision: number) {
  return request<{ ok: true }>(`/admin/legal/documents/${encodeURIComponent(documentId)}`, {
    method: "DELETE",
    body: JSON.stringify({ expectedRevision }),
  });
}

/** Super Admin. A PDF (20 MiB at most) for a draft; kept as legal evidence once published. */
export async function uploadLegalPdf(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.append("purpose", "legal_document");
  body.append("file", file);
  const uploaded = await request<{ file: StoredFile }>("/files", { method: "POST", body });
  return uploaded.file;
}

/** Ops / Super Admin. One person's acceptance evidence, 1,000 rows a page, oldest first. */
export function listLegalAcceptances(userId: string, offset = 0) {
  return request<{ acceptances: LegalAcceptance[]; nextOffset: number | null }>(
    `/admin/legal/acceptances${buildQuery({ userId, offset })}`,
  );
}

/**
 * Ops / Super Admin. The person's whole acceptance log as the API's CSV
 * (its quoting and formula escaping). Pages follow `X-Next-Offset`; each page
 * repeats the header, so later headers are dropped.
 */
export async function downloadLegalAcceptancesCsv(userId: string): Promise<Blob> {
  const parts: string[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const path = `/admin/legal/acceptances${buildQuery({ userId, offset, format: "csv" })}`;
    const page: { text: string; next: number | null } = await withRequestDeadline(
      undefined,
      async (signal) => {
        const res = await send(path, {}, signal, "text/csv");
        const text = await res.text();
        if (!res.ok) throw failed(path, res.status, parseBody(text), turnOf(res));
        const header = res.headers.get("X-Next-Offset");
        const next = header === null || header === "" ? null : Number(header);
        return { text, next: Number.isSafeInteger(next) ? next : null };
      },
    );
    parts.push(parts.length === 0 ? page.text : page.text.replace(/^[^\n]*\n/, ""));
    offset = page.next !== null && page.next > offset ? page.next : null;
  }
  return new Blob(parts, { type: "text/csv;charset=utf-8" });
}

/** Ops / Super Admin. 100 a page, earliest due first. Omit status for every request. */
export function listPrivacyRequests(status?: PrivacyRequestStatus, offset = 0) {
  return request<{ requests: PrivacyRequest[]; nextOffset: number | null }>(
    `/admin/privacy-requests${buildQuery({ status, offset })}`,
  );
}

/**
 * Ops / Super Admin. Completed or rejected needs a resolution
 * (`400 resolution_required`); a stale revision is `409 privacy_request_changed`.
 */
export function updatePrivacyRequest(
  id: string,
  input: {
    expectedRevision: number;
    status?: PrivacyRequestStatus;
    dueAt?: string;
    handlerId?: string | null;
    resolution?: string;
  },
) {
  return request<{ request: PrivacyRequest }>(
    `/admin/privacy-requests/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

// ---------------------------------------------------------------------------
// Supplier invoices and monthly paper collection (SUPPLIER_INVOICES_API.md)
// ---------------------------------------------------------------------------

/**
 * Ops / Super Admin. One page of a Manila month's invoices, ordered by order
 * ID; `totals` and `shops` always cover the whole month (and shop, if set).
 * `limit` 1–100; follow `nextCursor` as `after`.
 */
export async function listSupplierInvoices(
  month: string,
  page: { supplierId?: string; after?: string | null; limit?: number } = {},
): Promise<SupplierInvoiceMonth> {
  return request<SupplierInvoiceMonth>(
    `/ops/finance/supplier-invoices${buildQuery({
      month,
      supplierId: page.supplierId,
      after: page.after ?? undefined,
      limit: page.limit,
    })}`,
  );
}

/** Ops / Super Admin. `409 supplier_invoice_not_expected` before readiness. */
export async function getSupplierInvoice(orderId: string): Promise<SupplierInvoiceEnvelope> {
  return request<SupplierInvoiceEnvelope>(
    `/ops/finance/supplier-invoices/${encodeURIComponent(orderId)}`,
  );
}

/**
 * Ops / Super Admin. Records the caller as holding the paper original. Final:
 * there is no undo, and a repeat returns the first record unchanged.
 */
export async function collectSupplierInvoice(
  orderId: string,
  expectedVersion: number,
): Promise<SupplierInvoiceEnvelope> {
  return request<SupplierInvoiceEnvelope>(
    `/ops/finance/supplier-invoices/${encodeURIComponent(orderId)}/collect`,
    { method: "POST", body: JSON.stringify({ expectedVersion }) },
  );
}

/* ----------------------------------------------------------------------------
 * Masked client–shop order conversation (gridgo-api
 * docs/ORDER_CLIENT_SHOP_CHAT_API.md). Operations and Super Admin read every
 * thread with the original text and reports, and post as "GRIDGO".
 * -------------------------------------------------------------------------- */

const CLIENT_SHOP_CHAT_PAGE = 100;

/**
 * The whole conversation, every page in order. Each read marks only the
 * messages it returned as read, so the first page's `chat.unread` is the
 * count before this visit.
 */
export async function getClientShopChat(orderId: string): Promise<ClientShopChatRead> {
  const path = `/orders/${encodeURIComponent(orderId)}/client-shop-chat`;
  const first = await request<ClientShopChatRead>(
    `${path}${buildQuery({ limit: CLIENT_SHOP_CHAT_PAGE })}`,
  );
  const messages = [...(first.messages ?? [])];
  let after = first.nextAfter;
  let latest = first;
  while (after) {
    latest = await request<ClientShopChatRead>(
      `${path}${buildQuery({ limit: CLIENT_SHOP_CHAT_PAGE, after })}`,
    );
    messages.push(...(latest.messages ?? []));
    after = latest.nextAfter;
  }
  return {
    chat: first.chat,
    messages,
    nextAfter: null,
    reports: latest.reports ?? first.reports ?? [],
  };
}

/** Staff post into the thread; the API labels it "GRIDGO". */
export async function postClientShopChatMessage(
  orderId: string,
  body: string,
  attachmentFileIds: string[] = [],
): Promise<ClientShopChatPosted> {
  return request<ClientShopChatPosted>(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat/messages`,
    {
      method: "POST",
      body: JSON.stringify({ body, attachmentFileIds }),
    },
  );
}

/** Ops / Super Admin. Conversations with messages, newest activity first. */
export async function listClientShopChats(
  filter: { flagged?: boolean; limit?: number; offset?: number } = {},
): Promise<ClientShopChatList> {
  const result = await request<ClientShopChatList>(
    `/ops/client-shop-chats${buildQuery({
      flagged: filter.flagged ? 1 : undefined,
      limit: filter.limit,
      offset: filter.offset,
    })}`,
  );
  return { threads: result.threads ?? [], nextOffset: result.nextOffset ?? null };
}

/** JPEG, PNG, WebP or PDF; images come back re-encoded without metadata. */
export async function uploadClientShopChatAttachment(file: File): Promise<StoredFile> {
  return uploadPurpose("client_shop_chat_attachment", file);
}

/* ----------------------------------------------------------------------------
 * Approval proof (gridgo-api docs/APPROVAL_PROOF_API.md).
 * -------------------------------------------------------------------------- */

/** Every frozen record for the order, plus the current review candidate. */
export async function getApprovalProof(orderId: string): Promise<ApprovalProofRead> {
  const result = await request<ApprovalProofRead>(
    `/orders/${encodeURIComponent(orderId)}/approval-proof`,
  );
  return {
    requirement: result.requirement ?? null,
    approvalProofs: result.approvalProofs ?? [],
    review: result.review,
  };
}

/** The rendered PDF of every record. `404 approval_proof_not_found` when none. */
export async function downloadApprovalProof(orderId: string): Promise<Blob> {
  return requestBlob(`/orders/${encodeURIComponent(orderId)}/approval-proof/download`);
}

/** Public metadata for a support report, from this portal's running image. */
export async function getPortalBuild(): Promise<{ commit: string; builtAt: string }> {
  return withRequestDeadline(undefined, async (signal) => {
    const response = await fetch("/api/health", { signal, cache: "no-store" });
    if (!response.ok) throw new ApiError(response.status, null);
    const body: unknown = await response.json();
    if (
      !body ||
      typeof body !== "object" ||
      !("commit" in body) ||
      !("builtAt" in body) ||
      typeof body.commit !== "string" ||
      typeof body.builtAt !== "string"
    ) {
      throw new Error("Portal build metadata is unavailable.");
    }
    return { commit: body.commit, builtAt: body.builtAt };
  });
}

// ---------------------------------------------------------------------------
// The shop Owner's own Money (gridgo-api#416, docs/SHOP_MONEY_API.md).
// ---------------------------------------------------------------------------

/**
 * The Owner's balances with GRIDGO, read through `lib/supplier-money.ts`.
 * Null when GRIDGO has no such route yet (404/405) or refuses it (403, Staff),
 * so Money draws what it did before.
 */
export async function getMyShopMoney(period: MoneyPeriod): Promise<ShopMoneyRead | null> {
  try {
    const body = await request<unknown>(`/me/shop-money${buildQuery({ period })}`);
    return readShopMoney(body);
  } catch (error) {
    if (error instanceof ApiError && [403, 404, 405].includes(error.status)) return null;
    throw error;
  }
}

/** `GET /settings` `shopMoney` as a shop reads it, or null when GRIDGO does not offer it. */
export async function getShopMoneySchedule(): Promise<ShopMoneySchedule | null> {
  try {
    const settings = await getSettings();
    return readShopMoneySchedule(settings.shopMoney);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Shop money: balances, the daily run, prepared transfers, Pay GRIDGO
// (gridgo-api#416, docs/SHOP_MONEY_API.md). Operations and Super Admin.
// ---------------------------------------------------------------------------

/** Every shop's balances, the latest 31 runs and the latest 100 prepared transfers. */
export async function getShopMoneyDesk(): Promise<ShopMoneyDesk> {
  const body = await request<Partial<ShopMoneyDesk>>("/ops/shop-money");
  return { shops: body.shops ?? [], runs: body.runs ?? [], transfers: body.transfers ?? [] };
}

/** One shop's balances, ledger history, jobs and any open Pay GRIDGO request. */
export async function getShopMoneyShop(
  supplierId: string,
  query: { period?: "week" | "month" } = {},
): Promise<ShopMoneyShop> {
  return request<ShopMoneyShop>(
    `/ops/shop-money/shops/${encodeURIComponent(supplierId)}${buildQuery({ period: query.period })}`,
  );
}

/**
 * Get today's due run. A retry returns the same run; before the cutoff or on a
 * non-business day the API answers `run: null`.
 */
export async function requestShopMoneyRun(): Promise<ShopMoneyRun | null> {
  const body = await request<{ run: ShopMoneyRun | null }>("/ops/shop-money/run", {
    method: "POST",
    body: "{}",
  });
  return body.run ?? null;
}

/**
 * Freeze one shop's transfer: rechecks its items and the minimum, freezes the
 * payout account and reserves every item. A replay returns the same transfer
 * to its payer only (`403 verification_payer_required` for anyone else).
 */
export async function prepareShopTransfer(
  runId: string,
  supplierId: string,
): Promise<{ transfer: ShopMoneyTransfer; status: ShopMoneyTransferStatus | null }> {
  const body = await request<{ transfer: ShopMoneyTransfer; status?: string }>(
    `/ops/shop-money/runs/${encodeURIComponent(runId)}/shops/${encodeURIComponent(supplierId)}/prepare`,
    { method: "POST", body: "{}" },
  );
  const status = body.status === "reserved" ? "transfer_reserved" : (body.status as ShopMoneyTransferStatus | undefined);
  return { transfer: body.transfer, status: status ?? null };
}

export type ConfirmShopTransferInput =
  | {
      amountMinor: number;
      paidAt: string;
      reference: string;
      receiptFileId: string;
      fundsSentConfirmed: true;
      reason: string;
    }
  | { amountMinor: 0; paidAt: string; offsetConfirmed: true; reason: string };

/** Record the one transfer that was sent. An exact retry answers `replayed: true`. */
export async function confirmShopTransfer(
  transferId: string,
  input: ConfirmShopTransferInput,
): Promise<{ transfer: ShopMoneyTransferOutcome; replayed: boolean }> {
  const body = await request<{ transfer: ShopMoneyTransferOutcome; replayed?: boolean }>(
    `/ops/shop-money/transfers/${encodeURIComponent(transferId)}/confirm`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return { transfer: body.transfer, replayed: Boolean(body.replayed) };
}

/** The transfer's outcome is not known: it stays reserved and must not be sent again. */
export async function markShopTransferUnknown(
  transferId: string,
  reason: string,
): Promise<ShopMoneyTransferOutcome> {
  const body = await request<{ transfer: ShopMoneyTransferOutcome }>(
    `/ops/shop-money/transfers/${encodeURIComponent(transferId)}/unknown`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
  return body.transfer;
}

/** After checking that no money moved: retire the attempt; its balance rolls into a later run. */
export async function cancelShopTransfer(
  transferId: string,
  reason: string,
): Promise<ShopMoneyTransferOutcome> {
  const body = await request<{ transfer: ShopMoneyTransferOutcome }>(
    `/ops/shop-money/transfers/${encodeURIComponent(transferId)}/cancel`,
    { method: "POST", body: JSON.stringify({ noFundsSentConfirmed: true, reason }) },
  );
  return body.transfer;
}

/** Pay GRIDGO received: the current exact amount and the incoming bank reference. */
export async function confirmShopPayment(
  requestId: string,
  input: { amountMinor: number; reference: string; reason: string },
): Promise<{ replayed: boolean }> {
  const body = await request<{ replayed?: boolean }>(
    `/ops/shop-money/payments/${encodeURIComponent(requestId)}/confirm`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return { replayed: Boolean(body.replayed) };
}

// ---------------------------------------------------------------------------
// Rider payouts (gridgo-api#509, docs/RIDER_PAYOUTS_API.md)
// ---------------------------------------------------------------------------

/**
 * Operations / Super Admin: rider payouts, newest day first. `status` filters
 * on the server; follow `nextOffset` for the next page (at most 100 a page).
 */
export async function listRiderPayouts(
  query: {
    status?: RiderPayoutStatus;
    limit?: number;
    offset?: number;
    includeReviewData?: boolean;
  } = {},
): Promise<RiderPayoutList> {
  const path = `/ops/rider-payouts${buildQuery({ status: query.status, limit: query.limit, offset: query.offset })}`;
  const body = await request<Partial<RiderPayoutList>>(
    query.includeReviewData ? withReviewData(path) : path,
  );
  return {
    payouts: body.payouts ?? [],
    nextOffset: body.nextOffset ?? null,
    date: body.date ?? "",
    cutoffAt: body.cutoffAt ?? "",
    payoutTime: body.payoutTime ?? "16:00",
    timeZone: body.timeZone ?? "Asia/Manila",
    nextCutoffAt: body.nextCutoffAt ?? "",
  };
}

/** Prepare today's rider payouts if GRIDGO has not yet; `null` before the cutoff. A retry returns the saved run. */
export async function requestRiderPayoutRun(): Promise<RiderPayoutRun | null> {
  const body = await request<{ run: RiderPayoutRun | null }>("/ops/rider-payouts/run", {
    method: "POST",
    body: "{}",
  });
  return body.run ?? null;
}

/**
 * Record a manual transfer already sent outside GRIDGO: the exact prepared
 * amount, the transfer reference and an uploaded `payout_receipt`. Nothing is
 * sent by this call. A review payout must carry `simulated: true`.
 */
export async function markRiderPayoutPaid(
  payout: Pick<RiderPayout, "id" | "simulated">,
  input: { amountMinor: number; reference: string; receiptFileId: string },
): Promise<{ payout: RiderPayout; replayed: boolean }> {
  const body = await request<{ payout: RiderPayout; replayed?: boolean }>(
    `/ops/rider-payouts/${encodeURIComponent(payout.id)}/mark-paid`,
    { method: "POST", body: JSON.stringify({ ...input, ...(payout.simulated ? { simulated: true } : {}) }) },
  );
  return { payout: body.payout, replayed: Boolean(body.replayed) };
}

/** Record that no money moved; the deliveries go back to To be paid for the next day's run. */
export async function markRiderPayoutFailed(
  payout: Pick<RiderPayout, "id" | "simulated">,
  reason: string,
): Promise<{ payout: RiderPayout; replayed: boolean }> {
  const body = await request<{ payout: RiderPayout; replayed?: boolean }>(
    `/ops/rider-payouts/${encodeURIComponent(payout.id)}/mark-failed`,
    { method: "POST", body: JSON.stringify({ reason, ...(payout.simulated ? { simulated: true } : {}) }) },
  );
  return { payout: body.payout, replayed: Boolean(body.replayed) };
}

/** Super Admin only: the per-shop counter-cash switch, for a future controlled rollout. */
export async function updateShopMoneyPolicy(
  supplierId: string,
  input: { expectedVersion: number; counterCashEnabled: boolean; reason: string },
): Promise<ShopMoneyPolicy> {
  const body = await request<{ policy: ShopMoneyPolicy }>(
    `/ops/shop-money/shops/${encodeURIComponent(supplierId)}/policy`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return body.policy;
}

export function listBigOrderLimits() {
  return request<{ enabled: boolean; limits: ProductLimit[] }>("/ops/big-order-limits");
}

export function updateBigOrderLimit(
  service: ProductLimit,
  bigOrderLimit: ProductLimit["bigOrderLimit"],
  reason: string,
) {
  return request<{ limit: ProductLimit }>(`/ops/big-order-limits/${encodeURIComponent(service.serviceId)}`, {
    method: "PATCH",
    body: JSON.stringify({ expectedVersion: service.version, reason, bigOrderLimit }),
  });
}

export function listBigOrders({ includeReviewData, ...query }: {
  status: BigOrderStatus | "open" | "all";
  assignedTo?: string;
  q?: string;
  serviceId?: string;
  after?: string;
  includeReviewData: boolean;
}) {
  const path = "/ops/big-orders" + buildQuery({ ...query, limit: 25 });
  return request<{
    items: BigOrderRow[];
    counts: Record<BigOrderStatus | "open" | "total", number>;
    nextCursor: string | null;
  }>(includeReviewData ? withReviewData(path) : path);
}

export function getBigOrder(id: string) {
  return request<{ bigOrder: BigOrderDetail }>(`/ops/big-orders/${encodeURIComponent(id)}`);
}

function requestPath(id: string) {
  return `/ops/order-flow/requests/${encodeURIComponent(id)}`;
}

export function getBigOrderRequest(id: string) {
  return request<{ deal: BigOrderDeal; request: BigOrderRequest }>(requestPath(id));
}

export function replyBigOrderRequest(
  id: string,
  expectedVersion: number,
  reply: RequestReply,
  key: string,
) {
  return request<{ deal: BigOrderDeal }>(`${requestPath(id)}/reply`, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify({ expectedVersion, ...reply }),
  });
}

export function updateBigOrder(id: string, expectedVersion: number, { action, ...fields }: BigOrderAction) {
  return request<{ bigOrder: BigOrderDetail }>(`/ops/big-orders/${encodeURIComponent(id)}/${action}`, {
    method: "POST",
    body: JSON.stringify({ expectedVersion, ...fields }),
  });
}

export function listHeldPayments({ includeReviewData, ...query }: {
  status?: HeldPaymentRow["status"];
  limit: number;
  offset: number;
  includeReviewData: boolean;
}) {
  const path = "/ops/held-payments" + buildQuery(query);
  return request<{ items: HeldPaymentRow[]; total: number }>(
    includeReviewData ? withReviewData(path) : path,
  );
}
