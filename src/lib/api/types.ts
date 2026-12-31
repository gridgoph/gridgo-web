import type {
  ColourCorrection,
  ColourQuote,
  ColourThresholds,
  QuantityMode,
} from "@/lib/colour-pricing";

/** Shared GRIDGO API types derived from observed responses. */

export type Role = "client" | "supplier" | "rider" | "ops_admin" | "super_admin";
export type PortalRole = Extract<Role, "supplier" | "ops_admin" | "super_admin">;

export type RoleMembership = {
  role: Role | "staff";
};

export type ApprovalCaseSummary = {
  id: string;
  kind: "business_client" | "supplier" | "rider";
  status: "pending" | "approved" | "rejected" | "suspended";
  version: number;
  applicationRevision: number;
  submittedAt: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  suspensionReason: string | null;
  updatedAt: string;
};

export type ApprovalCaseQueueItem = ApprovalCaseSummary & {
  applicant: PortalIdentity | null;
  /** Rider cases only (RIDER_ONBOARDING_API.md). */
  riderVerification?: RiderVerification | null;
  decidedBy?: string | null;
  /** Display name of whoever made the last decision (reinstate API; optional). */
  decidedByName?: string | null;
};

export type ApprovalCaseQueue = {
  approvalCases: ApprovalCaseQueueItem[];
  nextCursor: string | null;
};

export type ApprovalCaseHistoryEntry = {
  id: string;
  applicationRevision: number;
  fromStatus: ApprovalCaseSummary["status"] | null;
  toStatus: ApprovalCaseSummary["status"];
  actorUserId: string | null;
  actorKind: string;
  reason: string | null;
  requestId: string;
  snapshot: Record<string, unknown>;
  createdAt: string;
};

export type ClientProfile = {
  clientKind: "personal" | "business";
  businessName: string | null;
  businessNature: string | null;
  updatedAt: string;
};

export type BusinessApplication = {
  businessName: string | null;
  businessNature: string | null;
  accountType: "business" | "organization";
  /** 1 once the application carries the document checklist; absent on a name-only case. */
  schemaVersion?: number;
  /** Business track. Organizations have none. */
  businessType?: "sole_proprietor" | "partnership" | "corporation" | null;
  school?: string | null;
  /** The shared organization login email, verified with a one-time code. */
  organizationEmail?: string | null;
  emailVerifiedAt?: string | null;
  /** Organization applicant (the officer). */
  officer?: ApplicationPerson | null;
  /** Business applicant (owner or authorised signatory). */
  signatory?: ApplicationPerson | null;
  /** Checklist key → opaque file id. Readable by Operations and Super Admin only. */
  documents?: Record<string, string> | null;
  facultyAdviserContact?: string | null;
  /** Operations asked for the otherwise optional business permit. */
  businessPermitRequired?: boolean;
};

/** Private personal details matched against the applicant's ID. */
export type ApplicationPerson = {
  fullName: string;
  dateOfBirth?: string | null;
  address?: string | null;
  phone?: string | null;
  governmentIdType?:
    "philid" | "ephilid" | "passport" | "drivers_license" | "umid" | string | null;
  governmentIdExpiresOn?: string | null;
  governmentIdHasNoExpiry?: boolean;
  originalId?: boolean;
  detailsMatchId?: boolean;
  studentIdExpiresOn?: string | null;
};

/** One dated entry in an organization's officer of record. */
export type OrganizationOfficer = {
  id: string;
  fullName: string;
  startedAt?: string | null;
  /** `null` while this officer is the current one. */
  endedAt?: string | null;
  verifiedAt: string | null;
  approvalCaseId?: string | null;
  applicationRevision?: number | null;
};

/** `GET /ops/organizations/:userId` (and the approval case's `organization`). */
export type OrganizationAccount = {
  userId: string;
  name: string | null;
  school: string | null;
  email: string | null;
  /** `null` until a first officer is verified (legacy or pending accounts). */
  currentOfficer: OrganizationOfficer | null;
  confirmedAt: string | null;
  nextConfirmationAt: string | null;
  confirmationRequestedAt: string | null;
  approvalCase: {
    id: string;
    status: ApprovalCaseSummary["status"];
    version: number;
    applicationRevision: number;
  } | null;
  actions: string[];
  /** Detail reads only. Oldest first. */
  officerHistory?: OrganizationOfficer[];
};

/**
 * A supplier line that is suspended right now. `suspendedWithAccount` lines
 * went down with the account suspension and may come back on reinstate; any
 * other line was suspended on its own and is reviewed on the Service lines tab.
 */
export type SuspendedServiceLine = {
  id: string;
  name: string;
  suspendedAt: string | null;
  suspendReason: string | null;
  suspendedWithAccount: boolean;
};

export type ApprovalCaseDetail = {
  approvalCase: ApprovalCaseSummary & {
    decidedBy?: string | null;
    decidedByName?: string | null;
  };
  applicant: PortalIdentity | null;
  history: ApprovalCaseHistoryEntry[];
  clientProfile?: ClientProfile | null;
  application?: BusinessApplication;
  /** Supplier cases on the reinstate API. Absent: this API restores the account only. */
  suspendedServiceLines?: SuspendedServiceLine[];
  /** Organization cases: the account and its dated officer history. */
  organization?: OrganizationAccount | null;
  /** Rider cases: vehicle, plate and license number. */
  riderProfile?: (RiderProfile & { updatedAt?: string | null }) | null;
  /** Rider cases: the current document in each slot. Operations and Super Admin only. */
  riderDocuments?: RiderDocument[];
  /** Rider cases: the review status the rider app shows. */
  riderVerification?: RiderVerification | null;
  /** Rider cases: where the rider is paid. Null until the rider saves one. */
  riderPayoutAccount?: RiderPayoutAccount | null;
  /** Rider cases: the dashboard status (RIDER_ONBOARDING_API.md). Absent on an older API. */
  documentStatus?: RiderDocumentStatus;
  /** Rider cases: every item still to upload or type, in the API's order. */
  missingDocuments?: string[];
  /** Rider cases: whether the API would approve now. */
  canApprove?: boolean;
  /** Rider cases: Starter progress. */
  starter?: RiderStarter | null;
};

/**
 * The rider's status on the dashboard (`documentStatus` on `GET /users?role=rider`
 * and the rider's case). Only `waiting_for_review` waits on Operations.
 */
export type RiderDocumentStatus =
  | "needs_documents"
  | "starter"
  | "waiting_for_review"
  | "reupload_requested"
  | "approved"
  | "suspended"
  | "rejected";

/** A Starter rider's limited jobs before full approval. */
export type RiderStarter = {
  startedAt: string | null;
  active: boolean;
  jobsUsed: number;
  jobsLimit: number;
  /** Null after full approval. */
  jobsRemaining: number | null;
  maxOrderTotalMinor: number;
  missing: string[];
};

/** The rider's private receiving account, as Operations reads it. */
export type RiderPayoutAccount = {
  accountName: string;
  holder: "mine" | "family" | "other" | string;
  version: number;
  updatedAt: string;
  qr: {
    fileId: string;
    originalFilename: string | null;
    detectedContentType: string | null;
    size: number | null;
    readyAt: string | null;
  } | null;
  consent?: { accepted: boolean; wording: string; at: string } | null;
};

/** A `GET /users?role=rider` row: the rider, their case and their status. */
export type RiderListUser = User & {
  approvalCaseId?: string | null;
  documentStatus?: RiderDocumentStatus;
  starter?: RiderStarter | null;
};

/** `GET /users?role=rider`: every rider, with counts over the whole list. */
export type RiderList = {
  users: RiderListUser[];
  documentStatusCounts: Partial<Record<RiderDocumentStatus, number>> | null;
};

/**
 * One rider document slot (gridgo-api docs/RIDER_ONBOARDING_API.md).
 * `selfie` is a legacy optional slot and never stands in for a required one.
 */
export type RiderDocumentKind =
  | "drivers_license"
  | "drivers_license_back"
  | "plate_photo"
  | "or_cr"
  | "motorcycle_photo"
  | "resume"
  | "selfie";

/** The current file in one rider document slot, as Operations reads it. */
export type RiderDocument = {
  id: string;
  kind: RiderDocumentKind | string;
  fileId: string;
  /** License front only. Manila `YYYY-MM-DD`. */
  expiresOn: string | null;
  /** Motorcycle photo only. */
  description: string | null;
  /** Set while Operations has asked for this document again. */
  reuploadReason: string | null;
  uploadedAt: string;
  /** `null` when the file is not ready (or no longer the rider's own). */
  file: StoredFile | null;
};

export type RiderVerificationStatus =
  | "intake"
  | "under_review"
  | "needs_reupload"
  | "approved"
  | "rejected"
  | "suspended";

export type RiderVerification = {
  status: RiderVerificationStatus;
  requiredDocuments: string[];
  consentVersion: number;
  consentWording: string;
  /** Null until the rider sends the application. */
  consent: { acceptedAt: string; version: number; wording: string } | null;
};

/** `POST /approval-cases/:id/needs-reupload`, one reason per document. */
export type RiderReuploadRequest = {
  expectedVersion: number;
  requestId: string;
  documents: { kind: RiderDocumentKind; reason: string }[];
};

/**
 * `GET /ops/riders/:userId/commission-free` (RIDER_COMMISSION_FREE_API.md).
 * Read-only: there is no write. Both dates are null before the first delivery.
 */
export type RiderCommissionFree = {
  enabled: boolean;
  state: "before_first_delivery" | "active" | "ended";
  /** Manila calendar date of the first completed delivery. */
  commissionFreeStartDate: string | null;
  /** ISO instant: the end of the seventh Manila day. */
  commissionFreeEndDate: string | null;
  timeZone: string;
  totalDays: number;
  day: number;
  riderCommissionBps: number;
};

/** `POST /approval-cases/:id/<decision>` answers with the fresh detail. */
export type ApprovalDecisionResult = ApprovalCaseDetail & {
  /** Restore only, on the reinstate API: the lines that actually went back live. */
  restoredServiceIds?: string[];
};

export type ApprovalDecisionAction = "approve" | "reject" | "suspend" | "restore";

export type VerificationStatus =
  "unverified" | "pending" | "approved" | "suspended" | "rejected";

export type MapPoint = {
  lat: number;
  lng: number;
  label: string;
};

/** How a client account describes itself at sign-up. Drives client branding. */
export type AccountType = "individual" | "business" | "organization";

/** A supplier's self-declared category ranking, `rank` 1..n with no gaps. */
export type CategoryRank = {
  categoryCode: string;
  rank: number;
};

/** What a rider drives. The API enforces this set at enrollment and profile edit. */
export type VehicleType = "motorcycle" | "car" | "van" | "truck" | "bicycle";

export type RiderProfile = {
  vehicleType?: VehicleType | string;
  plateNumber?: string;
  licenseNumber?: string;
};

export type AccountStatus = "active" | "suspended" | "removed";

type DesignPreviewAccess = {
  enabled: true;
  minimumBuilds: { android: number; ios: number };
};

export type User = {
  designPreview?: DesignPreviewAccess;
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Account standing. Separate from supplier/rider accreditation. */
  accountStatus?: AccountStatus;
  accountStatusReason?: string | null;
  accountStatusAt?: string | null;
  phone?: string;
  /** Client accounts only. */
  accountType?: AccountType;
  orgName?: string;
  supplierName?: string;
  /**
   * Supplier rows of `GET /users` only: the shop's contact person from its
   * shop details, which the shop can change after sign-up. Null or absent
   * when none is saved (or the API predates it); `name` stays the sign-in
   * account holder. Read through `supplierContactName`.
   */
  contactName?: string | null;
  shop?: MapPoint;
  /** Supplier sign-up: what they say they do best, best first. */
  categoryRanks?: CategoryRank[];
  /** Rider sign-up profile. */
  riderProfile?: RiderProfile;
  /** Supplier / rider accounts. `pending` accounts cannot receive work. */
  verificationStatus?: VerificationStatus;
  verificationNote?: string | null;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  createdAt?: string;
  /**
   * `GET /users` only. The last time GRIDGO accepted this account.
   * Null when no authentication has been recorded. Not `createdAt`.
   */
  lastAuthenticatedAt?: string | null;
  /**
   * Client rows of `GET /users` only: whether the account has earned the
   * Founding User label. Never present on a shop or rider row.
   */
  foundingTester?: boolean;
};

// ---- Founding User missions ----
// Contracts: gridgo-api docs/FOUNDING_TESTER_API.md (the five-step path,
// invites, rewards and monthly budget) over docs/VOUCHERS_API.md, "Founding
// Tester missions".

export type FoundingTesterMission = "added" | "placed" | "tracked" | "received" | "rated";

/**
 * `issued` is a new ₱15 voucher; `existing_survey_reward` means the client's
 * earlier survey voucher became this reward, with no new money or expiry.
 * `paused` is five of five held by the monthly budget; `voided` is Super
 * Admin's void (the label stays).
 */
export type FoundingTesterRewardStatus =
  | "pending"
  | "ineligible"
  | "paused"
  | "issued"
  | "existing_survey_reward"
  | "voided";

/** One client's missions, label and reward, as staff read it. */
export type FoundingTesterProgress = {
  eligible: boolean;
  // Older servers still return the original label.
  label: "Founding User" | "Founding Tester" | null;
  awardedAt: string | null;
  /** An older API sends only the three original keys. */
  missions: Partial<Record<FoundingTesterMission, boolean>>;
  completedCount: number;
  rewardStatus: FoundingTesterRewardStatus;
  /** The wallet item. Its private `code` is the client's; this portal never shows it. */
  reward: Voucher | null;
};

/** A client's personal invite and what came of it. Staff-visible only here. */
export type TesterInviteCounts = {
  code: string | null;
  link: string | null;
  invited: number;
  joined: number;
  completed: number;
};

/** `GET /users/:id` for a client: the full Founding User projection. */
export type ClientAccount = Omit<User, "foundingTester"> & {
  foundingTester?: FoundingTesterProgress;
  reviewData?: boolean;
};

/** One row of `GET /ops/founding-testers`. */
export type FoundingTesterRow = {
  clientId: string;
  name: string;
  foundingTester: FoundingTesterProgress;
  /** Absent on an API from before invites. */
  invites?: TesterInviteCounts;
};

/** This Asia/Manila month's tester voucher budget, the whole programme. */
export type TesterBudget = {
  month: string;
  timezone: "Asia/Manila";
  /** Null is no limit. */
  limitMinor: number | null;
  usedMinor: number;
  /** Null with no limit. */
  remainingMinor: number | null;
  resumePolicy: "super_admin_per_reward";
};

export type FoundingTestersPage = {
  serverTime: string;
  total: number;
  clients: FoundingTesterRow[];
  /** Absent on an API from before the budget. */
  budget?: TesterBudget;
};

export type TesterInviteStatus = "unmatched" | "joined" | "completed";

export type TesterInviteUnmatchedReason =
  | "no_client_account"
  | "ambiguous_email"
  | "self_invite"
  | "account_already_attributed";

/** One recorded sign-up form response. The email is staff-only. */
export type TesterInvite = {
  id: string;
  inviterId: string;
  code: string;
  email: string;
  clientId: string | null;
  createdAt: string;
  matchedAt: string | null;
  completedAt: string | null;
  unmatchedReason: TesterInviteUnmatchedReason | null;
  /** List rows only. */
  status?: TesterInviteStatus;
};

export type TesterInvitesPage = {
  serverTime: string;
  total: number;
  invites: TesterInvite[];
};

export type TesterRewardStatus = "issued" | "paused" | "voided" | "blocked";

export type TesterCheckKey = "phone" | "device" | "address";

/** One abuse check on a referral, with who it could and could not compare. */
export type TesterRewardCheck = {
  status: "match" | "no_match" | "missing";
  comparedClientIds: string[];
  missingClientIds: string[];
  matchedClientIds: string[];
};

export type TesterReward = {
  id: string;
  kind: "mission" | "referral" | "bug_report";
  /** The mission owner, the invited friend, or the bug reporter. */
  clientId: string;
  inviterId: string | null;
  inviteId: string | null;
  /** 1500 mission, 3000 a referral pair, 0 a reused survey voucher. */
  amountMinor: number;
  status: TesterRewardStatus;
  createdAt: string;
  issuedAt: string | null;
  voidedAt: string | null;
  voucherId: string | null;
  inviterVoucherId: string | null;
  /**
   * `monthly_budget` while paused, `same_phone,same_device,…` when blocked,
   * Super Admin's words when voided, `existing_survey_reward` or null issued.
   */
  reason: string | null;
  /** Empty for a mission. */
  checks: Partial<Record<TesterCheckKey, TesterRewardCheck>>;
};

export type TesterRewardsPage = {
  serverTime: string;
  total: number;
  rewards: TesterReward[];
  budget: TesterBudget;
};

/** Identity fields shared by every fixed `/auth/me/*` projection. */
export type PortalIdentity = {
  designPreview?: DesignPreviewAccess;
  id: string;
  email: string;
  name: string;
  phone?: string;
  createdAt: string;
  accountStatus?: AccountStatus;
  accountStatusReason?: string | null;
  accountStatusAt?: string | null;
};

/** Exact merged `GET /auth/me` envelope. Authorization reads memberships, not `user.role`. */
export type AuthMe = {
  user: User;
  memberships: RoleMembership[];
  approvalCases: ApprovalCaseSummary[];
};

type PortalMembership<R extends PortalRole> = {
  role: R;
};

type PortalRoleProjectionBase<R extends PortalRole> = {
  user: PortalIdentity;
  membership: PortalMembership<R>;
};

export type SupplierPortalProfile = {
  shopName: string;
  contactName: string;
  shop: MapPoint;
  pickupAvailable: boolean;
  updatedAt: string;
};

export type SupplierPortalRoleProjection = PortalRoleProjectionBase<"supplier"> & {
  /**
   * The shop this person works for and their place in it (gridgo-api
   * docs/SHOP_TEAM_API.md). Absent on an API without shop teams, which means
   * the shop's own Owner account.
   */
  shop?: ShopSummary | null;
  supplierProfile: SupplierPortalProfile | null;
  approvalCase: (ApprovalCaseSummary & { kind: "supplier" }) | null;
  readiness: {
    readyForApproval: boolean;
    missing: Array<"supplier_profile" | "supplier_service">;
  };
  capabilities: {
    editCatalogue: boolean;
    editSettings: boolean;
    receiveJobOffers: boolean;
    acceptJobs: boolean;
  };
};

export type OpsPortalRoleProjection = PortalRoleProjectionBase<"ops_admin"> & {
  /** A test operations login: the API shows and acts on test data only. */
  testOperations?: boolean;
  capabilities: {
    manageApprovalCases: boolean;
    manageOperations: boolean;
  };
};

export type AdminPortalRoleProjection = PortalRoleProjectionBase<"super_admin"> & {
  capabilities: {
    manageApprovalCases: boolean;
    manageOperations: boolean;
    manageRoleMemberships: boolean;
    managePlatformSettings: boolean;
  };
};

type PortalRoleProjectionByRole = {
  supplier: SupplierPortalRoleProjection;
  ops_admin: OpsPortalRoleProjection;
  super_admin: AdminPortalRoleProjection;
};

export type PortalRoleProjection<R extends PortalRole = PortalRole> =
  PortalRoleProjectionByRole[R];

// ---- Shop team (gridgo-api docs/SHOP_TEAM_API.md) ----

/**
 * A person's place in a shop. `manager` (gridgo-api#422) also changes hours,
 * products and Staff; it never sees Money or the Owner's settings.
 */
export type ShopRole = "owner" | "manager" | "staff";
export type ShopMemberStatus = "pending" | "active" | "removed";

/** The phone-free person picked on a shared shop PC, as the API names them. */
export type ShopWorker = {
  pinStaffId: string;
  name: string;
  role: "staff" | "manager";
};

/** One shop a person belongs to. `id` is the shop (its Owner account's user ID). */
export type ShopSummary = {
  id: string;
  name: string;
  role: ShopRole;
  status: ShopMemberStatus;
  /** On a shared shop PC: the PIN person working now. Their role is `role`. */
  worker?: ShopWorker;
};

export type ShopMember = {
  userId: string;
  name: string;
  role: ShopRole;
  status: ShopMemberStatus;
  createdAt?: string;
  updatedAt?: string;
  /** Extended team contract only: an account login, as opposed to a PIN record. */
  kind?: "account";
  jobAlerts?: boolean;
  photoFileId?: string | null;
};

/**
 * A phone-free shop person (`/me/shop-team/pin-staff`). Never a GRIDGO user:
 * they work only on the shop's own signed-in PC or phone, by PIN.
 */
export type ShopPinStaff = {
  id: string;
  pinStaffId?: string;
  shopId: string;
  kind: "pin";
  name: string;
  role: "staff" | "manager";
  status: "active" | "removed";
  jobAlerts: boolean;
  photoFileId: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** Picked on a shop device right now. */
  onShift?: boolean;
};

/** Who did best this week. Never a slowest list. */
export type ShopTeamFastest = {
  userId?: string;
  pinStaffId?: string;
  name: string;
  badge: "fastest_this_week";
};

/** One person's week, sent to Owners and Managers only. */
export type ShopTeamMemberStats = {
  userId?: string;
  pinStaffId?: string;
  name: string;
  jobsThisWeek: number;
  acceptedJobs: number;
  /** Null when no acceptance was measured. */
  averageAcceptSeconds: number | null;
};

export type ShopTeamMission = {
  code: string;
  targetJobs: number;
  acceptedJobs: number;
  quickAcceptedJobs: number;
  completed: boolean;
};

export type ShopTeamStats = {
  weekStartsAt: string;
  weekEndsAt: string;
  fastestThisWeek: ShopTeamFastest | null;
  mission: ShopTeamMission | null;
  /** Owners and Managers only. */
  members?: ShopTeamMemberStats[];
};

export type ShopTeamSettings = {
  jobsHandledBy: "just_me" | "me_and_staff";
  showRankingToStaff: boolean;
};

/** `owner`: a manager's claim link for the shop's owner (guided sign-up). */
export type ShopInviteKind = "email" | "phone" | "qr" | "link" | "owner";
export type ShopInviteStatus = "open" | "claimed" | "revoked" | "expired";

export type ShopInvite = {
  id: string;
  shopId: string;
  kind: ShopInviteKind;
  /** The email or E.164 phone for those kinds; null for QR and link. */
  identity: string | null;
  createdAt: string;
  expiresAt: string;
  claimedBy?: string | null;
  status: ShopInviteStatus;
  /** On a discovered invite only: the shop that sent it. */
  shop?: ShopSummary;
};

/** Who did something on an order: a shop person, staff of GRIDGO, or `system`. */
export type OrderActor = {
  userId: string | null;
  name: string;
  /** `owner` / `manager` / `staff` for shop actions, a platform role, or `system`. */
  role: string;
  /** Set when a PIN person did it on the shop's shared PC or phone. */
  pinStaffId?: string | null;
};

/** One recorded action on an order (`order.actions`, Operations and the shop only). */
export type OrderAction = {
  id: string;
  at: string;
  action: string;
  actor: OrderActor;
};

export type TimelineEntry = {
  at: string;
  state: string;
  /** The person behind this entry, as they were when they did it. */
  actor?: OrderActor | null;
  /**
   * Who moved it. Absent on a supplier's timeline: the API keeps only
   * `{ at, state, note }` there (gridgo-api SUPPLIER_JOB_READINESS_API.md).
   */
  by?: string;
  note: string;
  /** Set on the row the API writes when a Proof of Fulfilment or delivery photo is attached. */
  fileId?: string | null;
  /** Set on proof-attach and payout-release rows: which payout share the row is about. */
  milestoneCode?: string | null;
};

// ---- Split digital payment (v2) ----

/**
 * Portal names for the client online collections. The live API stores these as
 * `initial` and `final_online`; pickup plans often have only the first.
 */
export type PaymentInstallment = "downpayment" | "balance";

export type PaymentStatusCode =
  | "not_submitted"
  | "pending_confirmation"
  | "confirmed"
  /** Only on orders migrated from the pre-v2 model. */
  | "legacy_confirmed"
  /**
   * The ₱0 balance of an order paid in full up front. Nothing to submit,
   * confirm or reject (`409 balance_not_required`); every gate reads it as settled.
   */
  | "not_required";

export type PaymentRecord = {
  amountMinor: number;
  method: string;
  status: PaymentStatusCode | string;
  /** Client-supplied transfer reference, e.g. `GCASH-ABC123`. */
  reference: string | null;
  submittedAt: string | null;
  confirmedAt: string | null;
  confirmedBy: string | null;
  /** `manual_ops` for a confirmation made from this portal. */
  confirmationSource: string | null;
  // Set when Operations sent the last attempt back. All three are cleared the
  // moment the client resubmits; the rejection itself stays on the timeline.
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  /** Client-visible. What Operations told them to fix. */
  rejectionReason?: string | null;
  /** Client-uploaded QR-transfer photo. */
  proofFileId?: string | null;
};

/**
 * Present installments after mapping. A pickup plan may omit the balance; an
 * upfront order keeps it at ₱0 with status `not_required`.
 */
export type OrderPayments = Partial<Record<PaymentInstallment, PaymentRecord>>;

// ---- Milestone payouts (v2) ----

/**
 * Stage codes of the payout plans the API has shipped. Plan 2 (escrow, every
 * order committed from 25 Sep 2026): `production_started`, `delivered`,
 * `issue_window`. Plan 1 (legacy four stages): `printing`, `packaging_qc`,
 * `delivered`, `retention`. Screens render whatever stages an order carries,
 * in array order — a future plan adds codes without a screen change.
 */
export type PayoutMilestoneCode =
  | "production_started"
  | "printing"
  | "packaging_qc"
  | "delivered"
  | "issue_window"
  | "retention";

/**
 * `superseded`: a client refund settlement closed this unpaid stage. It was
 * never paid and never will be; what the shop is still owed became a separate
 * `SupplierSettlementPayout`. Never present it as paid.
 */
export type PayoutMilestoneStatus =
  "pending_pof" | "pof_attached" | "released" | "superseded";

/**
 * What a stage's release waits on: the shop's own proof, the rider's delivery
 * evidence, or the complaint window closing with no open claim.
 */
export type PayoutReleaseRequirement =
  "shop_proof" | "delivery_proof" | "issue_window_closed";

/** `1` legacy four stages, `2` the escrow split; `null` before commitment. */
export type PayoutPlanVersion = 1 | 2;

export type PayoutMilestone = {
  code: PayoutMilestoneCode | string;
  /** The API's shop-facing name for the stage. Absent on an older API. */
  label?: string | null;
  /** Share of the supplier's own price — not of the client total. */
  sharePercent: number;
  /** What the release desk waits on. Absent on an older API (plan 1 by code). */
  releaseRequires?: PayoutReleaseRequirement | string | null;
  /** Ops / Super Admin and the assigned supplier only. */
  amountMinor?: number;
  status: PayoutMilestoneStatus | string;
  /** Proof of Fulfilment files backing this milestone. */
  pofFileIds: string[];
  releasedAt?: string | null;
  releasedBy?: string | null;
  legacyFulfilment?: boolean;
  /** The wallet receipt screenshot bound at release. Ops / Super Admin and the assigned shop. */
  receiptFileId?: string | null;
  /** The wallet's reference number typed at release. Same visibility. */
  reference?: string | null;
  /**
   * What a late-production deduction took off this stage. `amountMinor` is
   * already net of it; the two add back to the stage's original share. Absent
   * or 0 means none. Ops / Super Admin and the assigned shop only.
   */
  productionDeductionMinor?: number;
  /** Set when a refund settlement closed this stage unpaid. */
  supersededAt?: string | null;
  supersededBySettlementId?: string | null;
};

/** Released against outstanding, as the API reports it to Operations. */
export type SupplierSettlement = {
  totalSupplierEarningsMinor?: number;
  supplierReleasedMinor?: number;
  supplierOutstandingMinor?: number;
  /** Present once the order moved shop: signed, what the substitute's price changed the stages by. */
  shopMovePriceAdjustmentMinor?: number;
  [key: string]: number | undefined;
};

/**
 * Ops / Super Admin only. The delivery fee on one order, who it belongs to,
 * and how much of it has actually been collected. Collection is summed over
 * confirmed payments before the snapshot rate is applied.
 */
export type DeliverySettlement = {
  deliveryFeeMinor: number;
  riderCommissionBps: number;
  riderPayoutMinor: number;
  platformDeliveryShareMinor: number;
  /** Confirmed gross delivery collection, both shares. */
  collectedMinor?: number;
  riderCollectedMinor?: number;
  platformCollectedMinor?: number;
};

// ---- Rider pickup checklist (v2) ----

export type PickupCheckCode =
  | "quantity_match"
  | "specification_match"
  | "visible_defects"
  | "packaging_integrity"
  | "documentation"
  | "supplier_sign_off";

export type PickupCheck = {
  code: PickupCheckCode | string;
  passed: boolean;
};

/**
 * `escalation_resolved`: Operations answered a failed check and the rider must
 * repeat all six checks and a fresh count before taking the package.
 */
export type PickupChecklistStatus =
  | "not_started"
  | "passed"
  | "failed_escalated"
  | "escalation_resolved"
  // Rider-packs handover: six passes on the unpacked products, custody not moved yet.
  | "inspected";

/**
 * What the rider counts at the counter, one row per order line. The API
 * derives `expectedQuantity` in pieces from the order's immutable snapshots
 * (two packs of 100 is 200). An older order without line items has one row
 * with `lineItemId: null`. Contract: "Counter count" in the API doc.
 */
export type PickupCountItem = {
  lineItemId: string | null;
  itemName: string;
  expectedQuantity: number;
};

/** One line as the rider counted it, beside what the order says. */
export type PickupCount = {
  lineItemId: string | null;
  expectedQuantity: number;
  countedQuantity: number;
};

/** The shop's signature on the rider's phone that hands custody over. */
export type HandoffSignature = {
  fileId: string;
  signerName: string;
  signedAt: string;
  riderId: string;
  checklistHash?: string;
};

export type PickupChecklist = {
  status: PickupChecklistStatus | string;
  checks: PickupCheck[];
  /** Absent on checks recorded before counting was required: "Not recorded". */
  counts?: PickupCount[];
  evidenceFileIds: string[];
  failureNote: string | null;
  completedAt: string | null;
  completedBy: string | null;
  escalationId: string | null;
  /** Trained sign-off line the rider says at handoff. */
  signOffPrompt?: string;
  /** `null` on a failed attempt; absent on checks recorded before signatures. */
  handoffSignature?: HandoffSignature | null;
  /**
   * Rider-packs handover only. `status: "inspected"` is a passing check of
   * the unpacked products that has not moved custody yet; the final pickup
   * keeps the inspection it confirmed and the packed photos.
   */
  inspectionId?: string;
  inspectedAt?: string;
  packedPhotoFileIds?: string[];
};

export type DeliveryEvidence = {
  fileId: string;
  evidenceType: "photo" | "signature" | string;
  riderId: string;
  recordedAt: string;
};

/** Commission-inclusive, client-safe estimate shown before a supplier is chosen. */
export type PriceRange = {
  subtotalMinMinor: number;
  subtotalMaxMinor: number;
  deliveryFeeStatus: "pending_supplier_assignment" | "final" | string;
};

/** How big a checkout line is, in thousandths of `unit` (not millimetres). */
export type OrderLineMeasurement = {
  pages?: number;
  widthMilli?: number;
  heightMilli?: number;
  lengthMilli?: number;
  unit?: string | null;
};

/**
 * A design kept at a sharing link instead of (or beside) an uploaded file.
 * Snapshotted at checkout; HTTPS only. Contract: "Artwork design links" in
 * `gridgo-api/docs/ORDER_MATCH_API.md`.
 */
export type ArtworkLinkFormat =
  "canva_link" | "google_drive" | "dropbox" | "we_transfer" | "other_link";

export type ArtworkLink = {
  formatCode: ArtworkLinkFormat | (string & {});
  url: string;
  /** The client's own name for it ("Logo design"); absent when they gave none. */
  label?: string | null;
};

/**
 * One entry in a line's ordered artwork: an uploaded file or a design link,
 * each with an optional client label ("Front", "Back", "Logo PDF"). At most
 * ten per line, in the client's order; the first file is `artworkFileId`.
 * File entries carry a short-lived signed link when the API could sign one.
 * Contract: "Multiple artwork attachments" in `gridgo-api/docs/ORDER_MATCH_API.md`.
 */
export type ArtworkAttachment =
  | {
      kind: "file";
      fileId: string;
      label?: string | null;
      downloadUrl?: string;
      downloadUrlExpiresAt?: string;
    }
  | {
      kind: "link";
      formatCode: ArtworkLinkFormat | (string & {});
      url: string;
      label?: string | null;
    };

/** One print line on a placed order. */
export type ProductionItem = {
  id: string;
  itemName: string;
  quantity: number;
  pricingUnit?: string | null;
  packageQty?: number | null;
  measurement: OrderLineMeasurement | null;
  structuredSpec?: Record<string, unknown>;
  options?: Array<{ groupName: string; label: string }>;
  /** Ops / Super Admin. The shop's stored unit price and line total. */
  effectiveUnitPriceMinor?: number | null;
  lineSubtotalMinor?: number | null;
  documentPages?: { total?: number | null; range?: string | null; printed?: number | null } | null;
  artworkFileId?: string | null;
  /** Design links on this line; `[]` when none, absent on an older API. */
  artworkLinks?: ArtworkLink[];
  /** Every file and link on this line, in order; absent on an older API. */
  artworkAttachments?: ArtworkAttachment[];
  mockupFileId?: string | null;
  /**
   * The client's special instructions for this line (≤ 300 characters),
   * contact details already masked by GRIDGO; empty or absent when none.
   * Read through `@/lib/order-changes`.
   */
  specialInstructions?: string | null;
  /** The latest change the client agreed to (and paid for) on this line. */
  agreedChange?: { id: string; proposedSpec: string; appliedAt: string } | null;
  /**
   * What the uploaded files measured against the product type at checkout,
   * and which warnings the client accepted. Frozen when the order was placed;
   * `null` on older orders and lines with no uploaded file, absent on an older
   * API. Read through `@/lib/artwork-guidance`.
   */
  artworkGuidance?: ArtworkGuidanceRecord | null;
  /**
   * How the client asked for the file to sit on the paper. `null` on products
   * without a layout choice and on older orders, absent on an older API.
   * Read through `@/lib/print-layout`.
   */
  printLayout?: PrintLayoutCode | null;
  /** The fit check as the client saw it at checkout, frozen with the order. */
  printLayoutCheck?: PrintLayoutCheck | null;
  /**
   * The client's exact colours, agreed at checkout and frozen with the order;
   * `[]` when none and on older orders, absent on an older API. Read through
   * `@/lib/color-targets`.
   */
  colorTargets?: ColorTargetRecord[];
  /** The colours GRIDGO read from each uploaded file on the line. Design links have none. */
  artworkColors?: ArtworkColorsRecord[];
  /**
   * Copies of each page or sets of the whole document; both mean selected
   * pages × quantity sheets. `null` on fixed-price lines that never chose.
   */
  quantityMode?: QuantityMode | null;
  totalSheets?: number | null;
  /**
   * Each page's strong colour, tier and sheet price, frozen at checkout as
   * the evidence in a price dispute. Shop rates for the shop; staff also get
   * the client's all-in figures. Read through `@/lib/colour-pricing`.
   */
  colourPricing?: ColourQuote | null;
  /** The latest colour correction the client agreed to (and paid for) on this line. */
  agreedColourCorrection?: (ColourCorrection & { id: string; appliedAt: string }) | null;
  /**
   * A hardbound book's cover and spine, agreed at checkout and frozen with
   * the order. `null` on products that do not ask and on older orders,
   * absent on an older API. Read through `@/lib/cover-spine`.
   */
  coverSpine?: CoverSpineRecord | null;
  /**
   * Immutable confirmed product selection on placed preview product orders.
   * Present for production parties only; omitted for riders and non-preview
   * orders. Read through `@/lib/product-selection`.
   */
  productSelection?: OrderProductSelection | null;
  /**
   * Accepted Ask terms alongside `productSelection` on accepted Ask preview
   * product orders. Omitted for riders, fixed-price orders without Ask terms,
   * and non-preview orders. Read through `@/lib/product-selection`.
   */
  agreedTerms?: OrderProductAgreedTerms | null;
};

export type OrderProductSelectionMode =
  | "each"
  | "table"
  | "pack"
  | "area"
  | "length"
  | "unit"
  | "job"
  | "ask";

export type OrderProductSelectionChoice = {
  id?: string;
  group: string;
  name: string;
};

export type OrderProductSelection = {
  productId: string;
  version: number;
  name: string;
  description?: string;
  mode: OrderProductSelectionMode;
  quantity: number;
  choices: OrderProductSelectionChoice[];
  rush?: boolean;
  cellId?: string;
  size?: string;
  material?: string;
  packQty?: number;
  widthMilli?: number;
  heightMilli?: number;
  lengthMilli?: number;
  unit?: string;
};

export type OrderProductAgreedTerms = {
  use?: string;
  placement?: string;
  recommendedOptions?: string;
};

// ---- Hardbound cover and spine ----
// Contract: gridgo-api docs/HARDBOUND_COVER_API.md.

export type CoverChoice = "first_page" | "separate_file" | "text_only";

/** What is lettered on the spine, as GRIDGO stores it. */
export type SpineDetails = {
  institutionCode: string | null;
  title: string;
  author: string;
  month: number;
  year: number;
};

/**
 * An order line's cover and spine. `cover` is an open string: a choice added
 * after this build must never break a screen.
 */
export type CoverSpineRecord =
  | {
      status: "given";
      cover: CoverChoice | (string & {});
      coverFileId: string | null;
      spine: SpineDetails;
      spineDate?: string | null;
      spineSummary?: string | null;
    }
  | {
      status: "not_given";
      cover?: null;
      coverFileId?: null;
      spine?: null;
      spineDate?: null;
      spineSummary?: null;
    };

// ---- Exact colours ----
// Contract: gridgo-api docs/EXACT_COLOURS_API.md.

export type CmykValues = { c: number; m: number; y: number; k: number };

/** One colour the client named, as GRIDGO normalised it. */
export type ColorTargetRecord = {
  label: string;
  format: "pantone" | "cmyk" | "hex" | (string & {});
  /** What to show as text: `PANTONE 201 C`, `C0 M100 Y65 K34`, `#1A5FB4`. */
  value: string;
  cmyk: CmykValues | null;
  hex: string | null;
  /** Null for a Pantone without the client's approximate hex: text only. */
  swatchHex: string | null;
  swatchApproximate: boolean | null;
};

/** One colour GRIDGO read from a file. */
export type ArtworkColorRecord = {
  kind: "spot" | "process" | "pixels" | (string & {});
  name: string | null;
  space: "cmyk" | "rgb" | "gray" | (string & {}) | null;
  cmyk: CmykValues | null;
  hex: string | null;
  uses: number | null;
  /** A PNG colour's share of the opaque pixels, 10000 = all. */
  shareBps: number | null;
};

/** `file.detected.colors`: what GRIDGO read when the file was uploaded. */
export type ArtworkColorsRead = {
  version?: number;
  status: "read" | "partial" | "unknown" | (string & {});
  reasons: string[];
  colors: ArtworkColorRecord[];
};

export type ArtworkColorsRecord = { fileId: string; colors: ArtworkColorsRead | null };

// ---- Print layout ----
// Contract: gridgo-api docs/PRINT_LAYOUT_API.md.

/** A layout code; a code added after this build reads as itself, tidied. */
export type PrintLayoutCode =
  | "fit_to_paper"
  | "actual_size_centered"
  | "actual_size_original_position"
  | (string & {});

/** A paper option of the listing, measured in thousandths of a millimetre. */
export type PrintLayoutPaper = {
  optionId: string;
  label: string;
  widthMilli: number;
  heightMilli: number;
  pageSize: string | null;
};

export type PrintLayoutFilePage = {
  widthMilli: number;
  heightMilli: number;
  pageSize: string | null;
  orientation?: string | null;
  largestShortSideMilli?: number | null;
  largestLongSideMilli?: number | null;
  mixedPageSizes?: boolean | null;
};

/**
 * The fit check: the file's page against the chosen paper. When GRIDGO has
 * already prepared the file for the paper (an Express line's prepared
 * output), the API sends only `{ prepared: true, outputAlreadyApplied: true }`
 * and none of the fit fields, so every field below may be absent. Read it
 * through `@/lib/print-layout`.
 */
export type PrintLayoutCheck = {
  prepared?: boolean;
  outputAlreadyApplied?: boolean;
  supportedLayouts?: PrintLayoutCode[];
  layout?: PrintLayoutCode | null;
  paper?: PrintLayoutPaper | null;
  files?: Array<{
    fileId: string;
    page: PrintLayoutFilePage | null;
    exceedsPaper: boolean | null;
  }>;
  exceedsPaper?: boolean | null;
  cutOff?: boolean | null;
  scaleChanges?: boolean | null;
  suggestedPaper?: PrintLayoutPaper | null;
  unknown?: Array<{ code: string; fileId?: string | null }>;
};

// ---- Artwork guidance ----
// Contract: gridgo-api docs/ARTWORK_GUIDANCE_API.md.

/** One product type's target. `minimumDpi` 50–1200, or null for no resolution check. */
export type ArtworkGuidanceTarget = {
  minimumDpi: number | null;
  /** `false`: the product type expects CMYK, so an RGB file gets a warning. */
  acceptsRgb: boolean;
};

/** `settings.artworkGuidance`: the default and each product type's own target. */
export type ArtworkGuidanceSettings = {
  version: 1;
  default: ArtworkGuidanceTarget;
  /** Keyed by taxonomy subcategory code; a code without an entry uses `default`. */
  subcategories: Record<string, ArtworkGuidanceTarget>;
};

export type ArtworkColorMode = "rgb" | "cmyk" | "grayscale" | "mixed";

export type ArtworkGuidanceWarning =
  | {
      code: "low_resolution";
      effectiveDpi: number;
      minimumDpi: number;
      /** When the client accepted it; null when nobody did. */
      acceptedAt: string | null;
    }
  | {
      code: "color_mode";
      colorMode: ArtworkColorMode | string;
      expectedColorMode: string;
      acceptedAt: string | null;
    };

export type ArtworkGuidanceFile = {
  fileId: string;
  /** Null when the file does not say (Word, a PDF naming no colour space). */
  colorMode: ArtworkColorMode | string | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  /** At the ordered size, limiting side. Null without pixels or a size. */
  effectiveDpi: number | null;
  warnings: ArtworkGuidanceWarning[];
};

/** The order line's frozen record (`productionItems[].artworkGuidance`). */
export type ArtworkGuidanceRecord = {
  version: number;
  evaluatedAt: string;
  subcategoryCode: string | null;
  minimumDpi: number | null;
  acceptsRgb: boolean;
  /** `cmyk`, or `rgb_accepted` when the product type takes RGB. */
  expectedColorMode: string;
  /** Thousandths of a millimetre; null when the line names no size. */
  orderedSize: { widthMilli: number; heightMilli: number } | null;
  files: ArtworkGuidanceFile[];
  openWarningCount: number;
};

export type PhysicalInvoiceRequest = {
  contactPerson: string;
  officeAddress: string;
  operatingHours: string;
  requestedAt: string;
  promisedDeliveryAt?: string | null;
};

export type OrderCash = {
  method: "cash";
  /** Send back as `expectedVersion` on every cash write. */
  version: number;
  status:
    | "due"
    | "collected"
    | "work_stopped"
    | "online_repayment_required"
    | "no_show_repaid"
    | "cancelled"
    | (string & {});
  noShowWaitSeconds?: number;
};

/** The order's cash split, all PHP centavos. */
export type CashAmounts = {
  /** What the rider pays the shop at pickup. */
  shopMinor: number;
  /** What the rider collects from the client. */
  collectMinor: number;
  /** GRIDGO's share, reserved from the rider's wallet at accept. */
  gridgoMinor: number;
  /** The rider's earnings. */
  riderMinor: number;
  voucherMinor?: number;
  productionDeductionMinor?: number;
  gridgoFeeShareMinor?: number;
};

export type CashOrderIncident = {
  id: string;
  orderId?: string;
  shopId?: string;
  riderId?: string;
  amountMinor: number;
  resolvedMinor: number;
  remainingMinor: number;
  status: "outstanding" | "resolved" | (string & {});
  incidentVersion?: number;
  createdAt?: string;
};

/** A client-paid transfer waiting for (or past) Operations' check. */
export type CashTransferSubmission = {
  reference: string | null;
  proofFileId: string | null;
  submittedAt: string;
  noTransferRequired?: boolean;
};

export type CashRemedy = {
  id: string;
  decisionId: string;
  issueId: string;
  remedyType: "partial_refund" | "full_refund" | "reprint" | "replacement" | (string & {});
  status: "reserved" | "unknown" | "failed" | "paid" | (string & {});
  payerId: string;
  amountMinor: number;
  advanceMinor: number;
  heldFeeMinor: number;
  fault?: string;
  sourceWallet?: string;
  provider?: string;
  reservedAt?: string;
  paidAt?: string;
  reference?: string;
};

/** Operations' view of where a cash order stands (`cashProgress`). */
export type CashProgress = {
  version?: number;
  shopPaidAt?: string;
  shopReceiptFileId?: string;
  collectedAt?: string;
  noShowStartedAt?: string;
  contactMethod?: "call" | "message" | (string & {});
  noShowReportedAt?: string;
  noShowPhotoFileId?: string;
  noShowReason?: string;
  noShowApprovedAt?: string;
  rejectedReports?: { at: string; reason: string; photoFileId?: string }[];
  repayment?: CashTransferSubmission;
  repaymentConfirmedAt?: string;
  rejectedRepayments?: (CashTransferSubmission & { reason: string; at: string })[];
  redelivery?: {
    id: string;
    feeMinor: number;
    quotedAt?: string;
    expiresAt?: string;
    payment?: CashTransferSubmission;
    paidAt?: string;
    deliveredAt?: string;
  };
  incident?: CashOrderIncident;
  unpaidCancellation?: { at: string; reasonCode: string };
  remedyDestination?: { qrFileId: string; accountName: string; revision: number };
  remedy?: CashRemedy;
  remedyAttempts?: (CashRemedy & { reason?: string; at?: string })[];
};

export type Order = {
  heldPayment?: HeldPayment | null;
  id: string;
  /** A test account's simulated order (docs/REVIEW_DATA_API.md in gridgo-api). */
  reviewData?: boolean;
  clientId: string;
  /**
   * Operations and Super Admin only. The client's name from their user
   * record. Null when that record has no name. Absent for a client, a shop,
   * and a rider.
   */
  clientName?: string | null;
  /**
   * Super Admin only: the client's exact email, the phrase typed back to
   * remove the order. Absent for every other role.
   */
  clientEmail?: string | null;
  /**
   * Super Admin only: whether `POST /ops/orders/:id/remove` would accept this
   * order now, and the reason code when it would not (`payout_released`,
   * `refund_activity`, `payment_submitted`, `financial_activity`,
   * `shop_assigned`; see `docs/ORDER_REMOVAL_API.md` in gridgo-api). Absent
   * from an older API, which means unknown: the API still refuses on submit.
   */
  removal?: { allowed: boolean; blockedReason: string | null } | null;
  supplierId: string | null;
  riderId: string | null;
  /** Cash on delivery: present only on a cash order (`CASH_ON_DELIVERY_API.md`). */
  cash?: OrderCash;
  /** Operations and the assigned rider only. */
  cashAmounts?: CashAmounts;
  /** Operations only: the order's private cash progress. */
  cashProgress?: CashProgress;
  /** Operations, the rider and the shop: the shop-cash claim on this order. */
  cashIncident?: CashOrderIncident | null;
  /** Operations and the shop. */
  cashSettlement?: {
    grossPaidMinor: number;
    returnedMinor: number;
    netPaidMinor: number;
    currentObligationMinor: number;
  };
  /** Operations and the client: a paid redelivery after a no-show. */
  cashRedelivery?: {
    id: string;
    feeMinor: number;
    paidAt: string | null;
    deliveredAt: string | null;
  } | null;
  /**
   * The shop at the counter. Operations, Super Admin, the assigned shop, and
   * the rider already receive it (`supplierContactFor`). Absent on a client
   * payload. `shopName` is the trading name; `groupLabel` stays "Shop A".
   */
  supplierContact?: {
    shopName: string | null;
    contactName: string | null;
  } | null;
  /**
   * The shop's conversation with the rider collecting this job, when GRIDGO
   * has opened one. Absent means there is no conversation. Read through
   * `pickupChatOf` in `src/lib/pickup-chat.ts`.
   */
  pickupChat?: unknown;
  state: string;
  productId?: string | null;
  title: string;
  quantity?: number | null;
  /** Catalog unit from the checkout line (`pack100`, `sqm`, `piece`, …). */
  unit?: string | null;
  size?: string;
  material?: string;
  /** Optional finish note/code; may be empty string. */
  finish?: string | null;
  deadline: string | null;
  address: string;
  /** Checkout may leave this unset; present as an em dash. */
  zone?: string | null;
  pickup?: MapPoint | null;
  dropoff?: MapPoint | null;

  // Money. Every field is PHP minor units.
  // Server-side projection decides which of these a caller receives:
  // supplier price is hidden from the client; commission is Ops / Super Admin only.
  /** Shop's agreed price. Ops / Super Admin and the assigned shop only. */
  supplierSubtotalMinor?: number;
  /** API alias for the same shop price. */
  supplierPriceMinor?: number;
  /** API's net earnings after deductions or settlement; Ops / Super Admin and the assigned shop. */
  supplierEarningsMinor?: number;
  /**
   * The shop's internal production ready-by for supplier/staff reads. Client
   * projections instead put the padded client promise here and never expose
   * the shop's own date. The supplier projection withholds `promiseBy`.
   */
  readyBy?: string | null;
  /** Immutable client promise including review, wait and delivery allowance; withheld from shops. */
  promiseBy?: string | null;
  /**
   * Checkout promised this order under Express: the shop's listing was on
   * Express, so the client's deadline stood even where ordinary production
   * time would miss it. Fixed at checkout. Absent on orders placed before
   * Express; read a missing value as false (`isExpressOrder`).
   */
  express?: boolean;
  /**
   * `"express"` on an order placed through Express's document flow
   * (gridgo-api docs/EXPRESS_API.md). Not the `express` scheduling tag above.
   * Read it, with `expressOrder`, only through `src/lib/express-shop.ts`.
   */
  orderType?: string;
  /** Express document order details, scoped per reader by the API. Shape is read defensively. */
  expressOrder?: ExpressOrderFacts | null;
  /** Group Express metadata when the order belongs to a group order (`operational-model.js`). */
  groupOrder?: {
    id: string;
    memberCount?: number;
    hostName?: string | null;
    shopDecision?: { status?: string | null } | null;
  } | null;
  /** `pickup` (the client collects at the shop) or `delivery`. */
  fulfillmentMode?: string | null;
  /** How the client paid, bounded for shops: `in_app | cash | voucher`. */
  paymentClassification?: string | null;
  /**
   * How the client pays for this order, as the shop-money ledger snapshots it
   * (gridgo-api `clientPaymentSnapshot`). Absent from an older API: read it
   * only through `paymentOf` in `src/lib/shop-labels.ts`.
   */
  clientPayment?: ShopClientPayment | null;
  /**
   * Set only when checkout flagged the order as a big order (gridgo-api
   * `publicBigOrderFor`; off unless `settings.bigOrders.enabled`). The shop
   * sees the flag, queue status, time and triggers, never Operations' notes.
   * Absent means not known, never "not big": read it through `orderTypeOf`.
   */
  bigOrder?: OrderBigOrderFlag | null;
  /** The shop's own record of which order files were opened or downloaded, per person and device. */
  fileAccesses?: ShopFileAccess[];
  /** When the shop actually finished, stamped as it hands over to a rider. */
  readyAt?: string | null;
  /**
   * Late-production (Ops / Super Admin and the assigned shop): the order was
   * severely late, so Operations may review handing it to another shop.
   */
  productionReassignmentEligible?: boolean;
  /** Set when Operations recorded that the shop could not be reached. */
  productionNoCommunication?: { at: string; by: string; reason: string } | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  cancellationReason?: string | null;
  /**
   * GRIDGO's service fee on this order: the rate it was priced at, in basis
   * points, and the amount. Added on top of the shop price. Ops / Super Admin
   * only — the API strips both from every client, supplier and rider payload,
   * and the client is never shown the fee as a line.
   */
  serviceFeeRateBps?: number | null;
  /**
   * The fee GRIDGO keeps: **net** of any organization discount since
   * gridgo-api#155. On an organization order the gross fee and the discount
   * ride beside it (`grossServiceFeeMinor - organizationDiscountMinor`).
   * Read the three through `src/lib/organization-discount.ts`.
   */
  serviceFeeMinor?: number;
  /**
   * Ops / Super Admin. The fee table this order was priced under, frozen at
   * checkout (gridgo-api#220). Version 2 is the bracket table; version 1 a
   * legacy flat rate. Orders on version 2 carry `serviceFeeRateBps: null`:
   * never infer one whole-order rate for them. Read through
   * `src/lib/service-fee-brackets.ts`.
   */
  serviceFeeSchedule?: ServiceFeeSchedule | null;
  /** Ops / Super Admin. How the gross fee was worked out, bracket by bracket. */
  serviceFeeWorking?: ServiceFeeWorkingRow[] | null;
  /** Ops / Super Admin. The fee before the organization discount. */
  grossServiceFeeMinor?: number;
  /** Ops / Super Admin. The discount rate snapshotted at checkout; 0 for everyone else. */
  organizationDiscountRateBps?: number;
  /**
   * The organization discount in pesos, funded from GRIDGO's fee. The client
   * sees this one too ("Organization discount -₱X"); it is already taken off
   * `totalMinor`. 0 or absent when the client is not an approved organization.
   */
  organizationDiscountMinor?: number;
  /** Ops / Super Admin. GRIDGO's revenue on this order, gross and net of the discount. */
  platformRevenue?: PlatformRevenue;
  /**
   * A GRIDGO-funded voucher on this order (gridgo-api#204, VOUCHERS_API.md).
   * Ops / Super Admin and the owning client only; the API strips it, and the
   * five figures below, from shops and riders. On a basket group the line is
   * that group's share of the one voucher. It replaces the organization
   * discount (only one applies) and comes out of GRIDGO's service fee first,
   * then delivery; the shop price, payout stages and rider pay never move.
   * `totalMinor` is already after it. Read through `src/lib/vouchers.ts`.
   */
  voucher?: OrderVoucherLine | null;
  voucherDiscountMinor?: number;
  /** Of the voucher, the part taken off GRIDGO's service fee. */
  voucherServiceFeeMinor?: number;
  /** Of the voucher, the part taken off delivery (only once the fee is used up). */
  voucherDeliveryMinor?: number;
  /** The service fee the client actually pays after the voucher. */
  clientServiceFeeMinor?: number;
  /** The delivery the client actually pays after the voucher. */
  clientDeliveryFeeMinor?: number;
  /** Ops / Super Admin money reporting: the voucher line with its funding split. */
  voucherFunding?: OrderVoucherLine;
  /**
   * Ops / Super Admin, whole-order (launch) vouchers only (gridgo-api#315):
   * the part of the voucher taken off the shop price, and what GRIDGO itself
   * pays the shop and the rider so their gross pay stands. The API strips
   * all three from the client, shop and rider.
   */
  coversOrderTotal?: boolean;
  voucherSupplierMinor?: number;
  gridgoSupplierTopupMinor?: number;
  gridgoRiderTopupMinor?: number;
  /**
   * Multi-shop checkout (gridgo-api#150, MULTI_SHOP_CHECKOUT_API.md). A basket
   * is one payment over several shop groups; each group is an ordinary order
   * with its own job. Absent on a single-shop order. Read through
   * `src/lib/baskets.ts`.
   */
  basketId?: string | null;
  /** "Shop A", "Shop B", … — never the shop's trading name. */
  groupLabel?: string | null;
  /**
   * Sample First (gridgo-api#222, SAMPLE_FIRST_API.md): `["sample"]` on a paid
   * sample, `["batch_from_sample"]` on the batch ordered from it. Absent on
   * every other order. Read through `src/lib/sample-first.ts`.
   */
  orderTags?: string[] | null;
  /** The batch draft linked to a sample or a batch order. */
  sampleBatchDraftId?: string | null;
  /** On a sample: its batch order, once the client ordered it. */
  batchOrderId?: string | null;
  /** On a batch: the sample order it was held to. */
  sampleOrderId?: string | null;
  /** On a batch: which price it was ordered at. */
  sampleBatchPricing?: SampleBatchPricing | null;
  /** The client's decision on the sample: the batch standard in a dispute. */
  sampleDecision?: SampleDecision | null;
  /**
   * A shop split into separate deliveries (gridgo-api#275, SHOP_DELIVERIES_API.md):
   * this order's place among that shop's deliveries, 1-based. Sent only when
   * `shopDeliveryCount > 1`. Read through `deliveryPositionLabel`.
   */
  deliveryNumber?: number | null;
  shopDeliveryCount?: number | null;
  basketDeadline?: string | null;
  invoiceNumber?: string | null;
  /**
   * The quote-era names for the same two figures. The API never sent them;
   * kept only so older fixtures type-check. Read `serviceFee*` instead.
   */
  commissionRatePercent?: number;
  commissionMinor?: number;
  /** The client's "subtotal" for the work. */
  subtotalMinor?: number;
  /** Haversine metres, supplier shop → dropoff. Chooses the delivery band. */
  deliveryDistanceMeters?: number;
  /** Gross delivery fee the client pays. */
  deliveryFeeMinor: number;
  /**
   * The rider's share of the delivery fee as snapshotted on this order, in
   * basis points, and the two amounts it splits into (rider half-up, GRIDGO
   * the remainder). Ops / Super Admin and the rider only; absent on an API
   * that predates the split, and orders placed before it hold 10,000 (the
   * whole fee to the rider).
   */
  riderCommissionBps?: number;
  riderPayoutMinor?: number;
  platformDeliveryShareMinor?: number;
  /** Ops / Super Admin only. The split with what has been collected. */
  deliverySettlement?: DeliverySettlement;
  /** Subtotal + delivery. What the client owes in full. */
  totalMinor: number;
  /**
   * The share of the total this order takes up front, snapshotted at checkout
   * (100 or 75). Absent on an API that predates it and on orders with no
   * checkout split. Read through `downpaymentPercentOf` in `@/lib/payments`,
   * never directly.
   */
  downpaymentPercent?: number;
  /** `downpaymentPercent` of the total — all of it on an upfront order. */
  downpaymentMinor?: number;
  /** The exact remainder of the total. 0 on an order paid in full up front. */
  balanceMinor?: number;
  priceRange?: PriceRange;
  operationalModelVersion?: number;

  paymentMethod: string | null;
  /** Legacy roll-up summary. `payments` is the authoritative split. */
  paymentStatus: string;
  payments?: OrderPayments;
  /**
   * Which part of the money each installment carries. Ops / Super Admin and
   * the assigned shop. `paymentCode` is the API's own name (`initial`,
   * `final_online`); `gridgoFundedMinor` is the part a voucher pays.
   */
  paymentAllocations?: {
    component: string;
    paymentCode: string;
    amountMinor: number;
    gridgoFundedMinor?: number;
  }[];

  /** True while an active claim hold exists on this order. */
  payoutHold?: boolean;
  /**
   * The payout plan the order was committed under, snapshotted per order.
   * Absent from an API that predates it; read through `payoutPlanVersionOf`.
   */
  payoutPlanVersion?: PayoutPlanVersion | number | null;
  payoutMilestones?: PayoutMilestone[];
  /** Ops / Super Admin and the assigned shop. The API's released-versus-outstanding roll-up. */
  supplierSettlement?: SupplierSettlement;
  /**
   * Client refunds (`gridgo-api/docs/REFUNDS_API.md`). `refundHold`: an active
   * refund request stops work and every payout. `refundDisposition` is set once
   * a settlement is approved; `unpaidBalanceCancelled` means the original
   * unpaid installment is history, not money to collect.
   */
  refundHold?: boolean;
  refundDisposition?: RefundDisposition | null;
  unpaidBalanceCancelled?: boolean;
  /**
   * Ops / Super Admin and the assigned shop. What the shop is still owed after
   * a refund settlement, paid as its own separately labelled item. Never on a
   * client payload.
   */
  supplierSettlementPayouts?: SupplierSettlementPayout[];
  /** Ops / Super Admin only. Client refund totals on this order. */
  refundFinance?: RefundFinance;
  /** Ops / Super Admin and the rider, once settled. */
  refundDeliverySettlement?: {
    riderEntitlementMinor: number;
    settlementId: string;
  } | null;
  /**
   * Ops / Super Admin only. Where the assigned shop wants this money sent:
   * the receiving QR the release desk scans plus the words to check it by.
   * `null` when the shop has not set one up; absent for every other role.
   */
  supplierPayoutAccount?: SupplierPayoutAccount | null;

  pickupChecklist?: PickupChecklist;
  /** What the rider counts at the counter; `null` when the order has no usable quantity. */
  pickupCountItems?: PickupCountItem[] | null;
  deliveryEvidence?: DeliveryEvidence | null;
  /**
   * The rider's handoff reminder, for staff, the rider and the client only.
   * Read it through `deliveryReminderOf` in `src/lib/api/sharing-reminders.ts`.
   */
  deliveryReminder?: Record<string, unknown> | null;
  /** The optional package-only photo; never sent to a shop. */
  deliveryPackagePhotoFileIds?: string[];
  issueWindowOpenedAt?: string | null;
  issueWindowExpiresAt?: string | null;

  promisedDate: string | null;
  /** Service line IDs that justified supplier assignment. */
  matchingServiceIds?: string[] | null;
  /** Proof that the client was told the final price before payment. */
  assignmentNotificationId?: string | null;
  assignmentNotifiedAt?: string | null;

  artworkName: string | null;
  artworkFileIds?: string[];
  /**
   * Checkout lines as the API projects them. Size can live on `structuredSpec.size`
   * or on `measurement` when the listing is billed by area (tarpaulins).
   */
  productionItems?: ProductionItem[];
  /** Shop mockup from the checkout line, when the client attached one. */
  mockupFileIds?: string[];
  /** Retired supplier-proof files, preserved by the migration. */
  proofFileIds?: string[];
  fulfilmentProofFileIds?: string[];
  deliveryPhotoFileIds?: string[];
  /** Progress-only shop photos (`production_photo`). The gallery is `productionProgress`. */
  productionPhotoFileIds?: string[];
  /**
   * The shop's progress photos, signed for this reader. Absent on an API that
   * predates it; read it through `src/lib/production-progress.ts`.
   */
  productionProgress?: ProductionProgress;
  /** Separate packed-work evidence; supplier, client and staff only. */
  packingProgress?: ProductionProgress;
  /**
   * Which shop-to-rider handover this order follows (contract
   * `gridgo-api/docs/SHOP_HANDOVER_API.md`). Staff and the assigned
   * shop/rider only; absent on an older API. Read it through
   * `src/lib/shop-handover.ts`, never from dates or payout amounts.
   */
  handoverFlow?: HandoverFlow;
  /** The handover evidence trail. Staff and the assigned shop/rider only. */
  shopHandover?: ShopHandover | null;
  /** Every staff-forced production step, with its reason. Staff and assigned parties. */
  forcedSteps?: ForcedStep[];
  /**
   * The assigned shop's receipt scans (`gridgo-api/docs/SHOP_RECEIPT_SCAN_API.md`).
   * Operations and Super Admin only; absent on an older API. Read it through
   * `src/lib/receipt-scan.ts`.
   */
  receiptScan?: OrderReceiptScan | null;
  /** True once any step was forced: every app shows "Forced by GRIDGO". */
  forcedByGridgo?: boolean;
  /** Staff only: the reason codes a forced step may carry. */
  forcedStepReasonCodes?: string[];
  /** Staff only: already-packed jobs this shop has presented, across its orders. */
  shopArrivedPackedCount?: number;
  /**
   * What the API would still refuse each packaging step for, as of this read
   * (assigned supplier and Operations/Super Admin). A snapshot, never a
   * reservation: the transition is checked again when pressed. Read it
   * through `src/lib/packaging-readiness.ts`.
   */
  transitionReadiness?: Partial<
    Record<"supplier_self_qc" | "ready_for_dispatch", TransitionReadiness>
  > | null;
  /**
   * Material, zone and the shop's date as the API filled them from the
   * order's own snapshots. A value it could not fill is exactly
   * "Not specified" and is named in `missing`.
   */
  jobDetails?: JobDetails | null;
  /** Wallet receipts Operations bound to released shares. Never sent to clients. */
  payoutReceiptFileIds?: string[];

  createdAt: string;
  updatedAt: string;
  timeline: TimelineEntry[];
  /** Who did each action on this order and when. Operations and the shop only. */
  actions?: OrderAction[];

  /**
   * Where to send a printed invoice, and when Operations promised it would
   * arrive. Absent unless this client asked for one. Hidden from the shop
   * and the rider.
   */
  physicalInvoiceRequest?: PhysicalInvoiceRequest | null;

  /**
   * Operations' file check (gridgo-api#122, contract "Artwork checkout gate and
   * Operations handoff" in ORDER_MATCH_API.md). The shop sees nothing of the
   * order until it is `passed`. Ops / Super Admin and the owning client; absent
   * on an older order or API. Read through `src/lib/file-check.ts`.
   */
  fileCheck?: FileCheck | null;
  /**
   * While a new order's file check is pending: when Operations can review it
   * (OPERATING_HOURS_API.md). Ops / Super Admin and the owning client; absent
   * on an order from before operating hours or once the check is decided.
   */
  review?: OrderReview | null;
  /**
   * The assigned shop's one-opening-hour window to accept (SHOP_RECOVERY_API.md).
   * Ops / Super Admin and the assigned shop.
   */
  shopAcceptance?: ShopAcceptance | null;
  /** The open (or last) recovery after a shop could not take or keep the order. */
  shopRecovery?: ShopRecovery | null;
  /** Ops / Super Admin (full record). Every accepted substitute-shop move. */
  shopMoves?: ShopMove[];
  /** The shop's one production-deadline request (ORDER_RESCHEDULE_API.md). */
  rescheduleRequest?: RescheduleRequest | null;
  /** Delivery or hub pick-up, chosen before matching (gridgo-client#158). */
  requestFulfillment?: {
    fulfillmentMode: "delivery" | "pickup";
    dropoff: MapPoint | null;
  } | null;
  /** The hub's schedule and fee as snapshotted at checkout, on a pick-up order. */
  hubPickup?: HubPickup | null;
  /** Ops / Super Admin. Set when Operations holds the file and tells the client. */
  qaHold?: { at: string; by: string; reason: string } | null;
  notes?: string | null;
  /** Optional landmark kept beside the composed address. */
  landmark?: string | null;
  /** Present only when a pin check already recorded one of these. */
  pinWarning?: string | null;
  pinFarFromAddress?: boolean;
  outsideDeliveryArea?: boolean;
  dropoffConfirmation?: {
    status: string;
    requestedAt?: string;
    answeredAt?: string | null;
    point?: MapPoint | null;
    requestedPoint?: MapPoint | null;
    warning?: string | null;
    farFromAddress?: boolean;
    outsideArea?: boolean;
  } | null;
  /** Already inside `deliveryFeeMinor` on a pick-up order. Never add the two. */
  pickupFeeMinor?: number;
  /**
   * The production-finished delivery pin (gridgo-api `docs/DELIVERY_PIN_API.md`):
   * whether the client will be there, and their one change. Absent on a pick-up
   * order, a legacy trip and every supplier payload. Read through
   * `@/lib/delivery-pin`.
   */
  deliveryPin?: DeliveryPin | null;
  /**
   * The delivery fee now, after an applied pin change. `deliveryFeeMinor`
   * stays the checkout fee. Sent only with `deliveryPin`.
   */
  effectiveDeliveryFeeMinor?: number;
  /** The checkout total plus an applied pin change's difference. */
  effectiveTotalMinor?: number;
  /**
   * Special instructions and change requests (gridgo-api
   * `docs/ORDER_CHANGES_API.md`). Read only through `@/lib/order-changes`.
   * `specialInstructions` is an older order's single note; checkout orders
   * carry one per line.
   */
  specialInstructions?: string | null;
  specialInstructionLines?: SpecialInstructionLine[];
  /** The assigned shop's tick that it read the notes, once it accepted. */
  specialInstructionsAcknowledgement?: SpecialInstructionsAcknowledgement | null;
  changeRequests?: OrderChangeRequest[];
  /** Verified change payments on top of the checkout total. Absent until one is confirmed. */
  supplementalTotalMinor?: number;
  totalIncludingSupplementsMinor?: number;
  /**
   * The masked client–shop conversation's window (gridgo-api
   * `docs/ORDER_CLIENT_SHOP_CHAT_API.md`). Counts live on the conversation
   * read, never here. Absent for riders and other shops.
   */
  clientShopChat?: ClientShopChatWindow | null;
  /**
   * What the client approved (gridgo-api `docs/APPROVAL_PROOF_API.md`): a
   * summary only; the full records come from `getApprovalProof`. Absent for
   * riders and for parties the API does not let read it.
   */
  approvalProof?: OrderApprovalProofSummary | null;
};

// ---- Special instructions and change requests (gridgo-api docs/ORDER_CHANGES_API.md) ----

export type SpecialInstructionLine = { lineItemId: string; text: string };

export type SpecialInstructionsAcknowledgement = {
  /** The shop that ticked. Stripped for clients. */
  supplierId?: string;
  at: string;
  /** The notes exactly as the shop read them. */
  lines?: SpecialInstructionLine[];
  /** An older order's single note, when it had one. */
  text?: string;
};

export type OrderChangeStatus =
  | "pending"
  | "pending_payment"
  | "pending_confirmation"
  | "applied"
  | "declined"
  | "closed";

/** The client's QR transfer for a change, and the GRIDGO Team's check of it. */
export type OrderChangePayment = {
  proofFileId: string;
  reference: string;
  submittedAt: string;
  confirmedAt?: string;
  confirmedBy?: string;
};

export type OrderChangeRejectedPayment = OrderChangePayment & {
  rejectedAt: string;
  rejectedBy?: string;
  reason?: string;
};

/** The shop's extra for an applied change, paid with the final payout stage. */
export type OrderChangePayout = {
  status: "pending" | "released" | "superseded";
  amountMinor: number;
  releaseRequires?: string;
  reference?: string | null;
  /** When the extra was paid to the shop. */
  createdAt?: string;
  /** The change it pays, on a released extra. */
  changeId?: string;
  receiptFileId?: string | null;
};

/**
 * One change request. Which fields arrive depends on the caller: the shop
 * never gets the client's total, GRIDGO's fee or the payment; staff get
 * everything.
 */
export type OrderChangeRequest = {
  id: string;
  orderId?: string;
  supplierId?: string;
  lineItemId: string | null;
  status: OrderChangeStatus | (string & {});
  version: number;
  reason: string;
  /** Empty for a time-only request. */
  proposedSpec: string;
  proposedReadyBy?: string | null;
  proposedPromiseBy?: string | null;
  /** The shop's own extra (centavos). Shop and staff only. */
  extraPrincipalMinor?: number;
  /** GRIDGO's added fee on the extra. Staff only. */
  feeMinor?: number;
  /** What the client pays for the change: extra + fee. Client and staff. */
  totalMinor?: number;
  createdAt: string;
  originalInstructions?: string;
  originalReadyBy?: string | null;
  originalPromiseBy?: string | null;
  answeredAt?: string;
  answeredBy?: string;
  appliedAt?: string;
  closedAt?: string;
  closureReason?: string;
  payment?: OrderChangePayment;
  paymentHistory?: OrderChangeRejectedPayment[];
  rejectionReason?: string;
  payout?: OrderChangePayout | null;
  /** A shop's corrected colour pages (`@/lib/colour-pricing`), when the change is one. */
  colourCorrection?: ColourCorrection | null;
  /** Set when this is the client's "pay the rest" for a dearer substitute shop. */
  shopMoveTopUp?: { recoveryId: string; moveId: string } | null;
};

// ---- Delivery pin (gridgo-api docs/DELIVERY_PIN_API.md) ----

/** The client's surcharge transfer for a dearer pin, and Operations' check of it. */
export type DeliveryPinPayment = {
  proofFileId: string;
  reference: string;
  submittedAt: string;
  /** Set when Operations verified it: always the exact difference. */
  amountMinor?: number;
  confirmedAt?: string;
  confirmedBy?: string;
};

export type DeliveryPinChangeStatus = "pending_payment" | "pending_confirmation" | "applied";

/** The one change. A dearer pin is a proposal until its payment is verified. */
export type DeliveryPinChange = {
  id: string;
  status: DeliveryPinChangeStatus | string;
  point: MapPoint;
  zone: DeliveryZoneKey | string;
  distanceMeters: number;
  /** The delivery fee at the new pin. */
  deliveryFeeMinor: number;
  /** Signed: positive is collected from the client, negative is a credit back. */
  feeDifferenceMinor: number;
  createdAt: string;
  appliedAt?: string | null;
  /** A cheaper pin's delivery-fee credit, a `delivery_pin` refund request. */
  refundRequestId?: string | null;
  payment?: DeliveryPinPayment | null;
  /** The last rejected proof's reason, which the client read. */
  rejectionReason?: string | null;
  /** Staff only: the signed split of the difference. */
  riderDifferenceMinor?: number;
  platformDifferenceMinor?: number;
};

export type DeliveryPin = {
  version: number;
  /** `pending` until the client says they will be there (or a change applies). */
  status: "pending" | "confirmed" | string;
  requestedAt: string;
  confirmedAt: string | null;
  /** The effective pin: the original until a change is applied. */
  point: MapPoint;
  zone: DeliveryZoneKey | string;
  notes: string;
  /** Empty means the client receives it themselves. */
  receiverName: string;
  changeUsed: boolean;
  canConfirm: boolean;
  canChange: boolean;
  /** The checkout pin. Never on a rider payload. */
  original?: MapPoint;
  change?: DeliveryPinChange | null;
};

// ---- Operations file check (gridgo-api#122) ----

export type FileCheckStatus = "pending" | "passed" | "failed" | "cancelled";

export type QaCheckId = "artwork" | "spec" | "quantity" | "address";
export type QaChecklist = Record<QaCheckId, boolean>;

export type FileCheck = {
  /** Staff-only explicit ticks. Missing/null means no per-item record. */
  checklist?: { version: 1; checks: QaChecklist } | null;
  status: FileCheckStatus;
  /** When the wait began: checkout, or the client's resubmission. */
  requestedAt: string;
  reviewedAt: string | null;
  /** Ops / Super Admin only. */
  reviewedBy?: string | null;
  /** Why the file was sent back, in words the client reads. */
  reason: string | null;
  /** `prohibited_item` when Operations held or cancelled it for a prohibited item. */
  reasonCode?: string | null;
  /** The full cancellation refund a prohibited-item decision opened. */
  refundRequestId?: string | null;
  /** Computed by the API at read time; 0 once decided. */
  waitingSeconds: number;
};

// ---- Shop acceptance and recovery (gridgo-api SHOP_RECOVERY_API.md) ----

/** A recovery writes its cause here, including the three Operations opens. */
/** One row of `order.fileAccesses` (gridgo-api EXPRESS_API.md "Shop file access"). */
export type ShopFileAccess = {
  jobId: string;
  userId: string;
  deviceId: string;
  fileId: string;
  action: "opened" | "downloaded" | "download_authorized" | (string & {});
  firstAt: string;
  lastAt: string;
  count: number;
};

/** `GET /me/express-settings`: the shop-wide Express switch (Owner only). */
export type ExpressSettings = { expressEnabled: boolean; version: number };

export type ShopAcceptanceStatus = "pending" | "accepted" | ShopFailureKind;

export type ShopAcceptance = {
  supplierId: string;
  assignedAt: string;
  /** Absolute expiry: one hour of the shop's opening time, not 60 wall minutes. */
  deadlineAt: string;
  workingMinutes: number;
  /** Acceptance window length in seconds, when GRIDGO sends it (Express accept-first). */
  windowSeconds?: number | null;
  status: ShopAcceptanceStatus;
  acceptedAt?: string | null;
};

/**
 * How a recovery started. The shop's own failures (`timed_out`, `declined`,
 * `cancelled`) plus the three Operations opens with `POST …/shop-recovery/start`
 * (gridgo-api#225): `late` (still the shop's fault), `gridgo` and `client`.
 */
export type ShopFailureKind =
  "timed_out" | "declined" | "cancelled" | "late" | "gridgo" | "client";

/** What Operations may send to `POST /orders/:id/shop-recovery/start`. */
export type ShopRecoveryCause = "late" | "gridgo" | "client";

/** Who caused the move. The price rule applies to `shop` and `gridgo` only. */
export type ShopRecoveryFault = "shop" | "gridgo" | "client";

export type ShopRecoveryStatus =
  | "awaiting_client"
  | "ops_review"
  | "refund_requested"
  | "refunded"
  | "accepted"
  /** The client chose to pay the rest; the order moved but waits on that transfer. */
  | "awaiting_payment";

/**
 * The substitute-shop price rule on one offer or move (gridgo-api#225,
 * SHOP_RECOVERY_API.md "Substitute-shop price rule"). `O` is the committed
 * shop price, `S` the substitute's. The cap fields are staff only.
 */
export type ShopMovePricing = {
  /** False on a client-caused move: no refund, no cover, original price paid. */
  ruleApplies: boolean;
  fault?: ShopRecoveryFault;
  rule: "cheaper" | "same" | "covered" | "above_cap" | "not_applicable" | (string & {});
  originalPriceMinor: number;
  newPriceMinor: number;
  listedPriceMinor?: number;
  /** `S − O`; negative for a cheaper shop. */
  differenceMinor: number;
  gridgoCoverMinor: number;
  clientPaysMinor: number;
  refundMinor: number;
  capBps?: number;
  serviceFeeMinor?: number;
  capByRateMinor?: number;
  serviceFeeCollectedMinor?: number;
  capMinor?: number;
  /** The cap is lower than the rate gives because less fee was collected. */
  capLimitedByCollection?: boolean;
};

/** The replacement GRIDGO found. Ops / Super Admin see who and when. */
export type ShopRecoveryProposal = {
  supplierId: string;
  pickup?: MapPoint | null;
  /** The replacement shop's ready-by. */
  readyBy: string;
  /** What the client is told. */
  promiseBy: string;
  expiresAt: string;
  /** `option_1` for the primary offer; alternatives carry their own. */
  optionId?: string | null;
  pricing?: ShopMovePricing | null;
  /** Up to three more compatible shops the client may pick instead, in rank order. */
  alternatives?: ShopRecoveryProposal[];
};

export type ShopRecovery = {
  id: string;
  status: ShopRecoveryStatus;
  /** How it started; absent on recoveries from before gridgo-api#225. */
  kind?: ShopFailureKind;
  fault?: ShopRecoveryFault;
  originalSupplierId?: string;
  /** The order state when the shop failed. */
  stage?: string;
  createdAt?: string;
  originalSnapshot?: {
    pickup?: MapPoint | null;
    readyBy: string | null;
    promiseBy: string | null;
  };
  proposal?: ShopRecoveryProposal | null;
  refundRequestId?: string | null;
  acceptedAt?: string | null;
  /** The "pay the rest" change request while the client owes it. */
  topUp?: { changeRequestId: string; amountMinor: number } | null;
};

/**
 * One accepted substitute-shop move (`order.shopMoves`), staff projection.
 * Committed order money never changes; the substitute is paid on its own price.
 */
export type ShopMove = {
  id: string;
  recoveryId: string;
  at: string;
  kind?: ShopFailureKind | null;
  fault: ShopRecoveryFault;
  fromSupplierId?: string | null;
  toSupplierId?: string | null;
  optionId?: string | null;
  /** The primary offer, or one of the alternatives. */
  choice: "replacement" | "alternative" | (string & {});
  paysDifference?: boolean;
  status: "applied" | "awaiting_payment" | "refund_requested" | (string & {});
  pricing?: ShopMovePricing | null;
  gridgoCoverMinor?: number;
  refundMinor?: number;
  clientPaysMinor?: number;
  refundRequestId?: string | null;
  /** `reserved`, or `reconciliation_required` when the difference could not be reserved. */
  refundStatus?: "reserved" | "reconciliation_required" | (string & {}) | null;
  topUpChangeRequestId?: string | null;
  topUpPaidAt?: string | null;
};

/** One timeout, decline or cancellation, from `GET /ops/shop-failures`. */
export type ShopFailureEvent = {
  id: string;
  orderId: string;
  supplierId: string;
  kind: ShopFailureKind;
  fault?: ShopRecoveryFault;
  stage: string;
  reason: string;
  at: string;
  actorId: string | null;
  /** The order's current recovery, which may be a later one. */
  recovery?: ShopRecovery | null;
};

// ---- Production deadline requests (gridgo-api ORDER_RESCHEDULE_API.md) ----

export type RescheduleStatus =
  "pending" | "accepted" | "declined" | "expired" | "operations_required";

export type RescheduleResolution =
  | "rematch_offered"
  | "no_match"
  | "operations_required"
  | "rematched"
  | "refund_requested"
  | "resolved";

/** The Ops / Super Admin projection. */
export type RescheduleRequest = {
  id: string;
  orderId: string;
  supplierId?: string;
  reason: string;
  status: RescheduleStatus;
  requestedAt: string;
  /** requestedAt + 24 hours. */
  expiresAt: string;
  answeredAt: string | null;
  resolution: RescheduleResolution | null;
  refundRequestId: string | null;
  /** True while work and payouts are stopped for this request. */
  workHeld: boolean;
  originalReadyBy?: string | null;
  proposedReadyBy?: string | null;
  originalPromiseBy?: string | null;
  proposedPromiseBy?: string | null;
  canRequestRefund?: boolean;
  rematch?: { id: string; promiseBy: string; expiresAt: string } | null;
  appliedDeductionMinor?: number;
  resolvedAt?: string | null;
  resolutionReason?: string | null;
};

export type RescheduleQueue = {
  /** The shop's lifetime count (before the status filter). */
  totalRequests: number;
  requests: RescheduleRequest[];
};

// ---- Operating hours (gridgo-api docs/OPERATING_HOURS_API.md) ----

/**
 * GRIDGO's own working week: when artwork is reviewed, riders are dispatched
 * and new orders' shop clocks count. One window per open day, Manila time.
 */
export type OperatingHours = {
  /** Always `Asia/Manila`. */
  timeZone: string;
  schedule: {
    /** Always 480. */
    utcOffsetMinutes: number;
    /** One window per open weekday; a weekday left out is closed. */
    week: WeeklyWindow[];
    /** Inclusive Manila dates; at most 100 ranges and 90 distinct days. */
    closures: ScheduleClosure[];
  };
  /** Open-time minutes a review takes, 1–540. */
  artworkReviewMinutes: number;
  /**
   * Open-time minutes GRIDGO adds after a same-day job's production before
   * the client's promised time, 0–600 (default 120; contract "Same-day promise
   * margin control" in `gridgo-api/docs/SCHEDULING_API.md`). Absent from an
   * older API; leaving it out of a save keeps the stored value.
   */
  sameDayPromiseAllowanceMinutes?: number;
  /** Minutes after Manila midnight, 0–1439. Stored only: Priority Delivery is not offered. */
  priorityDispatchCutoffMinute: number;
};

/** The shared timing object: when a review placed at the read instant would happen. */
export type OperatingTiming = {
  timeZone: string;
  isOpenNow: boolean;
  artworkReviewMinutes: number;
  /** Now while open, otherwise the next opening. */
  scheduledReviewAt: string;
  reviewCompletesAt: string;
  /** A closure pushes the review later than the same week without closures. */
  reviewDelayed: boolean;
};

/** `order.review`: a pending file check's live review time. */
export type OrderReview = OperatingTiming & {
  status: "waiting_for_review" | string;
  label: string;
  originallyScheduledReviewAt: string | null;
  outsideHoursNotice: "outside_operating_hours" | null | string;
  /** The client promise, never the shop's internal deadline. */
  readyBy: string | null;
};

// ---- Hub pick-up (gridgo-api OPERATIONAL_MODEL_V2_API.md "Hub pick-up settings") ----

/** One opening window: weekday 0 Sunday … 6 Saturday, minutes after midnight. */
export type WeeklyWindow = { weekday: number; opensMinute: number; closesMinute: number };

/** Inclusive `YYYY-MM-DD` days the hub is shut. */
export type ScheduleClosure = { startDay: string; endDay: string };

// ---- Shop hours ----
// Contract: gridgo-api docs/SHOP_HOURS_API.md. Read through
// `normalizeShopHours` in `src/lib/shop-hours.ts`, never raw.

/** Today's extra hours, a Manila date and minutes after its midnight. */
export type ShopHoursExtension = { day: string; opensMinute: number; closesMinute: number };

/** A shop's hours as the screens read them. */
/** One shop's discovery switches (gridgo-api docs/SHOP_MAP_VISIBILITY_API.md). */
export type ShopMapVisibility = {
  clients: boolean;
  shops: boolean;
  riders: boolean;
  version: number;
};

export type ShopMapAudience = "clients" | "shops" | "riders";

/** One logged change to a shop's switches, newest first. */
export type ShopMapVisibilityChange = {
  id: string;
  at: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  reason: string | null;
  before: ShopMapVisibility;
  after: ShopMapVisibility;
};

/** `GET /ops/shops/:supplierId/map-visibility` and the PATCH answer. */
export type ShopMapVisibilityDetail = {
  supplierId: string;
  mapVisibility: ShopMapVisibility;
  history: ShopMapVisibilityChange[];
};

/** `GET /ops/shops/map-visibility` rows. */
export type ShopMapVisibilityRow = {
  supplierId: string;
  shopName: string | null;
  mapVisibility: ShopMapVisibility;
  /**
   * Ask price (gridgo-api#530): no live Express price for the API's default
   * product (Documents). Absent on an API before it. Read through
   * `readShopExpressPricing`.
   */
  noPricesYet?: boolean;
  /** The same flag for every Express product. */
  expressPricing?: { product: { type?: string; code: string; unit?: string }; noPricesYet: boolean }[];
};

export type ShopHours = {
  /** Shared with `/me/supplier-profile`; a stale one is `409 supplier_profile_stale`. */
  version: number;
  /** The base week: one window per open weekday at the usual hours; a weekday left out is closed. */
  week: WeeklyWindow[];
  /**
   * `schedule.weekdayOverrides`: open weekdays with their own hours, replacing
   * the base window (a half-day Saturday). Absent or `[]`: every open day
   * keeps the base hours.
   */
  overrides?: WeeklyWindow[];
  closures: ScheduleClosure[];
  temporarilyClosed: boolean;
  isOpenNow: boolean;
  /** False when the API holds an older calendar it cannot schedule against. */
  calendarAvailable: boolean;
  /** Now while open, the next opening while closed, null while closed for a while. */
  nextOpeningAt: string | null;
  todayExtension: ShopHoursExtension | null;
  /** `dispatchNotice` is `review_and_dispatch_in_next_working_window`. */
  dispatchWaits: boolean;
};

/** `PATCH /me/shop-hours` without its `expectedVersion`. Fields left out are kept. */
export type ShopHoursPatch = {
  schedule?: {
    utcOffsetMinutes: number;
    week: WeeklyWindow[];
    closures: ScheduleClosure[];
    weekdayOverrides: WeeklyWindow[];
  };
  temporarilyClosed?: boolean;
  extension?: { closesMinute: number } | null;
};

export type WeeklySchedule = {
  utcOffsetMinutes: number;
  week: WeeklyWindow[];
  closures?: ScheduleClosure[];
};

export type HubPickup = {
  /** Read-only: GRIDGO's own counter. */
  point?: MapPoint | null;
  /** `null` means the hours are not set yet — never "open all week". */
  schedule: WeeklySchedule | null;
  feeMinor: number;
};

/** Shop projection only. A knock never carries a client, address or artwork. */
export type ShopKnock = {
  id: string;
  status: "waiting" | "accepted" | "declined" | "expired" | "withdrawn";
  job: {
    productType: "documents" | "plans";
    fulfillmentMode: "pickup" | "delivery";
    items: {
      paper: string;
      colour?: "bw" | "colour" | "blue";
      planType?: "whiteprint" | "blue_ink" | "blue_paper";
      quantity: number;
    }[];
  };
  needed: "now";
  listPriceMinor: number;
  distanceMeters: number | null;
  createdAt: string;
  expiresAt: string;
  answeredAt: string | null;
  orderId?: string;
  statusMessage?: string;
};

/** GET /me/clients-waiting returns anonymous job facts, nearest first. */
export type ClientsWaiting = {
  /** Includes matches beyond the first 50 rows. */
  count: number;
  closed: boolean;
  clients: (ShopKnock["job"]["items"][number] & {
    productType: ShopKnock["job"]["productType"];
    distanceMeters: number;
    needed: "now";
  })[];
};

export type Notification = {
  /** Numeric on inbox and stream rows. Only version 3 opens Clients waiting. */
  demandVersion?: number;
  /** Only a single express_knock notice names a job. */
  knockId?: string;
  knockCount?: number;
  id: string;
  userId: string;
  type?: string;
  orderId?: string | null;
  approvalCaseId?: string | null;
  catalogItemId?: string | null;
  /** The support thread a shop `support_message` is about. */
  threadId?: string | null;
  announcementId?: string | null;
  /** Organization reminders and notices name the organization account. */
  organizationUserId?: string | null;
  /** Category requests can arrive before there is an order. */
  orderFlowRequestId?: string | null;
  /** Quote notices (`ops_quote_*`, `quote_*`) name the quote request. */
  quoteRequestId?: string | null;
  title: string;
  body: string;
  /** Broadcast picture. Public HTTPS link or `/public/announcement-images/<fileId>`. */
  imageUrl?: string | null;
  orderTitle?: string;
  orderState?: string;
  fulfillmentMode?: "pickup" | "delivery";
  collectHold?: boolean;
  read: boolean;
  at: string;
};

export type NotificationInbox = {
  notifications: Notification[];
  snapshot: string | null;
};

export type InvalidateResource =
  | "orders"
  | "jobs"
  | "approvals"
  | "escalations"
  | "claims"
  | "dispatch"
  | "payouts"
  | "notifications"
  | "identity"
  | "catalog"
  | "services"
  | "availability"
  | "settings"
  | "location"
  | "credits"
  | "account-deletion-requests"
  | "issue-reports"
  | "early-access"
  | "chat";

export type InvalidatePing = {
  resource: InvalidateResource;
  id?: string;
};

// ---- Platform settings (v2) ----

/**
 * The four fixed delivery distance zones (gridgo-api#121, "Delivery distance
 * zones" in `OPERATIONAL_MODEL_V2_API.md`). One table drives the distance word
 * a client sees and the delivery fee. Keys, labels, order and limits are fixed;
 * Operations edits only the prices. Rules live in `src/lib/delivery-zones.ts`.
 */
export type DeliveryZoneKey = "nearby" | "away" | "long_distance" | "out_of_zone";

/** Nearby, Away and Long Distance: one flat fee. `maxDistanceMeters` is inclusive. */
export type FlatDeliveryZoneBand = {
  zone: Exclude<DeliveryZoneKey, "out_of_zone">;
  label: string;
  maxDistanceMeters: number;
  feeMinor: number;
};

/**
 * Out of Zone, over 15 km, open-ended. No `feeMinor`: the fee is
 * `baseFeeMinor + perKmMinor × ceil(distanceMeters / 1000)` over the whole
 * distance.
 */
export type OutOfZoneDeliveryBand = {
  zone: "out_of_zone";
  label: string;
  maxDistanceMeters: null;
  baseFeeMinor: number;
  perKmMinor: number;
};

/**
 * A distance band from an API before the zones: a flat fee up to an
 * inclusive ceiling, the last one open-ended (`null`). Shown, never edited.
 */
export type LegacyDeliveryFeeBand = {
  zone?: undefined;
  maxDistanceMeters: number | null;
  feeMinor: number;
};

export type DeliveryFeeBand =
  FlatDeliveryZoneBand | OutOfZoneDeliveryBand | LegacyDeliveryFeeBand;

export type PaymentQr = {
  method: "qr_manual" | string;
  caption: string;
  /**
   * Public path or URL for the current GCash plate. Absent until Operations
   * uploads one; clients then use their bundled fallback.
   */
  imageUrl?: string;
};

/** Live cadence for a shop that has not moved a job waiting on production. */
export type ProductionNudgeUnit = "seconds" | "minutes" | "hours" | "days";

export type ProductionNudge = {
  enabled: boolean;
  afterValue: number;
  afterUnit: ProductionNudgeUnit;
  repeatValue: number;
  repeatUnit: ProductionNudgeUnit;
  maxCount: number;
};

// ---- Service fee brackets ----
// Contract: gridgo-api docs/SERVICE_FEE_API.md (gridgo-api#220).

/** One bracket: the rate on the part of the shop price up to `upToMinor`; null on the last. */
export type ServiceFeeBracket = { upToMinor: number | null; rateBps: number };

/** A legacy flat rate on the whole shop price, as older orders snapshot it. */
export type ServiceFeeScheduleV1 = { version: 1; rateBps: number };

/** Marginal brackets, rounded half-up once per shop/deadline group. */
export type ServiceFeeScheduleV2 = {
  version: 2;
  rounding: "half_up_once";
  brackets: ServiceFeeBracket[];
  /** The settings version that saved it (settings edits only). */
  settingsVersion?: number;
  /** When it prices new orders, as UTC ISO (settings edits only). */
  effectiveFrom?: string;
};

export type ServiceFeeSchedule = ServiceFeeScheduleV1 | ServiceFeeScheduleV2;

/** One line of the fee's working: `taxableMinor × rateBps`, rounded so the rows add to the fee. */
export type ServiceFeeWorkingRow = {
  fromMinor: number;
  upToMinor: number | null;
  rateBps: number;
  taxableMinor: number;
  amountMinor: number;
};

export type ServiceFeeResult = {
  grossServiceFeeMinor: number;
  serviceFeeSchedule: ServiceFeeSchedule;
  serviceFeeWorking: ServiceFeeWorkingRow[];
};

/** `POST /settings/service-fee/preview`: today's table against the proposed one. */
export type ServiceFeePreview = {
  version: number;
  current: ServiceFeeSchedule;
  proposed: ServiceFeeSchedule;
  examples: Array<{
    shopPriceMinor: number;
    previous: ServiceFeeResult;
    next: ServiceFeeResult;
  }>;
};

export type ServiceFeePreviewInput = {
  expectedVersion: number;
  serviceFeeBrackets: ServiceFeeBracket[];
  serviceFeeEffectiveFrom?: string;
};

/** The order fields the money panel reads a fee from. */
export type OrderFeeLike = Pick<
  Order,
  "serviceFeeSchedule" | "serviceFeeWorking" | "serviceFeeRateBps" | "supplierSubtotalMinor"
>;

/** Cash on delivery settings. Amounts are PHP centavos. */
export type CashSettings = {
  enabled: boolean;
  /** Cash is offered only when printing plus service fee is strictly below this. */
  limitMinor: number;
  /** How long a rider waits for the client before reporting a no-show, 60–7,200. */
  noShowWaitSeconds: number;
};

export type SupplierOnboardingSwitches = {
  autoApproveDocuments: boolean;
  unverifiedShopsEnabled: boolean;
};

export type StandardListingVersion = { id: string; version: number };

export type WaitingShop = {
  shopId: string;
  shopName: string | null;
  signupAt: string;
  finishedAt: string | null;
  area: string | null;
  approvalStatus: string;
  listingsWaiting: number;
  standardListingsWaiting: number;
  pendingStandardListings: StandardListingVersion[];
  listingsNeedingRevision: number;
  documentPricesSet: boolean;
  printLayoutsSet: boolean;
  mapPinSet: boolean;
  blockingReason: string | null;
  blockingReasonText?: string | null;
  reviewVersion: string;
};

export type WaitingShopDecision = {
  shopId: string;
  reviewVersion: string;
  expectedStandardListings?: StandardListingVersion[];
  photosUnbranded: boolean;
};

export type WaitingShopApproval = {
  shopId: string;
  outcome: "approved" | "already_approved";
  approvedListingIds: string[];
};

export type WaitingShopResult = WaitingShopApproval | {
  shopId: string;
  status: number;
  error: string;
  blockingReasonText?: string | null;
};

export type PlatformSettings = OrderSwitches & {
  newOrderFlow?: { enabled: boolean };
  oneOrderFlow?: { enabled: boolean };
  supplierOnboarding?: SupplierOnboardingSwitches;
  /**
   * The settings row's version, quoted back as `expectedVersion` on every
   * save so a stale screen cannot overwrite a newer change.
   */
  version: number;
  /** Whole hours, 1–720. One global value — never per order. */
  issueWindowHours: number;
  /**
   * How long a shop may stay silent on a production job, and how often GRIDGO
   * reminds them. Absent on an older settings row; the screen then shows the
   * published defaults.
   */
  productionNudge?: ProductionNudge;
  /**
   * GRIDGO's service fee in basis points of the shop's price (1,000 = 10%),
   * 0–10,000. Added on top of the shop price and folded into the client's
   * total. Operations and Super Admin change it here and see it on every order.
   */
  serviceFeeRateBps: number;
  /**
   * The bracket table pricing new orders (gridgo-api#220). Operations and
   * Super Admin only; the API strips it from everyone else. When present,
   * `serviceFeeRateBps` is kept for old consumers and prices nothing new.
   * Absent on an API from before brackets.
   */
  serviceFeeSchedule?: ServiceFeeSchedule;
  /**
   * A table waiting for its `effectiveFrom`. Once that time has passed the API
   * prices with it, though it stays here as evidence until the next edit:
   * resolve through `scheduleInForce`.
   */
  scheduledServiceFee?: ServiceFeeScheduleV2 | null;
  /**
   * Whether client checkout names the fee (`Service fee · N%`). The pesos
   * stay inside Printing either way. Absent on an older settings row; treat
   * as shown.
   */
  serviceFeeVisibleToClient?: boolean;
  /**
   * Whether clients may file a new printed-invoice request. Super Admin
   * writes it. Absent on an older settings row; treat as off. A request
   * already on file stays visible either way.
   */
  physicalInvoiceRequestsEnabled?: boolean;
  /**
   * The organization discount, in basis points of the same shop price the
   * service fee is charged on (500 = 5%), 0–10,000. Paid out of GRIDGO's fee.
   * Under a flat rate it may never exceed `serviceFeeRateBps` (`400
   * organization_discount_exceeds_service_fee`); under brackets each order's
   * discount is capped at its own fee instead. Super Admin writes it.
   * Absent on an API that predates organization discounts.
   */
  organizationDiscountRateBps?: number;
  /**
   * The share of each delivery fee the rider keeps, in basis points (8,000 =
   * 80% rider, 20% GRIDGO), 0–10,000. Snapshotted on every order when its
   * delivery fee is set. Absent on an API that predates the split — the
   * settings screen then says so instead of offering a control that saves
   * nothing.
   */
  riderCommissionBps?: number;
  /**
   * The daily shop settlement policy (gridgo-api#416, docs/SHOP_MONEY_API.md).
   * Super Admin writes it with a reason. Absent on an API before shop money.
   */
  shopMoney?: ShopMoneySettings;
  /**
   * Deprecated since gridgo-api#229: still stored, no longer controls what a
   * client sees. Not shown or sent by this portal.
   */
  clientRiderLocationRevealDistanceMeters?: number;
  /**
   * How often client maps re-read the rider's position, whole seconds 15–30
   * (default 20). Super Admin writes it. Absent on an API before #229.
   */
  riderLocationRefreshIntervalSeconds?: number;
  /**
   * How old a rider's last fix may be before it is flagged stale, whole
   * seconds 30–600 (default 120). Super Admin writes it.
   */
  riderLocationStaleAfterSeconds?: number;
  /**
   * How much of a new checkout the client pays up front: 100 (the default
   * since 2026-09-25, gridgo-api#66) or 75 (75% now, 25% before delivery).
   * Snapshotted on every order at checkout. Absent on an API that predates
   * it; the settings screen then leaves the control out.
   */
  downpaymentPercent?: number;
  /**
   * GRIDGO's cover for a dearer substitute shop, in basis points of the
   * order's original service fee (default 5,000 = 50%; gridgo-api#225).
   * Super Admin writes it. Absent on an API that predates it.
   */
  shopMoveCoverBps?: number;
  /**
   * How many days published quote options stay open (gridgo-api#226), whole
   * days 1–90, default 7. Super Admin writes it. Absent on an API that
   * predates quote requests.
   */
  quoteValidityDays?: number;
  /**
   * How many days a sampled batch price is held after the sample reaches the
   * client (gridgo-api#222, SAMPLE_FIRST_API.md), whole days 1–90, default
   * 14. Super Admin writes it. Absent on an API that predates Sample First.
   */
  sampleBatchHoldDays?: number;
  deliveryFeeBands: DeliveryFeeBand[];
  /**
   * Late-production penalties: the three tier rates and the real-deductions
   * gate (off by default). Every role reads it; only Super Admin may write it.
   * Absent on an API that predates penalties; the screen then says so.
   */
  productionPenalty?: ProductionPenaltyPolicy;
  /** Super Admin availability switch for new orders; missing means off. */
  hubPickupEnabled?: boolean;
  /** Super Admin handover codes gate; issued codes survive disabling it. */
  handoverOtpEnabled?: boolean;
  /**
   * Cash on delivery (gridgo-api `docs/CASH_ON_DELIVERY_API.md`). Ships off;
   * only Super Admin changes it. Absent on an API without cash.
   */
  cash?: CashSettings;
  /** Seconds a rider has to answer an exclusive offer, 10–120 (default 30). */
  riderOfferTimeoutSeconds?: number;
  /**
   * Finance switch (`gridgo-api/docs/SHOP_RECEIPT_SCAN_API.md`): while on, a
   * shop cannot mark a job ready for rider pickup until its receipt scan is
   * attached. Every reader sees it; only Super Admin writes it, with a reason.
   * Absent on an older API; read through `src/lib/receipt-scan.ts`.
   */
  shopReceiptScanRequired?: boolean;
  /**
   * Super Admin: checkout refuses a hardbound line without its cover and
   * spine while on. Off by default; absent on an older API.
   */
  coverSpineRequired?: boolean;
  /**
   * Founding User cutoff: only client accounts created strictly before this
   * UTC instant can earn the label. Null means every client account can.
   * Super Admin writes it; absent on an API from before the missions.
   */
  foundingTesterLaunchAt?: string | null;
  /**
   * Founding User vouchers a Manila month may issue, in whole centavos;
   * null is no limit, 0 pauses every new reward. Absent on an older API.
   */
  testerMonthlyBudgetMinor?: number | null;
  /** The tester sign-up form, with `{code}` where the invite code goes; null is unset. */
  testerSignupFormUrlTemplate?: string | null;
  /**
   * Shop app early access (`gridgo-api/docs/EARLY_ACCESS_API.md`): while false
   * the API refuses shop sign-ups and grants and the website shop form reads
   * "opens soon". Off by default; absent on an older API.
   */
  shopEarlyAccessEnabled?: boolean;
  /**
   * The hub's pick-up hours and flat fee. Every role reads it; only Super
   * Admin writes it. Absent on an API that predates hub pick-up.
   */
  hubPickup?: HubPickup;
  /** Manual QR checkout. `imageUrl` is the replaceable plate. */
  paymentQr?: PaymentQr;
  /** Super Admin pricing dashboard. Monthly fixed costs in centavos. */
  pricingFixedCostsMinor?: number | null;
  /** Super Admin pricing dashboard. Payment-fee rate in basis points. */
  pricingPaymentFeeBps?: number | null;
  /**
   * GRIDGO's operating week, review time and the stored Priority dispatch
   * cutoff. Every role reads it; only Super Admin writes it, always whole.
   * Absent on an API that predates operating hours.
   */
  operatingHours?: OperatingHours;
  /**
   * Read with the settings, beside them in the response: is GRIDGO open now,
   * and when a file arriving now would be reviewed.
   */
  operatingStatus?: OperatingTiming;
  /**
   * Recommended resolution and colour per product type. Every role reads it;
   * only Super Admin writes it, always the whole value. Absent on an API that
   * predates artwork guidance.
   */
  artworkGuidance?: ArtworkGuidanceSettings;
  /**
   * What counts as strong colour on a printed page, and the A3 monochrome
   * limit. Every role reads it; only Super Admin writes it, always the whole
   * object. Absent on an API that predates colour pricing.
   */
  colourDetection?: ColourThresholds;
  /**
   * Accept-first Express fee and QR confirmation (EXPRESS_API.md). Super Admin
   * writes it. Absent on an API from before those settings.
   */
  expressCheckout?: {
    feeMinimumMinor: number;
    feeRateBps: number;
    paymentConfirmation: "manual" | "gateway";
    manualQrInstantMaxMinor: number;
    manualQrReviewMinutes: number;
    manualQrReviewOpens: string;
    manualQrReviewCloses: string;
    /** Shops offered an order per round before the client is asked (1–20). Absent on an older API. */
    shopsPerRound?: number;
    /** How long Nearby keeps being tried, whole minutes (1–60). Absent on an older API. */
    keepTryingNearbyMinutes?: number;
    /** True rounds a total up to ₱0.50; false up to the centavo. Absent on an older API. */
    roundTotalUpTo50Centavos?: boolean;
  };
  /**
   * Local shop ranking and the monthly Top Shop count (SHOP_LEADERBOARDS_API.md).
   * Super Admin only. Absent for every other role, and on an older API.
   */
  shopLeaderboard?: {
    weights: { stars: number; acceptance: number; onTime: number; answerSpeed: number };
    minimumOrders: number;
    radiusKm: number;
    monthlyTopCount: number;
    /** Reviews a shop needs before its stars show (1–10,000). Absent on an older API. */
    minimumReviewsForStars?: number;
  };
  /** Light colour on an Express page, in basis points. Absent on an older API. */
  expressLightColourMaxBps?: number;
  /** How often a shop's join QR changes, whole seconds. */
  shopTeamJoinQrRefreshSeconds?: number;
  /**
   * Payout cap and verification window for a shop that is not verified yet.
   * Absent on an API from before supplier verification settings.
   */
  supplierVerification?: { payoutCapMinor: number; windowDays: number };
  /** Least an Express delivery's printing may total, minor units. Pickup has none. */
  expressDeliveryMinimumMinor?: number;
  /** The payment gateway's name on the client's QR card ("Powered by …"). */
  paymentGatewayDisplayName?: string;
  /** Hours after pickup that the client–shop order chat stays open (1–168). */
  orderChatCloseAfterPickupHours?: number;
};

export type UpdateSettingsInput = OrderSwitches & {
  supplierOnboarding?: SupplierOnboardingSwitches;
  issueWindowHours?: number;
  serviceFeeRateBps?: number;
  serviceFeeVisibleToClient?: boolean;
  /** Super Admin only. The complete bracket table; the last limit is null. */
  serviceFeeBrackets?: ServiceFeeBracket[];
  /** With `serviceFeeBrackets` only: when it starts (ISO with offset). Omit to start now. */
  serviceFeeEffectiveFrom?: string;
  /** Super Admin only. Off unless sent as `true`. */
  physicalInvoiceRequestsEnabled?: boolean;
  organizationDiscountRateBps?: number;
  riderCommissionBps?: number;
  /** Super Admin only, with a reason. Omitted fields keep their stored value; `launchedAt` is never sent. */
  shopMoney?: Partial<Omit<ShopMoneySettings, "launchedAt">>;
  /** Super Admin only; whole seconds 15–30. */
  riderLocationRefreshIntervalSeconds?: number;
  /** Super Admin only; whole seconds 30–600. */
  riderLocationStaleAfterSeconds?: number;
  downpaymentPercent?: number;
  /** Super Admin only; whole number 0–10,000. */
  shopMoveCoverBps?: number;
  /** Super Admin only; whole days 1–90. */
  quoteValidityDays?: number;
  /** Super Admin only; whole days 1–90. Never moves a hold already running. */
  sampleBatchHoldDays?: number;
  deliveryFeeBands?: DeliveryFeeBand[];
  productionNudge?: ProductionNudge;
  /** Super Admin only, always the complete object (`403` for anyone else). */
  productionPenalty?: ProductionPenaltyPolicy;
  /** Super Admin only; does not affect already placed orders. */
  hubPickupEnabled?: boolean;
  /** Super Admin handover codes gate; issued codes survive disabling it. */
  handoverOtpEnabled?: boolean;
  /** Super Admin only. A partial object keeps the other cash settings. */
  cash?: Partial<CashSettings>;
  /** Whole seconds 10–120. */
  riderOfferTimeoutSeconds?: number;
  /** Super Admin only, with a `reason` (`400 settings_reason_required`). */
  shopReceiptScanRequired?: boolean;
  /**
   * Super Admin: checkout refuses a hardbound line without its cover and
   * spine while on. Off by default; absent on an older API.
   */
  coverSpineRequired?: boolean;
  /**
   * Super Admin: only client accounts created strictly before this UTC
   * instant can earn the Founding User label; null opens it to every client.
   */
  foundingTesterLaunchAt?: string | null;
  /** Super Admin: whole centavos a Manila month for tester vouchers; null is no limit. */
  testerMonthlyBudgetMinor?: number | null;
  /** Super Admin: HTTPS sign-up form URL with one `{code}` in its query, or null. */
  testerSignupFormUrlTemplate?: string | null;
  /** Super Admin only, with a `reason`; a JSON boolean (`400 invalid_shop_early_access_enabled`). */
  shopEarlyAccessEnabled?: boolean;
  /** Super Admin only, always `{schedule, feeMinor}`; the point is read-only. */
  hubPickup?: Pick<HubPickup, "schedule" | "feeMinor">;
  /** Pricing dashboard. Whole centavos of monthly fixed cost. */
  pricingFixedCostsMinor?: number | null;
  /** Pricing dashboard. Payment fee in basis points, 0–10,000. */
  pricingPaymentFeeBps?: number | null;
  /** Super Admin only, always the complete object. */
  operatingHours?: OperatingHours;
  /** Super Admin only, always the complete value (`403` for anyone else). */
  artworkGuidance?: ArtworkGuidanceSettings;
  /** Super Admin only, always the complete object, with a reason. */
  colourDetection?: ColourThresholds;
  /** Super Admin. Partial. New Express orders only; a sent order keeps its fee. */
  expressCheckout?: Partial<NonNullable<PlatformSettings["expressCheckout"]>>;
  /** Super Admin. Partial. A closed month's badges stay as they were. */
  shopLeaderboard?: {
    weights?: Partial<NonNullable<PlatformSettings["shopLeaderboard"]>["weights"]>;
    minimumOrders?: number;
    radiusKm?: number;
    monthlyTopCount?: number;
    minimumReviewsForStars?: number;
  };
  /** Super Admin. Basis points 0–10,000. */
  expressLightColourMaxBps?: number;
  /** Super Admin. Whole seconds 15–300. */
  shopTeamJoinQrRefreshSeconds?: number;
  /** Super Admin. Both fields; the stored object is replaced. */
  supplierVerification?: NonNullable<PlatformSettings["supplierVerification"]>;
  /** Super Admin. Whole minor units, 0 or more. */
  expressDeliveryMinimumMinor?: number;
  /** Super Admin. 1–80 characters, no leading or trailing space. */
  paymentGatewayDisplayName?: string;
  /** Super Admin. Whole hours 1–168. */
  orderChatCloseAfterPickupHours?: number;
  reason?: string;
};

// ---- Late-production penalties ----
// Contract: gridgo-api docs/PRODUCTION_PENALTIES_API.md.

export type ProductionPenaltyTier = "minor" | "moderate" | "severe";

/**
 * Basis points of what GRIDGO still owes the shop on the order (500 = 5%),
 * 0–10,000, never decreasing from minor to severe. `deductionsEnabled` is the
 * real-money gate and ships off.
 */
export type ProductionPenaltyPolicy = {
  deductionsEnabled: boolean;
  minorBps: number;
  moderateBps: number;
  severeBps: number;
};

export type ProductionLapseWarning = {
  tier: ProductionPenaltyTier | string;
  at: string;
  /** The exact text the shop received. */
  message: string;
  /** Moderate and severe warnings go on the shop's record. */
  formal: boolean;
};

/**
 * `warning_only`: the gate was off when the lapse began, so it never deducts.
 * `warned`: the gate was on; one deduction is assessed once the job finishes
 * or turns severe. `applied`: deducted. `closed`: a refund or cancellation
 * ended it without a deduction.
 */
export type ProductionLapseStatus = "warning_only" | "warned" | "applied" | "closed";

/** One order a shop finished (or is still finishing) after its ready-by time. */
export type ProductionLapse = {
  id: string;
  orderId: string;
  supplierId: string;
  /** The ready-by deadline it missed. */
  deadlineAt: string;
  detectedAt: string;
  /** The furthest tier reached. */
  tier: ProductionPenaltyTier | string;
  rateBps: number;
  settingsVersion: number;
  /** The policy in force when the first warning went out. */
  policy: ProductionPenaltyPolicy;
  warnings: ProductionLapseWarning[];
  /** The unpaid balance the deduction was taken from. 0 until assessed — not a quote. */
  remainingBalanceMinor: number;
  /** 0 until assessed. */
  deductionMinor: number;
  appliedAt: string | null;
  closedAt: string | null;
  /** Severe: Operations may review handing the order to another shop. */
  reassignmentEligible: boolean;
  status: ProductionLapseStatus | string;
};

export type SupplierProductionLapses = {
  supplierId: string;
  /** Newest first. */
  lapses: ProductionLapse[];
};

// ---- Escalations (v2) ----

export type EscalationStatus = "open" | "resolved" | string;

export type Escalation = {
  id: string;
  type: string;
  status: EscalationStatus;
  orderId: string;
  riderId: string | null;
  supplierId: string | null;
  /** Which of the six pickup checks the rider failed. */
  failedCheckCodes: string[];
  /** The whole attempt that failed, kept after a later recheck passes. */
  checks?: PickupCheck[];
  counts?: PickupCount[];
  evidenceFileIds: string[];
  failureNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolution: string | null;
};

// ---- Files ----

export type FileReference = {
  type: string;
  id: string;
  field: string;
  milestoneCode?: string;
};

/* ---------------------------------------------------------------------------
   Where a shop gets paid
   Contract: "Supplier payout account" in gridgo-api docs/OPERATIONAL_MODEL_V2_API.md.
   --------------------------------------------------------------------------- */

export type PayoutProvider = "gcash" | "maya" | "bank" | "other";

export type SupplierPayoutAccount = {
  supplierId: string;
  provider: PayoutProvider | string;
  /** The name the wallet or bank shows back after a scan. */
  accountName: string;
  /** Canonical `+639XXXXXXXXX` for a wallet; free text for a bank. */
  accountNumber: string | null;
  /** The bank or wallet when `provider` is `bank` or `other`. */
  institution: string | null;
  /** The bound plate. Bytes come from `getFileDownloadUrl(qr.fileId)`. */
  qr: {
    fileId: string;
    originalFilename: string | null;
    detectedContentType: string | null;
    size: number | null;
    readyAt: string | null;
  } | null;
  version: number;
  updatedAt: string;
  /** Present on the Operations projection only. */
  shopName?: string | null;
  /**
   * Whose QR it is (guided sign-up; gridgo-api docs/SUPPLIER_SIGNUP_API.md).
   * Present for guided shops and shops that opted into consent; absent on an
   * older API, and then the screen keeps its older shape.
   */
  holder?: PayoutHolder | null;
  /** The payout consent GRIDGO stored, in its exact wording. */
  consent?: { accepted: boolean; wording: string; at?: string | null } | null;
  /** The destination-change hold: payouts pause for 24 hours after a change. */
  payoutStatus?: {
    held?: boolean;
    reason?: string | null;
    ownerClaimRequired?: boolean;
    pausedUntil?: string | null;
  } | null;
};

export type PayoutHolder = "mine" | "family" | "friend" | "staff";

/** `qrFileId` binds a stored `supplier_payout_qr` upload; `null` removes the picture. */
export type SupplierPayoutAccountPatch = {
  provider?: PayoutProvider;
  accountName?: string;
  accountNumber?: string;
  institution?: string;
  qrFileId?: string | null;
  holder?: PayoutHolder;
  /** GRIDGO's payout consent, sent back word for word. */
  consent?: { accepted: true; wording: string };
};

/**
 * What the file said about itself, read by GRIDGO when it was uploaded.
 *
 * Every field is advisory. A scan at 96 DPI and the same scan at 300 DPI are
 * the same pixels and different pieces of paper. Absent entirely when the file
 * said nothing readable — a PNG with no declared density has a pixel size and
 * no physical one.
 */
export type DetectedArtwork = {
  kind: "pdf" | "raster";
  /** Pages in a PDF; 1 for an image; null when the file would not say. */
  pageCount: number | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  dpi: number | null;
  /** Always "mm" when a physical size was read at all. */
  measureUnit: "mm" | null;
  /** Thousandths of a millimetre, so no float carries a measurement. */
  widthMilli: number | null;
  heightMilli: number | null;
  /** "A4", "Letter" — null when the size matches no name GRIDGO knows. */
  pageSize: string | null;
  orientation: "portrait" | "landscape" | "square" | null;
  /**
   * Read at upload when the bytes said so. Absent or null means the file
   * did not say — the desk does not invent a colour mode, a font list or bleed.
   */
  colorMode?: "cmyk" | "rgb" | "gray" | "mixed" | "indexed" | "icc" | "spot" | null;
  fonts?: { name: string; embedded: boolean }[] | null;
  /** Smallest bleed margin, in thousandths of a millimetre. */
  bleedMilli?: number | null;
  hasAlpha?: boolean | null;
  /** The warning a client accepted while uploading, when that record was stored. */
  acceptedWarning?: { at: string; message?: string | null } | null;
  /** The colours the file uses, read once at upload; absent on older files. */
  colors?: ArtworkColorsRead | null;
};

/**
 * One progress photo, as `productionProgress.photos` carries it. It names no
 * uploader, filename, payout stage or proof code. `downloadUrl` is missing when
 * signing failed; `GET /files/:fileId/download-url` retries it.
 */
/** One thing the API still needs before a step, in its own sentence. */
export type TransitionRequirement = { code: string; message: string };

/** `rider_packs`: the shop sends unpacked photos, GRIDGO reviews, the rider packs. */
export type HandoverFlow = "rider_packs" | "legacy";

/** The shop's finished, unpacked product photos, as one immutable submission. */
export type FinishedSubmission = {
  at: string;
  by: string;
  supplierId: string;
  photoFileIds: string[];
};

/** GRIDGO's answer to one submission. `note` is what the shop reads when sent back. */
export type FinishedReview = {
  at: string;
  by: string;
  decision: "approved" | "rejected" | (string & {});
  note: string;
};

/** One reviewed submission, kept for good. */
export type FinishedAttempt = { finished: FinishedSubmission; review: FinishedReview };

/** A rider found the job already packed and recorded it before inspecting. */
export type ArrivedPackedEvent = {
  at: string;
  riderId: string;
  supplierId: string;
  assignedAt: string | null;
};

/** A passing check of the unpacked products at the counter. */
export type HandoverInspection = {
  status: string;
  inspectionId: string;
  checks: PickupCheck[];
  counts?: PickupCount[];
  completedAt: string;
  completedBy: string;
};

/** A packing photo the rider took after an inspection. */
export type RiderPackingPhoto = {
  at: string;
  by: string;
  fileId: string;
  inspectionId: string;
};

export type ShopHandover = {
  finished?: FinishedSubmission | null;
  review?: FinishedReview | null;
  attempts?: FinishedAttempt[];
  arrivedPacked?: ArrivedPackedEvent[];
  inspections?: HandoverInspection[];
  packingPhotos?: RiderPackingPhoto[];
};

/** A production step GRIDGO staff forced, and the checks it went past. */
export type ForcedStep = {
  at: string;
  by: string;
  role: string;
  from: string;
  to: string;
  reasonCode: string;
  note: string;
  skippedChecks: string[];
};

/** The assigned shop's attached receipt scans on one order, as staff read them. */
export type OrderReceiptScan = {
  attached: boolean;
  /** Oldest first. Each opens with the signed read `GET /files/:fileId`. */
  fileIds: string[];
  latestFileId: string | null;
  latestUploadedAt: string | null;
};

export type TransitionReadiness = {
  allowed: boolean;
  missing: TransitionRequirement[];
  /**
   * The shop's receipt scan. `required` follows the Finance switch for
   * `ready_for_dispatch` (always false for `supplier_self_qc`); while it is
   * true and nothing is attached, `missing` names `receipt_scan_required`.
   */
  receiptScan?: { required: boolean; attached: boolean } | null;
};

export type JobDetails = {
  material: string;
  zone: string;
  /** Legacy name: the shop's internal ready-by, not the client promise. */
  promisedDate: string;
  missing: Array<"material" | "zone" | "promisedDate" | (string & {})>;
};

export type ProductionPhoto = {
  fileId: string;
  contentType: string;
  at: string;
  downloadUrl?: string | null;
  downloadUrlExpiresAt?: string | null;
};

/**
 * Contract "Production progress photos" in the API doc. One ready, attached
 * shop image is enough to pack a job; the start-of-production image counts.
 */
export type ProductionProgress = {
  status: "waiting_for_photo" | "photos_available";
  photos: ProductionPhoto[];
};

export type StoredFile = {
  fileId: string;
  purpose: string;
  originalFilename: string;
  declaredContentType: string;
  detectedContentType: string | null;
  size: number;
  ownerId: string;
  state: string;
  createdAt: string;
  readyAt: string | null;
  deleteRequestedAt: string | null;
  deletedAt: string | null;
  references: FileReference[];
  /** Present only when the bytes carried something worth reading. */
  detected?: DetectedArtwork;
};

/**
 * `GET /admin/files/retention` (Super Admin). Always a dry run: what the next
 * scheduled pass would delete, by file purpose. `deletionEnabled` is the API's
 * `GRIDGO_FILE_RETENTION_DELETE_ENABLED` flag, off unless configured.
 */
export type FileRetentionReport = {
  at: string;
  dryRun: boolean;
  deletionEnabled: boolean;
  total: number;
  byPurpose: Record<string, number>;
  deleted: number;
  failed: number;
};

export type CreditLedgerEntry = {
  id: string;
  type: string;
  amountMinor: number;
  balanceAfterMinor: number;
  reason: string;
  at: string;
  actorId: string;
  orderId?: string | null;
};

export type CreditBalance = {
  clientId: string;
  balanceMinor: number;
  ledger: CreditLedgerEntry[];
};

export type CreditGrantResult = {
  clientId: string;
  balanceMinor: number;
  entry: CreditLedgerEntry;
  ledger: CreditLedgerEntry[];
};

export type CatalogItem = {
  id: string;
  name: string;
  family: string;
  basePriceMinor: number;
  unit: string;
};

// ---- Taxonomy (platform-governed) ----

export type TaxonomyCategory = {
  id: string;
  code: string;
  name: string;
  /** Audience line from the chart, without a "Best for:" prefix. */
  bestFor?: string;
  sortOrder?: number;
  productFamilyIds: string[];
  active: boolean;
};

export type TaxonomyMaterial = {
  id: string;
  code: string;
  name: string;
  categoryCodes: string[];
  active: boolean;
};

export type TaxonomyFinish = {
  id: string;
  code: string;
  name: string;
  categoryCodes: string[];
  active: boolean;
};

export type TaxonomySubcategory = {
  id: string;
  code: string;
  categoryCode: string;
  name: string;
  /** Chart examples for this print job, as chips. */
  examples?: string[];
  active: boolean;
  sortOrder?: number;
};

/**
 * Who stands on a category or print job, from a `409 catalog_entry_in_use`
 * (DELETE /taxonomy/categories/:code, DELETE /taxonomy/subcategories/:code).
 * Category figures add the print jobs, accreditations and legacy codes under it.
 */
export type CatalogEntryUsage = {
  listings: number;
  shops: { supplierId: string; shopName: string }[];
  orders: number;
  starters: number;
  printJobs?: number;
  services?: number;
  aliases?: number;
};

export type TaxonomyDeleteResult = {
  ok: true;
  deleted: { kind: "category" | "subcategory"; id: string; code: string; name: string };
};

/** Retired pre-chart category code still accepted on input. */
export type TaxonomyCategoryAlias = {
  code: string;
  name: string;
  categoryCode: string;
  ambiguous?: boolean;
  note?: string;
  active?: boolean;
};

export type Taxonomy = {
  categories: TaxonomyCategory[];
  /** Flat chart of what each category covers. Present on the live taxonomy. */
  subcategories?: TaxonomySubcategory[];
  materials: TaxonomyMaterial[];
  finishes: TaxonomyFinish[];
  categoryAliases?: TaxonomyCategoryAlias[];
};

/** Public marketplace shop card from GET /catalog/shops. */
export type PublicCatalogShopSummary = {
  supplierId: string;
  shopName: string;
  categories?: string[];
  itemCount?: number;
};

export type PublicCatalogListing = {
  id: string;
  supplierId?: string;
  subcategoryCode?: string;
  name: string;
  fromPriceMinor?: number;
  basePriceMinor?: number;
  /** Printing-machine cap in whole feet. Present on tarpaulin listings. */
  printerMaxWidthFeet?: number | null;
  turnaroundHours?: number | null;
  photos?: Array<{
    fileId: string;
    sortOrder?: number;
    altText?: string | null;
    downloadUrl?: string | null;
    url?: string;
  }>;
};

export type PublicCatalogShop = {
  supplierId: string;
  shopName: string;
  categories?: string[];
  services?: Array<{
    id: string;
    categoryCode: string;
    items?: PublicCatalogListing[];
  }>;
};

// ---- Supplier services ----

export type SupplierServiceState =
  "draft" | "pending_verification" | "live" | "suspended" | "withdrawn";

export type SupplierService = {
  id: string;
  supplierId: string;
  categoryCode: string;
  /**
   * Absent on a line the shop created in the supplier app
   * (`POST /me/supplier-services` stores none of these). Read with `?? []`.
   */
  materialCodes?: string[];
  finishCodes?: string[];
  productFamilyIds?: string[];
  sizeMin: string | null;
  sizeMax: string | null;
  qtyMin: number | null;
  qtyMax: number | null;
  pricingBasis: string;
  referenceRateMinor: number;
  /**
   * The line's usual production time. Read it through `readServiceLineTime`
   * (`src/lib/production-time.ts`): days for day-based work, exact minutes
   * for everything, hours kept for older apps.
   */
  turnaroundDays?: number | null;
  turnaroundMinutes?: number | null;
  turnaroundHours: number;
  /** The shop's working day in minutes; a same-day time stays under it. */
  productionDayMinutes?: number | null;
  capacityDaily: number | null;
  capacityWeekly: number | null;
  zones?: string[];
  equipmentNotes: string;
  state: SupplierServiceState;
  verifiedAt: string | null;
  suspendedAt: string | null;
  suspendReason: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateSupplierServiceInput = {
  categoryCode: string;
  materialCodes?: string[];
  finishCodes?: string[];
  productFamilyIds?: string[];
  sizeMin?: string | null;
  sizeMax?: string | null;
  qtyMin?: number | null;
  qtyMax?: number | null;
  pricingBasis?: string;
  referenceRateMinor?: number;
  /** Send one: whole working days, or same-day minutes under one working day. */
  turnaroundDays?: number | null;
  turnaroundMinutes?: number | null;
  capacityDaily?: number | null;
  capacityWeekly?: number | null;
  zones?: string[];
  equipmentNotes?: string;
};

export type UpdateSupplierServiceInput = Partial<CreateSupplierServiceInput>;

// ---- Matching ----

export type MatchingRankingInputs = {
  liveServiceCount: number;
  matchingServiceCount: number;
  minTurnaroundHours: number;
  totalCapacityDaily: number;
  verificationStatus: VerificationStatus | string;
};

export type EligibleSupplierCandidate = {
  supplier: User;
  eligible: boolean;
  reasons: string[];
  matchingServiceIds: string[];
  services: SupplierService[];
  rankingInputs?: MatchingRankingInputs;
};

export type EligibleSuppliersResult = {
  orderId: string;
  orderState: string;
  productId: string;
  productFamily: string | null;
  zone: string;
  material: string;
  quantity: number;
  candidates: EligibleSupplierCandidate[];
};

// ---- Zones ----

/**
 * Address zones. These name a delivery area only — the per-zone flat fee was
 * removed in v2; `PlatformSettings.deliveryFeeBands` is the sole fee authority.
 */
export type Zone = {
  id: string;
  code: string;
  name: string;
  active: boolean;
};

export type CreateZoneInput = {
  code: string;
  name: string;
  active?: boolean;
};

export type UpdateZoneInput = {
  code?: string;
  name?: string;
  active?: boolean;
};

// ---- Claims & payout holds ----

export type ClaimStatus = "open" | "payout_held" | "released" | string;

export type ClaimTimelineEntry = {
  at: string;
  action: string;
  by: string;
  note: string;
};

export type Claim = {
  id: string;
  orderId: string;
  raisedBy: string;
  reason: string;
  status: ClaimStatus;
  holdReason: string | null;
  releaseReason: string | null;
  heldAt: string | null;
  heldBy: string | null;
  releasedAt: string | null;
  releasedBy: string | null;
  createdAt: string;
  updatedAt: string;
  issueId: string | null;
  timeline: ClaimTimelineEntry[];
};

// ---- Issues ----

export type IssueStatus = "open" | "resolved" | "dismissed" | string;

export type Issue = {
  id: string;
  orderId: string;
  clientId: string;
  description: string;
  /** The client's problem type: `material_quality | damage | wrong_item | delivery | other`. */
  kind: string;
  status: IssueStatus;
  consequence: string;
  claimId: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolution: string | null;
  /**
   * Concurrency version (gridgo-api docs/REFUNDS_AND_FAULT_API.md). Decisions,
   * approval and resolving a decided case send it back as `expectedVersion`.
   * Absent on issues an older API wrote; the API reads that as 1.
   */
  version?: number;
  /** The client's problem photos. Staff and the client only. */
  photoFileIds?: string[];
  /** Staff only: what the API gathered when the problem was reported. */
  evidenceSnapshot?: IssueEvidenceSnapshot | null;
  faultDecision?: FaultDecision | null;
  /** Staff only: every decision snapshot, in write order. */
  faultDecisionHistory?: FaultDecision[];
};

/** The fixed evidence groups; each id is also a valid decision citation. */
export type IssueEvidenceGroupId =
  | "specification"
  | "approvals"
  | "file_check"
  | "shop_qa"
  | "rider_check"
  | "delivery"
  | "client_photos";

export type IssueEvidenceGroup = {
  id: IssueEvidenceGroupId | (string & {});
  kind: string;
  /** The captured facts. Empty, null or missing means not recorded. */
  data: unknown;
};

/** The server's automatic structural check of an uploaded artwork file. */
export type ArtworkUploadCheck = {
  status: "passed" | "failed" | (string & {});
  checkedAt: string;
  reason: string | null;
  message: string;
};

export type IssueEvidenceFile = {
  fileId: string;
  purpose?: string;
  originalFilename?: string;
  detectedContentType?: string | null;
  size?: number;
  contentSha256?: string;
  state?: string;
  createdAt?: string;
  readyAt?: string | null;
  artworkCheck?: ArtworkUploadCheck | null;
  detected?: DetectedArtwork;
  /** Not recorded, deleted, or not an evidence file: never proof of anything. */
  unavailable: boolean;
};

export type IssueEvidenceSnapshot = {
  version: number;
  capturedAt: string;
  groups: IssueEvidenceGroup[];
  files: IssueEvidenceFile[];
};

export type FaultParty = "shop" | "rider" | "gridgo" | "client";
export type FaultRemedy =
  | "reprint"
  | "replacement"
  | "partial_refund"
  | "full_refund"
  | "none";

/**
 * Operations' recorded finding on a problem report. A human record: it moves
 * no money and changes no claim. Funding and staff identity are staff only.
 */
export type FaultDecision = {
  id: string;
  fault: FaultParty | (string & {});
  remedy: FaultRemedy | (string & {});
  reason: string;
  evidenceIds?: string[];
  alternativesReason?: string | null;
  costMinor?: number;
  gridgoCostMinor?: number;
  recordedBy?: string;
  recordedAt: string;
  status: "approved" | "awaiting_approval" | (string & {});
  approvedBy?: string;
  approvedAt?: string;
  approvalReason?: string;
};

// ---- Shop performance (gridgo-api docs/SUPPLIER_PERFORMANCE_API.md) ----

export type PerformanceEventKind =
  | "late_finish"
  | "on_time_finish"
  | "declined"
  | "timed_out"
  | "cancelled"
  | "arrived_packed"
  | "no_fault";

export type PerformanceTier = "minor" | "moderate" | "severe";

export type PerformanceEvent = {
  id: string;
  orderId: string;
  kind: PerformanceEventKind | (string & {});
  /** When it happened. */
  at: string;
  /** When the API wrote it down. */
  recordedAt: string;
  reason: string | null;
  reasonCode: string | null;
  /** The written notice; null for outcomes that sent none. */
  message: string | null;
  tier: PerformanceTier | (string & {}) | null;
  deadlineAt: string | null;
  hoursLate: number | null;
  workingLateMs: number | null;
  graceMinutes: number | null;
  exempt: boolean;
  exemptionReason: string | null;
  warningCodes: string[];
  active: boolean;
};

export type SupplierPerformance = {
  supplierId: string;
  asOf: string;
  policy: "warnings_only" | (string & {});
  windowDays: number;
  graceMinutes: number;
  counts: {
    declines: number;
    timeouts: number;
    lateFinishes: number;
    cancellations: number;
    arrivedPacked: number;
  };
  rosterReview: boolean;
  topPick: { hidden: boolean; hiddenUntil: string | null; allHiddenFallback: boolean };
  onTime: { completed: number; onTime: number; late: number; rate: number | null };
  /** Warnings recorded in the last `windowDays`, newest first. */
  warnings: PerformanceEvent[];
  /** Every written late-finish notice, newest first. */
  notices: PerformanceEvent[];
  /** Every recorded outcome, incident and no-fault declaration, newest first. */
  events: PerformanceEvent[];
};

/**
 * Operations review metadata on an Express initial-payment receipt
 * (`gridgo-api/docs/EXPRESS_API.md`, `expressOrder.payment.review`).
 */
export type ExpressPaymentReview = {
  requestedAt?: string | null;
  dueAt?: string | null;
  overdueAt?: string | null;
  confirmedAt?: string | null;
  /** Known server reasons: `lowered_price_unconfirmed`, `amount_mismatch`. */
  reason?: string | null;
  /** Amount the client's app reported showing/paying, in minor units; null when not sent. */
  expectedAmountMinor?: number | null;
  /** Order's current payable total when the receipt entered review, in minor units. */
  payableAmountMinor?: number | null;
};

/**
 * The few `expressOrder` facts the dashboard branches on; every other field is
 * read defensively through `src/lib/express-shop.ts`. Payment facts are sent to
 * the client, Operations and Super Admin (gridgo-api `publicExpress`).
 */
export type ExpressOrderFacts = {
  fromKnock?: boolean;
  /** `checkout` (paid before a shop is asked) or `after_acceptance` (paid once a shop accepts). */
  paymentTiming?: string | null;
  /** `2` on an accept-first order. */
  acceptFlow?: number | null;
  /** When the client's pay window closes, if one is open. */
  payBy?: string | null;
  payment?: {
    /** Set once a receipt let the shop start printing before Operations checked it. */
    release?: Record<string, unknown> | null;
    /** Set while (or after) Operations checks an Express initial-payment receipt by hand. */
    review?: ExpressPaymentReview | null;
  } | null;
  /**
   * Cash the shop collects at the counter on a pickup order, set once the
   * client is on the way and until hand-over (gridgo-api `pickup-pin.js`).
   * GRIDGO's figure (price plus fee); the web never computes it. Absent on an
   * older API or a paid-in-app order.
   * Read it through `counterCashMinor` (`src/lib/express-shop.ts`).
   */
  counterCollection?: { amountMinor: number } | null;
  [field: string]: unknown;
};

// ---- Audit ----

/**
 * One permanent audit entry (`gridgo-api/docs/AUDIT_API.md`). The name, role,
 * app and device are snapshots taken when the action happened; old rows and
 * an older API leave them null or absent, and the portal never fills them in.
 */
export type AuditEntry = {
  id: string;
  at: string;
  actorId: string | null;
  /** Snapshot of the person's name; "System" for automatic work. */
  actorName?: string | null;
  actorRole: string | null;
  /** `X-GRIDGO-App`, else the request origin, else `api`; `system` off-request. */
  app?: string | null;
  /** Bounded User-Agent. Describes the request; not a verified device. */
  device?: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  orderId: string | null;
  /** Every order a shared basket payment or file record belongs to. */
  orderIds?: string[] | null;
  /** The item before the action; null on creation. */
  before?: unknown;
  /** The item after the action; null on removal. */
  after?: unknown;
  detail: Record<string, unknown> | null;
  reason: string | null;
};

/** One page of `GET /audit` or `GET /orders/:id/audit`, newest first. */
export type AuditPage = {
  audit: AuditEntry[];
  limit: number;
  offset: number;
  /** Offset of the next page; null on the last one. */
  nextOffset: number | null;
  /**
   * True when the API answered without paging, as the API before the
   * permanent log did: search, person and dates were not applied.
   */
  legacy: boolean;
};

// ---- Dispatch ----

export type LocationPing = {
  id: string;
  orderId: string;
  riderId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  at: string;
};

/**
 * Latest shared GPS fix for a rider on an active trip (`rider_assigned`,
 * `picked_up`, `out_for_delivery`), with what the map needs to draw them
 * honestly: the vehicle they drive and the trip's two ends. `dropoff` is
 * already the GRIDGO Office for a collected order.
 *
 * Since gridgo-api#229 a rider who has never sent a fix is still a row, with
 * null position and times, so Operations can call them. The freshness fields
 * are absent on an older API.
 */
export type RiderLocation = {
  riderId: string;
  name: string;
  vehicleType: VehicleType | string | null;
  plateNumber: string | null;
  orderId: string;
  orderTitle: string | null;
  state: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  /** Source GPS time of the latest fix; null when none was ever sent. */
  at: string | null;
  /** When the server received that fix. */
  receivedAt?: string | null;
  lastUpdatedAt?: string | null;
  /** Server-counted age of the fix at read time. */
  ageSeconds?: number | null;
  /** Past `riderLocationStaleAfterSeconds`, including a rider with no fix past the grace period. */
  stale?: boolean;
  pickup: MapPoint | null;
  dropoff: MapPoint | null;
};

/** One accepted fix in the ping-gap diagnostics. No coordinates. */
export type LocationDiagnosticsSample = {
  at: string;
  receivedAt: string;
  processedAt: string | null;
  /** Seconds since the previous received fix; null for the first. */
  receiveGapSeconds: number | null;
  /** Seconds from the GPS fix to server receipt. */
  sourceDelaySeconds: number;
};

/** `GET /ops/orders/:id/location-diagnostics`, Operations and Super Admin only. */
export type LocationDiagnostics = {
  orderId: string;
  riderId: string | null;
  lastUpdatedAt: string | null;
  ageSeconds: number | null;
  stale: boolean;
  sampleLimit: number;
  sampleCount: number;
  maxReceiveGapSeconds: number | null;
  secondsSinceLastReceived: number | null;
  samples: LocationDiagnosticsSample[];
};

// ---- Platform announcements ----
//
// Super Admin only in this portal (the API also authorises ops_admin; do not
// open the megaphone to Operations here). One POST, no list, no pre-send
// count, no destination URL. Unclaimed push data is {type:"announcement"}
// and a tap opens the app — a download link cannot ride the lock screen.
//
// Contract: gridgo-api docs/OPERATIONAL_MODEL_V2_API.md → Platform announcements.

/** Who an announcement interrupts. `everyone` also reaches unclaimed phones. */
export type AnnouncementAudience =
  "everyone" | "clients" | "suppliers" | "riders" | "ops";

export type Announcement = {
  id: string;
  audience: AnnouncementAudience;
  title: string;
  body: string;
  /** Present when the send included a picture. */
  imageUrl?: string | null;
  at: string;
  /** Signed-in accounts that received a notification record. */
  notifiedUsers: number;
  /**
   * Unclaimed (never-signed-in or signed-out) phones that were also pushed.
   * Non-zero only for `everyone`; role audiences cannot reach them.
   */
  unclaimedDevices: number;
};

// ---------------------------------------------------------------------------
// Season windows — Super Admin writes them; clients see them on the deadline
// calendar, a home banner six to four weeks ahead, and (only once the push
// switch is on) one pre-season notice. Awareness only: no date is ever blocked.
//
// Contract: gridgo-api docs/SEASON_WINDOWS_API.md.

export type SeasonDemandLevel = "Normal" | "Busy" | "Peak";

export type SeasonWindowStatus = "upcoming" | "current" | "past";

/** Inclusive `YYYY-MM-DD` dates in Asia/Manila, computed by the server. */
export type SeasonBannerInterval = {
  startDate: string;
  endDate: string;
  active: boolean;
};

export type SeasonWindow = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  demandLevel: SeasonDemandLevel;
  message: string;
  status: SeasonWindowStatus;
  banner: SeasonBannerInterval;
  version: number;
  /** When the pre-season notice was queued. Once set, never cleared. */
  noticeQueuedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SeasonWindowsEnvelope = {
  timeZone: string;
  /** Manila calendar day on the server clock. */
  today: string;
  awarenessOnly: true;
  windows: SeasonWindow[];
  banners: SeasonWindow[];
};

export type SeasonWindowInput = {
  name: string;
  startDate: string;
  endDate: string;
  demandLevel: SeasonDemandLevel;
  message: string;
};

export type SeasonPushSettings = {
  enabled: boolean;
  version: number;
};

export type SeasonPushDryRunWindow = {
  id: string;
  name: string;
  banner: SeasonBannerInterval;
  noticeQueuedAt: string | null;
  /** Inside the banner interval and never queued. */
  due: boolean;
  wouldNotifyClients: number;
  wouldNotifyDevices: number;
};

/** Prospective counts, reported even while the switch is off. Mutates nothing. */
export type SeasonPushDryRun = {
  enabled: boolean;
  version: number;
  timeZone: string;
  today: string;
  eligibleClients: number;
  eligibleDevices: number;
  windows: SeasonPushDryRunWindow[];
};

/** A browser push subscription as `PushSubscription.toJSON()` gives it. */
export type WebPushSubscriptionInput = {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
};

export type PostAnnouncementInput = {
  audience: AnnouncementAudience;
  title: string;
  body: string;
  imageUrl?: string;
};

// ---- Super Admin Tracker ----
// Contract: gridgo-api docs/TRACKER_API.md. GitHub issues labelled `tracker`
// are the source of truth; the API reads them with a server-side token.

/** The report's six statuses, exact wire values. */
export type TrackerStatus =
  "open" | "in-review" | "merged-dev" | "live" | "needs-decision" | "blocked";

export type TrackerAttachment = {
  id: string;
  name: string;
  contentType: string;
  size: number;
};

export type TrackerDecision = {
  id: string;
  text: string;
  attachments: TrackerAttachment[];
  decidedBy: { id: string; name: string };
  decidedAt: string;
};

/** One sheet row, read from one GitHub issue. Only `status` is editable. */
export type TrackerItem = {
  /** `<repo>#<number>`, e.g. `gridgo-web#50`. */
  key: string;
  repo: string;
  number: number;
  url: string;
  /** Sheet metadata can be absent on issues labelled tracker without a tracker block. */
  section?: string | null;
  order: number;
  /** The sheet's ID column, e.g. `1.0`. */
  ref?: string | null;
  /** Sheet "Module / Step". */
  module?: string | null;
  developer?: string | null;
  /** Sheet "Requirement / Issue Description". */
  requirement?: string | null;
  category?: string | null;
  status: TrackerStatus;
  /** Shared GitHub priority label; independent of status. */
  priority?: boolean;
  /** `explicit` when a Super Admin set it; `derived` from the issue's state. */
  statusSource: "explicit" | "derived";
  decisions: TrackerDecision[];
  /**
   * The issue's "Waiting on a decision" questions, parsed by the API. Empty
   * when the section is missing or not in question form; absent from an
   * older API.
   */
  decisionQuestions?: TrackerDecisionQuestion[];
  /** The raw "Waiting on a decision" markdown, the fallback when it did not parse. */
  decisionMarkdown?: string | null;
};

export type TrackerDecisionOption = {
  /** The option's letter, e.g. `A`. */
  key: string;
  label: string;
  detail?: string | null;
};

export type TrackerDecisionQuestion = {
  number: number;
  question: string;
  context?: string | null;
  options: TrackerDecisionOption[];
  /** Whether the issue offers "Something else" as an answer. */
  allowOther: boolean;
  recommended: { key: string; reason?: string | null } | null;
};

export type TrackerBoard = {
  fetchedAt: string;
  items: TrackerItem[];
};

export type RecordTrackerDecisionInput = {
  text: string;
  attachmentIds?: string[];
  /** Where the item goes after the decision; the API defaults to `open`. */
  status?: TrackerStatus;
};

// ---- Auth / health ----

export type HealthResult = {
  ok: boolean;
  service?: string;
  version?: number;
  at?: string;
};

/** Structured error body returned by the GRIDGO API. */
export type ApiErrorBody = {
  error: string;
  [key: string]: unknown;
};

export type SupportChatPartyRole = "client" | "supplier" | "rider";
export type SupportChatSenderRole = SupportChatPartyRole | "ops_admin" | "super_admin";
export type SupportChatThreadRole = SupportChatSenderRole;

export type SupportChatPerson = {
  userId: string;
  name: string;
  email?: string | null;
  role: SupportChatThreadRole;
  imageUrl?: string | null;
};

export type SupportChatThread = {
  id: string;
  partyUserId: string;
  partyRole: SupportChatThreadRole;
  partyName?: string | null;
  partyEmail?: string | null;
  partyImageUrl?: string | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessageSenderRole?: SupportChatSenderRole | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
  viewerUserId?: string | null;
  staffPeerUserId?: string | null;
  staffPeerName?: string | null;
  staffPeerEmail?: string | null;
  staffPeerRole?: SupportChatThreadRole | null;
  staffPeerImageUrl?: string | null;
};

export type SupportChatAttachment = {
  fileId: string;
  contentType?: string | null;
  originalFilename?: string | null;
};

export type SupportChatMessage = {
  id: string;
  threadId: string;
  senderUserId: string;
  senderRole: SupportChatSenderRole;
  senderName?: string | null;
  senderImageUrl?: string | null;
  body: string;
  attachments?: SupportChatAttachment[];
  createdAt: string;
  mine: boolean;
};

export type SupportChatEvent = {
  type: "message";
  thread: SupportChatThread;
  message: SupportChatMessage;
};

/* --------------------------------------------------------------------------
 * Shop rankings: what clients said about each shop, read back for Operations.
 * ------------------------------------------------------------------------ */

export type ShopRankingRow = {
  supplierId: string;
  shopName: string;
  /** Rank by `overall`, ties broken by review count. Null when never reviewed in scope. */
  position: number | null;
  count: number;
  quality: number | null;
  speed: number | null;
  value: number | null;
  /** The plain mean of the three star averages. */
  overall: number | null;
  /** Whether the shop hit its own ready-by date, across finished jobs. */
  onTime: { count: number; rate: number } | null;
  /** The shop's cheapest listing in the chosen category; null without a category. */
  fromPriceMinor: number | null;
};

export type ShopRankings = {
  categories: Array<{ code: string; name: string }>;
  categoryCode: string | null;
  rankedCount: number;
  rows: ShopRankingRow[];
};

// ---------------------------------------------------------------------------
// Public issue reports (landing /report) — gridgo-api docs/ISSUE_REPORTS_API.md
// ---------------------------------------------------------------------------

export type IssueReportCategory = "bug" | "feature" | "other";
/** `tracked`: filed on, or linked to, a GitHub tracker issue. */
export type IssueReportStatus = "new" | "tracked" | "published" | "dismissed";

export type IssueReportScreenshot = {
  position: number;
  contentType: string;
  size: number;
  /** Presigned and short-lived; reload the list for fresh links. */
  url: string;
  expiresAt: string;
  /** Set when the picture lives in the reporter's support chat rather than on the report. */
  source?: "support_chat";
};

export type IssueReport = {
  id: string;
  issue: string;
  category: IssueReportCategory | null;
  status: IssueReportStatus;
  /** Shared implementation priority; absent on older APIs. */
  priority?: boolean;
  publishedIn: string | null;
  /**
   * `https://github.com/gridgoph/<repo>/issues/<n>`. Kept while `tracked` or
   * `published`, cleared on `new` or `dismissed`. Absent from an API that
   * predates the tracker link.
   */
  trackerIssueUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  screenshots: IssueReportScreenshot[];
  /**
   * The reporter's own support chat thread for an in-app report; `null` when
   * none resolves, absent from an API before gridgo-api#347.
   */
  supportThreadId?: string | null;
  /** Staff triage beside the workflow status; absent on an API before triage. */
  triage?: IssueReportTriage;
  /** Firstmate's suggestion, `null` until it reviews the report. */
  aiReview?: IssueReportAiReview | null;
  /**
   * Who sent it from the signed-in app; `null` when anonymous, absent from an
   * API before the bug-report voucher (gridgo-api docs/CLIENT_HOME_API.md).
   */
  reporter?: IssueReportReporter | null;
  /** `null` until staff confirm a real bug; absent from an older API. */
  bugConfirmation?: IssueReportBugConfirmation | null;
};

export type IssueReportReporter = {
  id: string;
  name: string | null;
  /** Founding User eligible. */
  tester: boolean;
  /** Confirming a report of theirs now would earn the one-time voucher. */
  bugRewardAvailable: boolean;
};

/** The decision at confirmation time; it never changes afterwards. */
export type IssueReportVoucherOutcome = "granted" | "paused" | "already_rewarded" | "not_tester" | "no_reporter";

export type IssueReportBugConfirmation = {
  confirmedAt: string;
  confirmedBy: { id: string; name: string | null } | null;
  voucherOutcome: IssueReportVoucherOutcome;
  /** A voucher was actually issued for this report (stays true after a void). */
  voucherGranted: boolean;
  /** Only for `granted` or `paused`; `status` is the live entitlement state. */
  reward: {
    id: string;
    status: "issued" | "paused" | "voided";
    amountMinor: number;
    voucherId: string | null;
  } | null;
};

/** Whether a person judged the report real. Independent of `status`. */
export type IssueReportValidity = "unreviewed" | "valid" | "spam" | "duplicate";
/** The staff category; the reporter's own `category` is never rewritten. */
export type IssueReportTriageCategory = "bug" | "feature" | "question" | "feedback" | "other";

export type IssueReportTriage = {
  validity: IssueReportValidity;
  category: IssueReportTriageCategory | null;
  /** Lowercase slugs (`^[a-z0-9][a-z0-9-]{0,31}$`), at most 10. */
  labels: string[];
  /** Another report's id, only while `validity` is `duplicate`. */
  duplicateOf: string | null;
  triagedBy: { id: string; name: string | null } | null;
  triagedAt: string | null;
};

export type IssueReportAiReview = {
  reviewedAt: string;
  validity: Exclude<IssueReportValidity, "unreviewed">;
  category: IssueReportTriageCategory | null;
  labels: string[];
  duplicateOf: string | null;
  note: string | null;
  /**
   * The person's triage against this suggestion: `pending` while unreviewed,
   * `confirmed` when validity (and any category or duplicate the AI named)
   * match, else `overridden`. Labels never count.
   */
  outcome: "pending" | "confirmed" | "overridden";
};

/** `PATCH /ops/issue-reports/:id` `{ triage }`; omitted fields keep their value. */
export type IssueReportTriageInput = {
  validity?: IssueReportValidity;
  category?: IssueReportTriageCategory | null;
  labels?: string[];
  duplicateOf?: string | null;
};

/** Totals over every report, whatever the list's filters. */
export type IssueReportTriageCounts = {
  validity: Record<IssueReportValidity, number>;
  aiReviewed: number;
  /** AI reviewed, still `unreviewed` by a person. */
  aiAwaitingHuman: number;
  /** Every label in use, most used first. */
  labels: { label: string; count: number }[];
};

/** List filters beside `status`; each is left off the query when absent. */
export type IssueReportListFilters = {
  validity?: IssueReportValidity[];
  /** `none` matches reports with no staff category. */
  triageCategory?: (IssueReportTriageCategory | "none")[];
  label?: string;
  aiReviewed?: boolean;
  /** Pinned reports only, across statuses. */
  priority?: boolean;
  /** ISO time; reports received at or after it. */
  since?: string;
};

/** `tracked` is missing from an API that predates the tracker link. */
export type IssueReportCounts = Record<Exclude<IssueReportStatus, "tracked">, number> & {
  tracked?: number;
  priorities?: number;
};

// ---- Client refunds (available-funds settlement, `available_funds_v1`) ----
// Contract: gridgo-api/docs/REFUNDS_API.md. Every `*Minor` is integer centavos.

export type RefundStatus =
  | "requested"
  | "reviewed"
  | "approved"
  | "destination_review"
  | "payment_in_progress"
  | "payment_unknown"
  | "paid"
  | "rejected"
  | "withdrawn";

/** `delivery_pin`: a cheaper pin's delivery-fee credit. It never cancels anything. */
export type RefundKind = "cancellation" | "complaint" | "delivery_pin";

/** What a person can file. A delivery-fee credit is opened only by the pin route. */
export type FileableRefundKind = Exclude<RefundKind, "delivery_pin">;

/**
 * `cancelled` before handover; `fulfilled_with_refund` after it;
 * `delivery_adjustment` for a pin change's credit, reserved when the pin applied.
 */
export type RefundDisposition = "cancelled" | "fulfilled_with_refund" | "delivery_adjustment";

/** The client's own receiving account. Only the client can set or replace it. */
export type RefundDestination = {
  provider: PayoutProvider | string;
  accountName: string;
  qrFileId: string;
  ownershipConfirmed: boolean;
  /** Increments on every replacement; a payment reserves one revision. */
  revision: number;
};

/** One client-visible event. Staff also see internal `supplier_paid` events. */
export type RefundHistoryEntry = {
  kind: string;
  reason: string;
  at: string;
};

export type RefundComponents = {
  principalMinor: number;
  feeMinor: number;
  deliveryMinor: number;
};

/** The server's calculation; also frozen on a settlement as `snapshot`. */
export type RefundAmounts = RefundComponents & {
  totalMinor: number;
  collected: RefundComponents;
  previous: RefundComponents;
  releasedMinor: number;
  remainingShopMinor: number;
  shopEntitlementMinor: number;
  riderEntitlementMinor: number;
  availablePrincipalMinor: number;
  directStoreDueMinor?: number;
  directStoreCollectedMinor?: number;
  /**
   * Voucher orders only: whether staff found the refund the client's fault.
   * `false` gives the client the voucher back if it has not expired.
   */
  clientCaused?: boolean;
};

export type RefundPreview = {
  amounts: RefundAmounts;
  availableTotalMinor: number;
  canSettle: boolean;
};

/** Staff projection. The client's copy drops everything after `reason`. */
export type RefundSettlement = RefundComponents & {
  id: string;
  totalMinor: number;
  disposition: RefundDisposition;
  /** Client-visible decision reason. */
  reason: string;
  approvedAt?: string;
  requestId?: string;
  orderId?: string;
  sequence?: number;
  createdBy?: string;
  createdAt?: string;
  /** Staff only. */
  shopAgreement?: string;
  deliveryEvidence?: string;
  shopEntitlementMinor?: number;
  riderEntitlementMinor?: number;
  platformDeliveryMinor?: number;
  /**
   * The settlement's frozen working. A `delivery_adjustment` carries
   * `DeliveryCreditSnapshot` instead: read it through `deliveryCreditSnapshot`.
   */
  snapshot?: RefundAmounts;
};

/** A delivery-fee credit's frozen working: the checkout fee and the fee at the new pin. */
export type DeliveryCreditSnapshot = {
  changeId: string;
  originalFeeMinor: number;
  deliveryFeeMinor: number;
};

export type RefundAttemptStatus = "in_progress" | "unknown" | "failed" | "paid";

/** One reserved payer, frozen destination and amount. Staff only. */
export type RefundAttempt = {
  id: string;
  requestId: string;
  settlementId: string;
  payerId: string;
  status: RefundAttemptStatus;
  destination: RefundDestination;
  amountMinor: number;
  /** The sending wallet, lowercase. */
  provider: string;
  sourceWallet: string;
  createdAt: string;
  updatedAt: string;
};

export type RefundPayment = {
  id: string;
  reference: string;
  receiptFileId: string;
  amountMinor: number;
  paidAt: string;
  /** Always "Wallet transfer evidence" — never an official receipt. */
  evidenceLabel: string;
  requestId?: string;
  attemptId?: string;
  provider?: string;
  sourceWallet?: string;
  recordedBy?: string;
  createdAt?: string;
};

export type SupplierSettlementPayoutStatus = "pending" | "released" | "superseded";

/** What the shop is still owed after a settlement, paid as its own item. */
export type SupplierSettlementPayout = {
  id: string;
  settlementId: string;
  orderId: string;
  supplierId: string;
  amountMinor: number;
  status: SupplierSettlementPayoutStatus | string;
  reference: string | null;
  receiptFileId: string | null;
  releasedAt: string | null;
  releasedBy: string | null;
  createdAt: string;
  code: "refund_settlement" | string;
  /** "Agreed refund settlement payout" — the API's own label. */
  label: string;
  releaseRequires: string;
};

export type RefundFinance = {
  approvedMinor: number;
  paidMinor: number;
  refundedPrincipalMinor: number;
  reservedMinor: number;
};

export type RefundRequest = {
  id: string;
  orderId: string;
  status: RefundStatus | string;
  version: number;
  policyVersion: string;
  kind: RefundKind | string;
  /** The client's own words (or Operations', filing for them). */
  reason: string;
  evidenceFileIds: string[];
  destination: RefundDestination | null;
  beforeProduction: boolean;
  /** Filed after the complaint deadline: Super Admin decides. */
  late: boolean;
  filingDeadlineAt: string | null;
  createdAt: string;
  updatedAt: string;
  history: RefundHistoryEntry[];
  settlement: RefundSettlement | null;
  payment: RefundPayment | null;
  // Staff projection
  clientId?: string;
  collections?: RefundComponents;
  releasedShopMinor?: number;
  previousRefunds?: RefundSettlement[];
  supplierSettlementPayouts?: SupplierSettlementPayout[];
  supplierPayoutAccount?: SupplierPayoutAccount | null;
  attempt?: RefundAttempt | null;
};

export type SettlementInput = {
  shopEntitlementMinor: number;
  riderEntitlementMinor: number;
  /** Omit for the maximum available. */
  principalMinor?: number;
  /** Historical direct-store plans only. */
  directStoreCollectedMinor?: 0;
};

// ---------------------------------------------------------------------------
// Invited staff and the pick-up hub (gridgo-api docs/HUB_HANDOVER_API.md)
// ---------------------------------------------------------------------------

/** A configurable staff role. `hub_staff` is built in. */
export type StaffRole = {
  code: string;
  name: string;
  /** May hand out hub orders. */
  canHandout: boolean;
};

/** Never carries the code: it is shown once, when the invite is created. */
export type StaffInvite = {
  id: string;
  roleCode: string;
  createdBy: string | null;
  createdAt: string;
  expiresAt: string;
  redeemedBy: string | null;
  redeemedAt: string | null;
  revokedAt: string | null;
};

export type StaffInviteCreated = { invite: StaffInvite; code: string };

export type StaffMember = {
  userId: string;
  name?: string | null;
  roleCode: string;
  active: boolean;
  updatedAt: string;
};

export type HubRecord = {
  id: string;
  name: string;
  point?: MapPoint | null;
  feeMinor?: number;
  schedule: WeeklySchedule | null;
};

export type HubHandout = {
  id: string;
  orderId: string;
  staffId: string;
  /** The staff member's name at the time of the handover. */
  staffName: string;
  hubId: string;
  at: string;
};

export type HubStaffTotal = { staffId: string; name: string; count: number };

export type HubHandoutLog = {
  handouts: HubHandout[];
  /** Counts over every handout, not just this page. */
  staffTotals: HubStaffTotal[];
  nextCursor: string | null;
};

export type HubRedeliveryRequest = {
  status: "pending_operations" | string;
  costAccepted: boolean;
  at: string;
  by: string;
};

/** A ready pick-up order nobody has collected yet. */
export type HubWaitingOrder = {
  orderId: string;
  state: string;
  readyAt: string | null;
  /** Completed open hub days the client missed. */
  missedDays: number;
  /** True from the third missed hub day: Operations now owns the next step. */
  operationsRequired: boolean;
  redeliveryRequest: HubRedeliveryRequest | null;
};

export type HubCodeMismatch = HubWaitingOrder & {
  escalation: { by: string; at: string; reason: string };
};

// ---- Organization money and statements (gridgo-api ORGANIZATION_MONEY_API.md) ----

/** Ops / Super Admin. One order's platform revenue, as the API reports it. */
export type PlatformRevenue = {
  /** Present on a voucher order: GRIDGO's funding, off the fee and delivery. */
  voucherDiscountMinor?: number;
  grossServiceFeeMinor: number;
  organizationDiscountMinor: number;
  netServiceFeeMinor: number;
  billedMinor?: number;
  collectedMinor?: number;
  recognizedMinor?: number;
  adjustedMinor?: number;
  refundedMinor?: number;
  /** Present once the order moved shop. `netServiceFeeMinor` is already after the cover. */
  shopMoveCoverMinor?: number;
  shopMoveClientRefundMinor?: number;
  shopMoveClientTopUpMinor?: number;
};

// ---- Multi-shop baskets (gridgo-api MULTI_SHOP_CHECKOUT_API.md) ----

export type BasketPayment = {
  label?: string;
  method: string;
  /** The one transfer for every group: `not_submitted`, `pending_confirmation`, `confirmed`. */
  status: string;
  amountMinor: number;
  reference: string | null;
  proofFileId: string | null;
  submittedAt?: string | null;
  confirmedAt?: string | null;
  confirmedBy?: string | null;
  confirmationSource?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
};

/** One shop group of a basket. `order` is that group's ordinary order. */
export type BasketGroup = {
  deadline?: string | null;
  orderId: string;
  label: string;
  /** Separate deliveries from one shop: "Delivery 1 of 2". Absent for a single delivery. */
  deliveryNumber?: number | null;
  shopDeliveryCount?: number | null;
  state: string;
  /** Printing as the client sees it: shop price plus the gross service fee. */
  clientItemSubtotalMinor: number;
  /** Ops / Super Admin. The shop's price for this group. */
  itemSubtotalMinor?: number;
  /** Ops / Super Admin. The fee GRIDGO keeps on this group, net of any discount. */
  serviceFeeMinor?: number;
  organizationDiscountMinor?: number;
  deliveryFeeMinor: number;
  /** Already inside `deliveryFeeMinor` on a hub pick-up basket. */
  pickupFeeMinor?: number;
  totalMinor: number;
  order: Order;
};

export type Basket = {
  id: string;
  /** The group whose order carries the combined receipt. */
  receiptOrderId: string;
  /** What the client paid, once, for every group. */
  totalMinor: number;
  deadline: string | null;
  fulfillmentMode: "delivery" | "pickup" | string;
  createdAt?: string;
  payment: BasketPayment;
  pickupFeeMinor?: number;
  groups: BasketGroup[];
};

export type InvoiceLine = {
  id: string;
  itemName: string;
  quantity: number;
  /** Ops / Super Admin: the shop's amount. */
  amountMinor?: number;
  unitPriceMinor?: number;
  /** What the client's receipt prints: shop price plus fee. */
  clientAmountMinor?: number;
  clientUnitPriceMinor?: number;
};

export type BasketInvoiceGroup = {
  deadline?: string | null;
  orderId: string;
  label: string;
  /** Separate deliveries from one shop: "Delivery 1 of 2". Absent for a single delivery. */
  deliveryNumber?: number | null;
  shopDeliveryCount?: number | null;
  lines: InvoiceLine[];
  clientItemSubtotalMinor: number;
  itemSubtotalMinor?: number;
  serviceFeeMinor?: number;
  organizationDiscountMinor?: number;
  deliveryFeeMinor: number;
  pickupFeeMinor?: number;
  totalMinor: number;
};

/** The one immutable receipt of a basket. */
export type BasketInvoice = {
  orderId: string;
  basketId?: string;
  invoiceNumber: string;
  issuedAt: string;
  currency?: string;
  totalMinor: number;
  clientItemSubtotalMinor?: number;
  itemSubtotalMinor?: number;
  serviceFeeMinor?: number;
  organizationDiscountMinor?: number;
  deliveryFeeMinor?: number;
  pickupFeeMinor?: number;
  groups?: BasketInvoiceGroup[];
};

// ---- Organizations (list) and statements ----

/**
 * The fields of an organization account the Organizations list reads
 * (`GET /ops/organizations`). The full projection, with officer history, is
 * the organization page's own type.
 */
export type OrganizationSummary = {
  userId: string;
  name: string;
  school?: string | null;
  email?: string | null;
  currentOfficer: { id?: string; fullName: string } | null;
  approvalCase: { id: string; status: string } | null;
};

export type OrganizationStatementRow = {
  /** Manila calendar date the order closed. */
  date: string;
  closedAt: string;
  orderId: string;
  product: string;
  /** What the organization paid for the order, after its discount. */
  amountMinor: number;
  organizationDiscountMinor: number;
  invoiceNumber: string;
  /** The officer recorded on the order when it was placed; "" when none was. */
  officerOfRecord: string;
};

export type OrganizationStatement = {
  /** "Not a tax document. Official receipts are issued separately." */
  notice: string;
  currency: string;
  period: { from: string; to: string; timezone: string };
  orderCount: number;
  totalSpendMinor: number;
  discountEarnedMinor: number;
  orders: OrganizationStatementRow[];
};

export type StatementPeriod =
  | { period: "this_month" | "this_quarter" }
  | { period: "custom"; from: string; to: string };

export type AccountDeletionRequest = {
  id: string; userId: string | null; contactEmail: string | null;
  source: 'app' | 'web'; status: 'pending' | 'done';
  requestedAt: string; dueAt: string; completedAt: string | null; completedBy: string | null;
};

// ---- GRIDGO-funded vouchers (gridgo-api#204, docs/VOUCHERS_API.md) ----

/** The voucher line an order snapshots at checkout. */
export type OrderVoucherLine = {
  id: string;
  campaignId: string;
  label: string;
  fundedBy: "GRIDGO";
  amountMinor: number;
  serviceFeeMinor: number;
  deliveryMinor: number;
  /** Whole-order vouchers only; Ops / Super Admin (see `Order.voucherSupplierMinor`). */
  coversOrderTotal?: boolean;
  supplierMinor?: number;
  gridgoSupplierTopupMinor?: number;
  gridgoRiderTopupMinor?: number;
};

export type VoucherCampaignMode = "assigned" | "shared";
export type VoucherCampaignStatus = "draft" | "active" | "paused" | "ended";

/** Super Admin only. `code` is never shown to a client. */
export type VoucherCampaign = {
  id: string;
  name: string;
  code: string;
  mode: VoucherCampaignMode;
  valueMinor: number;
  /** A count of accounts that can be issued one, not a budget in pesos. */
  totalLimit: number;
  perAccountLimit: 1;
  /** Exactly one of `endsAt` (a fixed end) and `validityDays` (from each issue) is set. */
  endsAt: string | null;
  validityDays: number | null;
  status: VoucherCampaignStatus;
  createdAt: string;
  updatedAt: string;
};

export type VoucherCampaignInput = {
  name: string;
  valueMinor: number;
  mode: VoucherCampaignMode;
  code?: string | null;
  endsAt?: string | null;
  validityDays?: number | null;
  totalLimit: number;
  perAccountLimit: 1;
};

export type VoucherStatus = "available" | "used" | "expired" | "void";

/** One wallet item, as the client and the staff lookup read it. */
export type Voucher = {
  id: string;
  campaignId: string;
  name?: string;
  valueMinor: number;
  status: VoucherStatus;
  issuedAt: string;
  expiresAt: string;
  secondsRemaining: number;
  redeemable: boolean;
  reservation: { id: string; cartId: string; expiresAt: string } | null;
  fundedBy: "GRIDGO";
  transferable: false;
  cashValue: false;
};

export type VoucherTab = "available" | "used" | "expired" | "all";

export type VoucherIssueRecipient = { email: string; adultConfirmed: boolean };

export type VoucherIssueReport = {
  matched: { email: string; clientId: string; voucherId: string; issued: boolean }[];
  unmatched: {
    email: string;
    reason: "no_client_account" | "invalid_email" | "ambiguous_email";
  }[];
};

export type VoucherLedgerKind =
  | "issued"
  | "reserved"
  | "released"
  | "redeemed"
  | "restored"
  | "client_fault"
  | "no_fault"
  | "void"
  | "reissue";

/** One append-only activity row. `amountMinor` is negative on a restore. */
export type VoucherLedgerEntry = {
  id: string;
  voucherId: string;
  campaignId: string;
  clientId: string;
  kind: VoucherLedgerKind | string;
  amountMinor: number;
  at: string;
  data: {
    actorId?: string | null;
    reason?: string | null;
    orderId?: string;
    orderIds?: string[];
    [key: string]: unknown;
  };
};

export type VoucherLedgerPage = {
  entries: VoucherLedgerEntry[];
  total: number;
  /** A decimal integer string: the sum can pass JavaScript's safe range. */
  budgetUsedMinor: string;
  budgetUsedScope: string;
  serverTime: string;
};

export type VoucherLedgerFilter = {
  campaignId?: string;
  clientId?: string;
  kind?: string;
  /** Inclusive ISO instants. */
  from?: string;
  to?: string;
};

// ---- Legal documents, consent evidence and privacy requests ----
// Contract: gridgo-api `docs/LEGAL_API.md` (gridgo-api#202). Rules live in
// `src/lib/legal.ts` and `src/lib/privacy-requests.ts`.

/** Who a document binds. `all` is every signed-in identity. */
export type LegalAudience = "all" | "client" | "supplier" | "rider" | "staff";

/**
 * The editable draft of one document. Editing it never changes a published
 * version; publishing snapshots it as the next version.
 */
export type LegalDraft = {
  title: string;
  audience: LegalAudience;
  /** Plain text, never HTML. "" when a PDF carries the document. */
  text: string;
  pdfFileId: string | null;
  placeholder: boolean;
  /** The editor's choice; the API forces it on in some cases (see `publishMateriality`). */
  material: boolean;
  /** Only a real Supplier Agreement may carry money penalties. */
  penalties: boolean;
  changeSummary: string;
  effectiveAt: string;
};

/** One immutable published version. */
export type LegalVersion = {
  /** Opaque version ID (launch placeholders read `terms-of-service-1`). */
  id: string;
  documentId: string;
  version: number;
  title: string;
  audience: LegalAudience;
  text: string;
  pdfFileId: string | null;
  /** Public route that answers a signed link once the version is effective. */
  pdfUrl: string | null;
  effectiveAt: string;
  publishedAt: string;
  placeholder: boolean;
  /** The enforced flag: true means everyone it applies to must accept again. */
  material: boolean;
  penalties: boolean;
  changeSummary: string;
  status: "placeholder" | "live";
};

/** `GET /admin/legal`: the library row with every version, newest first. */
export type LegalDocument = {
  id: string;
  /** Optimistic editor token. Both edit and publish move it. */
  revision: number;
  draft: LegalDraft;
  /** One of the eight reserved slots: never deleted, audience fixed. */
  launchSlot: boolean;
  versions: LegalVersion[];
};

export type LegalAcceptancePurpose = "document" | "enrollment" | "artwork";

/** One append-only acceptance row, in the API's database field names. */
export type LegalAcceptance = {
  id: string;
  user_id: string;
  version_id: string;
  document_id: string;
  version: number;
  accepted_at: string;
  method: "checkbox" | "blocking_screen";
  /** Caller-reported, never verified. */
  app: string;
  device: string;
  purpose: LegalAcceptancePurpose;
  order_id: string | null;
  /** Sign-up evidence only; null otherwise. */
  marketing: boolean | null;
  junior: boolean | null;
  guardian: boolean | null;
};

export type PrivacyRequestKind = "access" | "correction" | "deletion";
export type PrivacyRequestStatus = "pending" | "in_progress" | "completed" | "rejected";

export type PrivacyRequest = {
  id: string;
  userId: string;
  kind: PrivacyRequestKind;
  status: PrivacyRequestStatus;
  /** The requester's own words; "" when they wrote none. */
  details: string;
  /** Staff's answer. The requester can read it in their app. */
  resolution: string;
  requestedAt: string;
  dueAt: string;
  handlerId: string | null;
  updatedAt: string;
  revision: number;
};

// ---- Post-order survey responses ----
// Contract: gridgo-api `docs/SURVEY_API.md` (report 81CA4493). Super Admin
// only; rules and words live in `src/lib/survey-responses.ts`.

export type SurveyFulfillmentKind = "delivery" | "pickup";
export type SurveyRewardStatus = "issued" | "cooldown";

/** One submitted survey. No email, Clerk subject, file or voucher code. */
export type SurveyResponse = {
  orderId: string;
  clientId: string;
  fulfillmentKind: SurveyFulfillmentKind;
  /** The handover the survey followed (fixed once invited). */
  completedAt: string | null;
  openedAt: string | null;
  expiresAt: string | null;
  notifiedAt: string | null;
  dismissedAt: string | null;
  submittedAt: string;
  /** 1–5. */
  fulfillmentStars: number;
  fulfillmentTags: string[];
  /** 1–5. */
  easeStars: number;
  easeTags: string[];
  /** 1 very cheap … 5 very expensive. Not a star rating. */
  priceFeeling: number;
  expectedPriceMinor: number | null;
  /** 1–5 or null. */
  qualityStars: number | null;
  /** 0–10 or null. */
  recommendScore: number | null;
  improvementNote: string | null;
  /** Automatic: a star score ≤ 2 or a recommend score 0–6. Not editable. */
  needsFollowUp: boolean;
  rewardStatus: SurveyRewardStatus | null;
  rewardVoucherId: string | null;
  // Pricing feedback (PRICING_FEEDBACK_API.md). Optional: an older API sends none.
  /** One code, or null when skipped. */
  directShopComparison?: string | null;
  /** Choose any; `not_worth_it` only ever alone. `[]` when skipped. */
  priceWorthTags?: string[];
  orderAgainAtPrice?: string | null;
  /** The order's client total, delivery included. */
  orderTotalMinor?: number | null;
  orderSize?: OrderSizeBracket | null;
  categoryCodes?: string[];
  /** The client's account type now, not when they ordered. */
  accountType?: ClientAccountType | null;
};

// ---- Pricing feedback (gridgo-api `docs/PRICING_FEEDBACK_API.md`) ----
// Super Admin only; words and rules live in `src/lib/pricing-feedback.ts`.

export type OrderSizeBracket = "under_500" | "500_to_1999" | "2000_to_4999" | "5000_to_19999" | "20000_and_up";
export type ClientAccountType = "individual" | "business" | "organization";

/** Category, order size and account type; shared by every survey and pricing read. */
export type PricingFeedbackFilter = {
  /** Inclusive ISO instants. Survey answers use submission time; exit answers the time asked. */
  from?: string;
  to?: string;
  categoryCode?: string;
  orderSize?: OrderSizeBracket;
  accountType?: ClientAccountType;
};

export type PricingOptionCount = {
  code: string;
  count: number;
  /** `100 × count / answered`, one decimal; null when nobody answered. */
  percent: number | null;
};

export type PricingQuestionTally = {
  /** Answers to this question; a skipped optional question is not counted. */
  answered: number;
  /** Every option in the API's order, zero counts included. */
  options: PricingOptionCount[];
};

export type PricingQuestionKey =
  | "priceFeeling"
  | "expectedPrice"
  | "directShopComparison"
  | "priceWorthTags"
  | "orderAgainAtPrice";

export type CheckoutExitStatus = "answered" | "skipped" | "unanswered";

export type PricingFeedbackReport = {
  serverTime: string;
  survey: {
    responses: number;
    questions: Record<PricingQuestionKey, PricingQuestionTally>;
  };
  checkoutExit: {
    asked: number;
    answered: number;
    skipped: number;
    unanswered: number;
    reasons: PricingQuestionTally;
  };
  orderSizeBrackets: { code: OrderSizeBracket; minMinor: number; maxMinor: number | null }[];
};

/** One checkout exit question as asked, newest first. */
export type CheckoutExitAnswer = {
  id: string;
  clientId: string;
  cartId: string;
  reachedAt: string;
  askedAt: string;
  status: CheckoutExitStatus;
  reason: string | null;
  /** Only with `reason: "other"`. The client's own words. */
  otherText: string | null;
  answeredAt: string | null;
  skippedAt: string | null;
  /** The cart's quote at the last checkout visit; null when it had no price. */
  cartTotalMinor: number | null;
  orderSize: OrderSizeBracket | null;
  categoryCodes: string[];
  accountType: ClientAccountType | null;
};

export type CheckoutExitFeedbackFilter = PricingFeedbackFilter & {
  clientId?: string;
  status?: CheckoutExitStatus;
  reason?: string;
};

export type CheckoutExitFeedbackPage = {
  serverTime: string;
  prompts: CheckoutExitAnswer[];
  total: number;
};

export type SurveyScoreKey =
  | "fulfillmentStars"
  | "easeStars"
  | "priceFeeling"
  | "qualityStars"
  | "recommendScore";

/** Over every matching response, not the page. Empty averages/NPS are null. */
export type SurveyAggregates = {
  averages: Record<SurveyScoreKey, number | null>;
  counts: Record<SurveyScoreKey, number>;
  needsFollowUp: number;
  promoters: number;
  passives: number;
  detractors: number;
  nps: number | null;
};

export type SurveyResponsesPage = {
  serverTime: string;
  responses: SurveyResponse[];
  total: number;
  aggregates: SurveyAggregates;
};

/** Filters combine with AND. Score filters are exact values. */
export type SurveyResponsesFilter = PricingFeedbackFilter & {
  clientId?: string;
  orderId?: string;
  fulfillmentKind?: SurveyFulfillmentKind;
  rewardStatus?: SurveyRewardStatus;
  needsFollowUp?: boolean;
  fulfillmentStars?: number;
  easeStars?: number;
  qualityStars?: number;
  priceFeeling?: number;
  recommendScore?: number;
  tag?: string;
  /** Inclusive ISO instants, on submission time. */
  from?: string;
  to?: string;
};

// ---- Supplier invoices and monthly paper collection (SUPPLIER_INVOICES_API.md) ----

/**
 * One order's incoming shop invoice. The obligation is fixed when the order
 * first became ready for pick-up: shop, order, `expectedAt` and `month`
 * (Asia/Manila) never move. Details are null until the shop enters them.
 * `received` is entered details plus the selected scan still on file;
 * `collected` is GRIDGO holding the paper original. They are independent.
 */
export type SupplierInvoice = {
  orderId: string;
  supplierId: string;
  expectedAt: string;
  /** `YYYY-MM`, the Manila month `expectedAt` falls in. */
  month: string;
  fileId: string | null;
  number: string | null;
  /** The date printed on the shop's invoice, `YYYY-MM-DD` (a calendar date). */
  date: string | null;
  /** What the shop typed from its invoice, in centavos. Not order money. */
  amountMinor: number | null;
  submittedAt: string | null;
  updatedAt: string | null;
  version: number;
  collectedAt: string | null;
  /** User ID of the staff member who recorded the paper original. */
  collectedBy: string | null;
  /** Every ready scan the shop attached to this order, the selected one included. */
  scanFileIds: string[];
  received: boolean;
  collected: boolean;
};

/** `missing = expected - received`; `toCollect = expected - collected`. */
export type SupplierInvoiceCounts = {
  expected: number;
  received: number;
  missing: number;
  collected: number;
  toCollect: number;
};

export type SupplierInvoiceShop = SupplierInvoiceCounts & {
  supplierId: string;
  shopName: string;
};

/** Totals and shops cover the whole filtered month; `invoices` is one page. */
export type SupplierInvoiceMonth = {
  month: string;
  reminder: string;
  totals: SupplierInvoiceCounts;
  shops: SupplierInvoiceShop[];
  invoices: SupplierInvoice[];
  nextCursor: string | null;
};

export type SupplierInvoiceEnvelope = {
  invoice: SupplierInvoice;
  reminder: string;
};

/* --------------------------------------------------------------------------
 * Masked client–shop order conversation (gridgo-api
 * `docs/ORDER_CLIENT_SHOP_CHAT_API.md`). Participants are labels only, never
 * names; staff alone receive the original text and the reports.
 * ------------------------------------------------------------------------ */

export type ClientShopChatStatus = "open" | "read_only" | "unavailable";

export type ClientShopChatLabel = "Client" | "Print shop" | "GRIDGO";

export type ClientShopChatWindow = {
  status: ClientShopChatStatus;
  /** The order's snapshotted complaint-window end; null until delivery sets it. */
  closesAt: string | null;
  participants: ClientShopChatLabel[];
  /** Beside the composer: chat never changes price, specification or deadline. */
  reminder: string;
};

export type ClientShopChatState = ClientShopChatWindow & {
  /** Messages from others the caller had not read before this read. */
  unread: number;
  /** Staff: the whole thread's attempts. A party: its own. */
  contactAttempts: number;
  warning?: string;
  /** Staff only. */
  flaggedAt?: string | null;
  reportCount?: number;
  contactThreshold?: number;
};

export type ClientShopChatAttachment = {
  fileId: string;
  contentType: string;
  size: number;
  /** Always "image.png" or "document.pdf"; the real name is never kept. */
  originalFilename: string;
};

export type ClientShopChatMessage = {
  id: string;
  senderLabel: ClientShopChatLabel;
  /** Masked: what the client and the shop read. */
  body: string;
  mine: boolean;
  createdAt: string;
  attachments: ClientShopChatAttachment[];
  /** Staff only: what the sender typed, kept as evidence. */
  originalBody?: string;
  /** Staff only: the message carried at least one recognised contact. */
  contactAttempt?: boolean;
};

export type ClientShopChatReportReason =
  | "contact_sharing"
  | "inappropriate"
  | "change_request"
  | "other";

export type ClientShopChatReport = {
  id: string;
  messageId: string;
  reporterLabel: ClientShopChatLabel;
  reason: ClientShopChatReportReason | (string & {});
  createdAt: string;
};

export type ClientShopChatRead = {
  chat: ClientShopChatState;
  messages: ClientShopChatMessage[];
  nextAfter: string | null;
  /** Staff only. */
  reports?: ClientShopChatReport[];
};

export type ClientShopChatPosted = {
  chat: ClientShopChatState;
  message: ClientShopChatMessage;
  warning?: string;
};

export type ClientShopChatListEntry = ClientShopChatState & {
  orderId: string;
  createdAt: string;
  updatedAt: string;
};

export type ClientShopChatList = {
  threads: ClientShopChatListEntry[];
  nextOffset: number | null;
};

/* --------------------------------------------------------------------------
 * Approval proof (gridgo-api `docs/APPROVAL_PROOF_API.md`). Records are
 * append-only; `legacy_unrecorded` means no approval was collected.
 * ------------------------------------------------------------------------ */

export type ApprovalMethod = "drawn" | "one_tap";

export type ApprovalRequirement = {
  version: number;
  required: boolean;
  method: ApprovalMethod;
};

export type ApprovalProofRecordSummary = {
  id: string;
  phase: "checkout" | "sample";
  status: "approved" | "legacy_unrecorded";
  method: ApprovalMethod | null;
  at: string;
  snapshotSha256: string;
};

export type OrderApprovalProofSummary = {
  requirement: ApprovalRequirement | null;
  records: ApprovalProofRecordSummary[];
  readUrl: string;
  downloadUrl: string;
};

export type ApprovalSnapshotOption = {
  groupNameSnapshot?: string;
  optionLabelSnapshot?: string;
  groupKindSnapshot?: string;
};

/** One agreed line, frozen. Fields a historical snapshot lacks stay absent. */
export type ApprovalSnapshotItem = {
  id?: string;
  itemNameSnapshot?: string;
  descriptionSnapshot?: string | null;
  quantity?: number;
  quantityMode?: string | null;
  measurement?: OrderLineMeasurement | null;
  documentPages?: unknown;
  options?: ApprovalSnapshotOption[];
  artworkFileId?: string | null;
  artworkLinks?: ArtworkLink[];
  specialInstructions?: string | null;
  artworkGuidance?: { files?: { fileId?: string; warnings?: ArtworkGuidanceWarning[] }[] } | null;
  colorTargets?: unknown[] | null;
  printLayout?: unknown;
  coverSpine?: unknown;
  colourPricing?: unknown;
};

export type ApprovalSnapshotQuoteLine = {
  label?: string;
  quantity?: number;
  size?: string;
  material?: string;
  finish?: string;
  specialInstructions?: string | null;
};

export type ApprovalSnapshotArtwork = {
  fileId: string;
  contentSha256?: string;
  originalFilename?: string;
  detectedContentType?: string;
  size?: number;
};

export type ApprovalSnapshot = {
  orderId: string;
  basketId?: string | null;
  quoteVersion?: number | null;
  sampleRoundAt?: string | null;
  quoteLines?: ApprovalSnapshotQuoteLine[];
  items?: ApprovalSnapshotItem[];
  specification?: {
    title?: string;
    quantity?: number;
    size?: string;
    material?: string;
    finish?: string;
    specialInstructions?: string | null;
    artworkLinks?: ArtworkLink[];
  };
  artwork?: ApprovalSnapshotArtwork[];
};

export type ApprovalProofRecord = ApprovalProofRecordSummary & {
  version: number;
  account: { id?: string; name?: string | null; email?: string | null; accountType?: string | null } | null;
  device: { id?: string; platform?: string; appVersion?: string } | null;
  userAgent: string | null;
  statement: string | null;
  signatureFileId: string | null;
  samplePhotoFileId: string | null;
  evidence: { fileId: string; purpose?: string; contentSha256?: string; detectedContentType?: string; size?: number }[];
  sampleRoundAt: string | null;
  snapshot: ApprovalSnapshot;
};

export type ApprovalProofRead = {
  requirement: ApprovalRequirement | null;
  approvalProofs: ApprovalProofRecord[];
  /** The current review candidate: not signed evidence. */
  review: { snapshot: ApprovalSnapshot; snapshotSha256: string };
};

/**
 * Sample First (gridgo-api#222, contract `gridgo-api/docs/SAMPLE_FIRST_API.md`).
 * The client's decision on a sample, copied onto the sample and the batch
 * orders. An unknown `method` (a signed approval, later) still reads as
 * approved with evidence.
 */
export type SampleDecision =
  | {
      draftId: string;
      decision: "approved";
      method: string;
      at: string;
      samplePhotoFileId: string | null;
      note?: string | null;
    }
  | {
      draftId: string;
      decision: "rejected";
      at: string;
      reason: string;
      next: "resample" | "cancel" | string;
    };

export type SampleBatchPricing = {
  pricing: "held" | "current" | string;
  heldUntil: string | null;
  heldPricingCapturedAt: string | null;
};

export type SampleBatchStatus =
  | "awaiting_sample"
  | "approved"
  | "ordered"
  | "rejected"
  | "cancelled";

/** A batch price for one quantity; staff also get the engine detail. */
export type SampleBatchPrice = {
  quantity: number;
  clientItemMinor: number;
  lineSubtotalMinor?: number;
  unitRateMinor?: number;
  volumeTierApplied?: { minQuantity: number; unitPriceMinor: number } | null;
};

/** The shop's batch price list copied at sample checkout. Staff only. */
export type SampleHeldPricing = {
  version: number;
  capturedAt: string;
  catalogItemId: string;
  catalogItemVersion?: number | null;
  pricingUnit: string;
  packageQty: number | null;
  basePriceMinor: number;
  minimumOrderQuantity: number | null;
  minimumMeasurement?: {
    width: number | null;
    height: number | null;
    length: number | null;
  } | null;
  options: {
    optionId: string;
    optionGroupId?: string | null;
    groupName: string | null;
    label: string;
    priceModifierMinor: number;
    priceMultiplierBps: number | null;
  }[];
  volumeTiers: { minQuantity: number; unitPriceMinor: number }[];
  speedTier: { id?: string; label?: string; priceMinor?: number | null; surchargeMinor?: number | null } | null;
};

export type SampleBatch = {
  id: string;
  status: SampleBatchStatus | string;
  tags?: string[];
  catalogItemId: string;
  itemName: string | null;
  sampleOrderId: string;
  sampleOrderState: string | null;
  batchOrderId: string | null;
  previousDraftId: string | null;
  replacedByDraftId: string | null;
  batch: {
    quantity: number;
    optionIds?: string[];
    speedTierId?: string | null;
    specialInstructions?: string | null;
    [key: string]: unknown;
  };
  holdDays: number;
  sampleDeliveredAt: string | null;
  heldUntil: string | null;
  holdActive: boolean;
  holdExpired: boolean;
  heldPrice: SampleBatchPrice | null;
  currentPrice: SampleBatchPrice | null;
  canOrderAtHeldPrice: boolean;
  heldPriceBlocker: string | null;
  canOrderAtCurrentPrice: boolean;
  approval: {
    version: number;
    method: string;
    accepted: boolean;
    samplePhotoFileId: string | null;
    note?: string | null;
    at: string;
    by: string;
  } | null;
  rejection: {
    version: number;
    reason: string;
    next: "resample" | "cancel" | string;
    at: string;
    by: string;
  } | null;
  /** Staff only. */
  clientId?: string;
  supplierId?: string;
  heldPricing?: SampleHeldPricing;
  version: number;
  createdAt: string;
  updatedAt: string;
};

// ---------------------------------------------------------------------------
// Rider payouts (gridgo-api#509, docs/RIDER_PAYOUTS_API.md)
// ---------------------------------------------------------------------------

export type RiderPayoutStatus = "pending" | "paid" | "failed";

/** Whose wallet the rider's payout QR belongs to, as the rider said when adding it. */
export type RiderPayoutHolder = "mine" | "family" | "other";

/** One delivery inside a rider payout. `onHold` is a rider-fault dispute still open. */
export type RiderPayoutOrder = {
  orderId: string;
  completedAt: string;
  amountMinor: number;
  commissionFree: boolean;
  onHold: boolean;
};

/**
 * One rider's payout for one Manila day, as Operations reads it. The QR, the
 * account name and the staff fields are private to Operations and Super Admin.
 */
export type RiderPayout = {
  id: string;
  status: RiderPayoutStatus;
  /** Manila `YYYY-MM-DD` of the run. */
  date: string;
  cutoffAt: string;
  createdAt: string;
  /** A review (tester) payout: decisions must send `simulated: true`. */
  simulated: boolean;
  rider: { id: string; name: string | null };
  deliveryCount: number;
  amountMinor: number;
  orders: RiderPayoutOrder[];
  /** Frozen when the payout was prepared; `null` when the rider had no usable QR. */
  payoutAccount: {
    accountName: string | null;
    holder: RiderPayoutHolder | string | null;
    version: number | null;
    qr: {
      fileId: string;
      originalFilename: string | null;
      detectedContentType: string | null;
      size: number | null;
      readyAt: string | null;
    } | null;
  } | null;
  /** Non-null on a pending payout that cannot be paid yet. */
  blockedReason: "rider_dispute_open" | "rider_payout_order_removed" | "missing_payout_qr" | string | null;
  paidAt: string | null;
  reference: string | null;
  receiptFileId: string | null;
  failedAt: string | null;
  /** `missing_payout_qr` (no usable QR at the run) or `transfer_failed` (staff recorded it). */
  failureCode: "missing_payout_qr" | "transfer_failed" | string | null;
  /** What the rider reads. */
  failureMessage: string | null;
  /** The staff note on a recorded failure. */
  failureReason: string | null;
  decidedBy: string | null;
};

export type RiderPayoutList = {
  payouts: RiderPayout[];
  nextOffset: number | null;
  /** Today's Manila date and cutoff, and when the next run is due. */
  date: string;
  cutoffAt: string;
  payoutTime: string;
  timeZone: string;
  nextCutoffAt: string;
};

export type RiderPayoutRun = {
  date: string;
  cutoffAt: string;
  createdAt: string;
  payoutCount: number;
  simulated: boolean;
};

// ---------------------------------------------------------------------------
// Shop money (gridgo-api#416, docs/SHOP_MONEY_API.md)
// ---------------------------------------------------------------------------

/** The daily settlement policy. Times are Manila `HH:mm`; weekdays use Sunday = 0. */
export type ShopMoneySettings = {
  payoutTime: string;
  minimumMinor: number;
  payDeadline: string;
  reminderTime: string;
  bonusRateBps: number;
  bonusDays: number;
  bonusCapMinor: number;
  businessWeekdays: number[];
  holidays: string[];
  extraBusinessDates: string[];
  /** Immutable launch boundary for the launch-week bonus. */
  launchedAt: string | null;
  /**
   * Express shop rules carried in the same object (gridgo-api#472). Absent
   * on an older API. The weekly netting and overdue-pause switches ride here
   * too; the Express settings page never sends them.
   */
  acceptanceSeconds?: number;
  demandAlertsPerDay?: number;
  knockWaitMinutes?: number;
  knocksPerClientPerDay?: number;
  missedJobLimit?: number;
  /** 0 Sunday … 6 Saturday, Manila. */
  weeklyDueWeekday?: number;
  /** "HH:MM", Manila. */
  weeklyDueTime?: string;
  weeklyNettingEnabled?: boolean;
  overduePauseEnabled?: boolean;
};

/**
 * One shop's two running balances. `owedMinor` is "GRIDGO owes you",
 * `owingMinor` is "You owe GRIDGO", `netMinor` their difference. `paidMinor`
 * counts money actually sent. `paused` is the Pay GRIDGO new-order hold.
 */
export type ShopMoneyBalances = {
  owedMinor: number;
  owingMinor: number;
  netMinor: number;
  paidMinor: number;
  overdue: boolean;
  paused: boolean;
  nextPayoutAt: string | null;
};

export type ShopMoneyShopRow = ShopMoneyBalances & { supplierId: string };

/** One payable item in a run or prepared transfer: `stage:…`, `change:…`, `settlement:…` or `bonus:…`. */
export type ShopMoneyItem = {
  key: string;
  orderId: string;
  amountMinor: number;
  netAmountMinor: number;
  /** Debt recovered out of this item before the transfer. */
  recoveryMinor?: number;
  attemptId?: string;
};

export type ShopMoneyHeld = { key: string; reason: string };

/** One shop inside a settlement run. */
export type ShopMoneyRunShop = ShopMoneyBalances & {
  supplierId: string;
  availableMinor: number;
  /** What this run may send (0 when below the minimum). */
  amountMinor: number;
  /** Below the minimum: carried into the next business day. */
  rolloverMinor: number;
  items: ShopMoneyItem[];
  held: ShopMoneyHeld[];
};

export type ShopMoneyRun = {
  id: string;
  at: string;
  key: string;
  kind: "settlement_run";
  data: {
    date: string;
    minimumMinor: number;
    payoutTime: string;
    shops: ShopMoneyRunShop[];
  };
};

export type ShopMoneyTransferStatus =
  | "transfer_reserved"
  | "transfer_unknown"
  | "transfer_paid"
  | "transfer_cancelled";

/** A prepared daily transfer: the frozen instruction to send once. */
export type ShopMoneyTransfer = {
  id: string;
  at: string;
  key: string;
  supplierId: string;
  kind: "transfer_reserved";
  data: {
    items: ShopMoneyItem[];
    held: ShopMoneyHeld[];
    netAmountMinor: number;
    grossAmountMinor: number;
    runId: string;
    payerId: string;
    payoutAccount: SupplierPayoutAccount;
  };
  /** Present on the desk list; a prepare replay reports it separately. */
  status?: ShopMoneyTransferStatus;
};

/** The recorded outcome of a transfer action. */
export type ShopMoneyTransferOutcome = {
  id: string;
  at: string;
  key: string;
  supplierId: string;
  kind: "transfer_paid" | "transfer_unknown" | "transfer_cancelled";
  data: {
    transferId: string;
    reason: string;
    amountMinor?: number;
    reference?: string | null;
    receiptFileId?: string | null;
    paidAt?: string;
  };
};

export type ShopMoneyDesk = {
  shops: ShopMoneyShopRow[];
  runs: ShopMoneyRun[];
  transfers: ShopMoneyTransfer[];
};

export type ShopMoneyLedgerEntry = {
  id: string;
  at: string;
  key: string;
  supplierId: string;
  orderId?: string | null;
  kind: string;
  owedDeltaMinor: number;
  owingDeltaMinor: number;
  data?: Record<string, unknown> | null;
};

export type ShopClientPaymentMethod = "in_app_qr" | "cash_to_rider" | "voucher" | "counter_cash";

/** `clientPayment` on an order or a shop-money job. */
export type ShopClientPayment = { methods: ShopClientPaymentMethod[]; settlement?: "daily" | "staged" };

/** The big-order flag as the client and the assigned shop read it. */
export type OrderBigOrderFlag = {
  isBigOrder?: boolean;
  /** `pending_review | in_review | coordinating | …` (gridgo-api `BIG_ORDER_STATUSES`). */
  status?: string | null;
  flaggedAt?: string | null;
  triggers?: unknown[];
};

export type ShopMoneyJob = {
  orderId: string;
  createdAt: string;
  clientPayment: ShopClientPayment | null;
  shopPayMinor: number | null;
  bonus: { amountMinor: number; firstOrderAt: string; days: number; rateBps: number; capMinor: number } | null;
};

/** An open Pay GRIDGO request: the shop owes GRIDGO after a cutoff. */
export type ShopPayGridgo = {
  requestId: string;
  amountMinor: number;
  reference: string;
  deadlineAt: string;
  confirmation: "manual";
  qrImageUrl: string | null;
};

export type ShopMoneyPolicy = { counterCashEnabled: boolean; version: number; reason?: string };

export type ShopMoneyShop = {
  balances: ShopMoneyBalances;
  policy: ShopMoneyPolicy;
  history: ShopMoneyLedgerEntry[];
  jobs: ShopMoneyJob[];
  earningsByDay: Record<string, number>;
  paymentMethods: Partial<Record<ShopClientPaymentMethod, number>>;
  payGridgo: ShopPayGridgo | null;
};

// Staff projections from BIG_ORDERS_API.md and HELD_PAYMENTS_API.md.
export type OrderSwitch = "fixedPriceExpress" | "heldPayments" | "bigOrders";
export type OrderSwitches = Partial<Record<OrderSwitch, { enabled: boolean }>>;

export type BigOrderLimit = { quantity: number; unit: string };
export type ProductLimit = {
  serviceId: string;
  name: string;
  version: number;
  status: string;
  active: boolean;
  bigOrderLimit: BigOrderLimit | null;
};
export type BigOrderStatus =
  | "pending_review"
  | "in_review"
  | "coordinating"
  | "ready_for_standard_flow"
  | "closed";
type StaffSummary = { id: string; name: string | null };
export type RequestStatus = "waiting" | "discussing" | "agreed" | "expired" | "declined";
type QueueIdentity =
  | { orderId: string; requestId?: never }
  | { orderId: null; requestId: string; requestVersion: number; orderState: RequestStatus };

export type BigOrderRow = QueueIdentity & {
  invoiceNumber: string | null;
  client: StaffSummary;
  supplier: { id: string; shopName: string | null } | null;
  bigOrder: {
    version: number;
    status: BigOrderStatus;
    flaggedAt: string;
    assignedAdmin: StaffSummary | null;
    noteCount: number;
    shopNotes: string | null;
    /** The last staff decision. A client's own cancel records none. */
    decision?: {
      action: "ready_for_standard_flow" | "closed";
      reason: string | null;
      at: string;
      actor: StaffSummary | null;
    } | null;
    triggers: {
      serviceId: string;
      serviceName: string;
      orderedQuantity: number;
      limitQuantity: number;
      limitUnit: string;
    }[];
  };
};
export type BigOrderDetail = BigOrderRow & (
  | { orderId: string; order: Order }
  | { orderId: null; order: null }
) & {
  bigOrder: {
    notes: { id: string; note: string; at: string; actor: StaffSummary | null }[];
    history: { from: BigOrderStatus; to: BigOrderStatus; reason: string | null; at: string; actor: StaffSummary | null }[];
  };
};
// ORDER_FLOW_API.md. Queue and deal versions advance independently.
export type RequestEvent =
  | { id: string; kind: "message"; text: string; mine: boolean; sentAt: string; counterMinor?: number; date?: string }
  | {
      id: string;
      kind: "price" | "schedule";
      status: "open" | "accepted" | "superseded";
      totalMinor: number;
      readyAt: string;
      deliveryAddress: string | null;
      pickup: "office" | "shop" | null;
      note: string;
    };

export type BigOrderDeal = {
  id: string;
  version: number;
  status: RequestStatus;
  fileChecked: boolean;
  expiresAt: string;
  readyAt: string | null;
  agreedMinor: number | null;
  events: RequestEvent[];
  orderId?: string;
};

export type BigOrderRequest = {
  date: string;
  need: string;
  selection: { supplierId: string; addressId: string | null } | null;
  /** Present only for the assigned operator on an editable request. */
  destinations?: { addressId: string; label: string }[];
  job: {
    service: {
      name: string;
      express: string | null;
      quantityUnit: string;
      controls: { key: string; label: string; options: { id: string; label: string }[] }[];
    };
    quantity: number;
    specs: Record<string, string>;
    links: ArtworkLink[];
    files: { file: {
      fileId: string;
      originalFilename: string;
      downloadUrl: string;
      detected?: { pageCount?: number };
    } }[];
  };
};

export type RequestReply =
  | { action: "message"; text: string }
  | { action: "check" }
  | {
      action: "offer" | "schedule";
      readyAt: string;
      supplierId: string;
      addressId: string | null;
      shopConfirmed: true;
      unitMinor?: number;
      note?: string;
    };

export type BigOrderAction =
  | { action: "assign"; assigneeId?: string | null }
  | { action: "notes"; note?: string; shopNotes?: string | null }
  | { action: "status"; status: BigOrderStatus; reason?: string };

export type HeldPayment = {
  status: "held" | "disputed" | "released" | "refund_pending" | "refunded";
  releaseDueAt: string | null;
  releasedAt: string | null;
  releasedBy: "client" | "timer" | null;
  simulated?: boolean;
};
export type HeldPaymentRow = HeldPayment & {
  orderId: string;
  clientId: string;
  supplierId: string | null;
  createdAt: string;
  confirmedInstallmentsMinor: number;
  refunds: {
    id: string;
    kind: string;
    status: string;
    updatedAt: string;
    approvedMinor: number | null;
    paidAt: string | null;
  }[];
  disputes: { id: string; status: string; createdAt: string; resolvedAt: string | null }[];
};

/** Permanent counter signs, separate from rotating team invitations. */
export type SignStatus = "not_ordered" | "requested" | "printing" | "installed";

export type ShopCode = {
  code: string;
  url: string;
  shopId: string;
  shopName: string;
  paused: boolean;
  version: number;
  signStatus: SignStatus;
  stats: { scansThisWeek: number; orders: number; newUsers: number };
};

export type StaffShopCode = ShopCode & {
  targetShopId: string | null;
  targetShopName: string | null;
};

export type ShopCodeChanges = Partial<Pick<StaffShopCode, "paused" | "signStatus">> & { targetShopId?: string };

// PAPER_PRICES_API.md. Staff receive only the service switches.
export type PaperServices = { documents: boolean; plans: boolean; scanCopy: boolean };
export type PrintService = "documents" | "plans";
export type PrinterWidth = 24 | 36 | 42;
export type ScannerWidth = 297 | 610 | 914;
export type PlanPaper = "whiteprint" | "blue_ink" | "blue_paper";
export type PaperRates = Record<string, Record<string, number | null>>;
export type PaperPricing = PaperRates | { plans: Partial<Record<PlanPaper, PaperRates>> };
export type PaperListing = {
  itemId: string;
  supplierServiceId: string;
  name: string;
  productType: PrintService;
  reviewStatus: string;
  editable: boolean;
  table: boolean;
  expressPricing: PaperPricing | null;
  approvedExpressPricing: PaperPricing | null;
  conversionPrices?: PaperRates;
  readOnlySizes?: Record<string, string>;
  readOnlyReason?: string;
};
export type PaperScanner = {
  supplierServiceId: string;
  enabled: boolean;
  // Existing scanner measurements may be narrower than the editable presets.
  maxScanWidthMm: number | null;
  scanFeesMinor: Record<string, number>;
};
export type PaperSettings = {
  canEdit: true;
  sizes: Record<PrintService, Record<string, boolean>>;
  twoSided: boolean;
  trueScale: boolean;
  printerWidthInches: PrinterWidth | null;
  needsPrinterWidth: boolean;
  listings: PaperListing[];
  scanners: PaperScanner[];
  minimumScanFeeMinor: number;
};
export type PaperPrices = {
  shopId: string;
  version: string;
  services: PaperServices;
} & ({ canEdit: false } | PaperSettings);

export type PaperChanges = {
  services?: Partial<PaperServices>;
  twoSided?: boolean;
  trueScale?: boolean;
  printerWidthInches?: PrinterWidth;
  sizes?: Partial<PaperSettings["sizes"]>;
  listings?: { itemId: string; expressPricing: PaperPricing }[];
  scanners?: {
    supplierServiceId: string;
    enabled?: boolean;
    maxScanWidthMm?: ScannerWidth;
    scanFeesMinor?: Record<string, number | null>;
  }[];
};

export type ShopSetupStep = "hours" | "prices" | "payoutQr" | "photo";
export type ShopSetup = {
  shopId: string;
  steps: { key: ShopSetupStep; done: boolean }[];
  completed: number;
  total: number;
  current: ShopSetupStep | null;
  currentNumber: number | null;
  complete: boolean;
  snoozedUntil: string | null;
  jobWaiting: boolean;
  show: boolean;
};

export type ShopPhotoSlot = "front" | "inside" | "work";
export type ShopPhoto = {
  slot: ShopPhotoSlot;
  fileId: string;
  status: "pending" | "approved" | "rejected";
  reason: string | null;
  submittedAt: string;
  downloadUrl: string | null;
  downloadUrlExpiresAt: string | null;
};
export type ShopAlbum = {
  shopId: string;
  version: number;
  photos: ShopPhoto[];
};
export type PendingShopPhoto = ShopPhoto & {
  status: "pending";
  shopId: string;
  shopName: string;
  version: number;
};
