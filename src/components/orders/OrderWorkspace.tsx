"use client";

import { PackingPhotos } from "@/components/orders/PackingPhotos";
import { ReceiptScanPanel } from "@/components/orders/ReceiptScan";
import { SpecialInstructionsPanel } from "@/components/orders/SpecialInstructions";
import {
  changePaymentAwaitingStaff,
  changeRequestsOf,
  instructionsRowSummary,
  instructionsRowVisible,
} from "@/lib/order-changes";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  BellRing,
  ChevronDown,
  ChevronLeft,
  CircleCheck,
  CircleDot,
  Lock,
  MapPin,
  MessageSquareText,
  MessagesSquare,
  ScrollText,
  ShieldAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import {
  STAGES,
  isCancelled,
  stageSummary,
  stepsFor,
  type StepStatus,
  type WorkspaceStep,
} from "@/app/ops/_lib/pipeline";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import {
  CorrectProductionDialog,
  type ForcedStepInput,
} from "@/components/orders/CorrectProductionDialog";
import { CancelOrderDialog } from "@/components/orders/CancelOrderDialog";
import { FinishedReviewPanel } from "@/components/handover/FinishedReviewPanel";
import { HandoverTimeline } from "@/components/handover/HandoverTimeline";
import { CounterCheck } from "@/components/orders/CounterCheck";
import { DeliveryPinPanel } from "@/components/orders/DeliveryPin";
import {
  DeadlinePanel,
  ShopAcceptancePanel,
  deadlineRowSummary,
  shopRowSummary,
  shopRowTone,
  shopRowVisible,
} from "@/components/orders/ShopChanges";
import { useFileDeletionAccess } from "@/components/files/FileDeletionAccess";
import { OrderFileDeletions } from "@/components/files/OrderFileDeletions";
import { EvidenceStrip } from "@/components/orders/EvidencePreview";
import {
  DesignLinkLead,
  DesignLinkList,
  OrderArtwork,
} from "@/components/orders/DesignLinks";
import { ArtworkAttachments } from "@/components/orders/ArtworkAttachments";
import { ArtworkGuidanceRecord } from "@/components/orders/ArtworkGuidanceRecord";
import { PrintLayoutRecord } from "@/components/orders/PrintLayoutRecord";
import { ProductSelectionRecord } from "@/components/orders/ProductSelectionRecord";
import { CoverSpineRecord } from "@/components/orders/CoverSpineRecord";
import { ExactColoursRecord } from "@/components/orders/ExactColours";
import { ColourPricingRecord } from "@/components/orders/ColourPricingRecord";
import { BasketPanel } from "@/components/orders/BasketPanel";
import { ShopHeading } from "@/components/orders/ShopHeading";
import { BasketPayment } from "@/components/orders/BasketPayment";
import { OrderMoneyLines } from "@/components/orders/OrderMoneyLines";
import { PaymentDecision } from "@/components/orders/PaymentDecision";
import { ApprovalProofPanel } from "@/components/orders/ApprovalProof";
import { OrderChatThread } from "@/components/client-shop-chat/OrderChatThread";
import {
  approvalRowSummary,
  approvalRowTone,
  approvalRowVisible,
} from "@/lib/approval-proof";
import { chatRowSummary, isFlagged } from "@/lib/client-shop-chat";
import { ShopModeChip } from "@/components/orders/ShopModeChip";
import {
  BatchStandard,
  SampleDecisionPanel,
  SampleTagChip,
  sampleRowSummary,
  sampleRowTone,
} from "@/components/orders/SampleFirst";
import { sampleTagOf } from "@/lib/sample-first";
import { basketPaymentUnavailable, groupName } from "@/lib/baskets";
import { TestOrderChip } from "@/components/orders/TestOrders";
import { isTestOrder } from "@/lib/review-data";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { isExpressOrder } from "@/lib/express";
import { ProgressGallery, WaitingForPhoto } from "@/components/orders/ProductionProgress";
import { ResolveEscalationDialog } from "@/components/orders/ResolveEscalationDialog";
import {
  RiderLocationPanel,
  riderLocationNeedsContact,
  riderLocationSummary,
  useOrderRiderTracking,
  type OrderRiderTracking,
} from "@/components/orders/RiderLocation";
import { PayoutMilestones } from "@/components/orders/PayoutMilestones";
import {
  ReleaseMilestoneDialog,
  type ReleaseDecision,
  type ReleaseTarget,
} from "@/components/orders/ReleaseMilestoneDialog";
import { Timeline } from "@/components/orders/Timeline";
import { OrderActions } from "@/components/orders/OrderActions";
import { PaymentStatus } from "@/components/order-controls/PaymentStatus";
import { ProblemReportPanel } from "@/components/problem-reports/ProblemReportPanel";
import { FileRefundDialog, type FiledRequest } from "@/components/refunds/dialogs";
import {
  ProhibitedItemDialog,
  ProhibitedItemPanel,
  type ProhibitedItemMode,
} from "@/components/orders/ProhibitedItem";
import { toast } from "@/components/ui/toast";
import { prohibitedItemCancelled, prohibitedItemHold } from "@/lib/prohibited-item";
import {
  Accordion,
  AccordionContent,
  AccordionHeader,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonDetail } from "@/components/ui/loading";
import { StatusChip } from "@/components/ui/StatusChip";
import { installmentsAwaitingConfirmation } from "@/lib/api/constraints";
import { deliveryReminderOf } from "@/lib/api/sharing-reminders";
import { counterRow, counterStep } from "@/lib/counter-check";
import { deliveryEvidenceItems, packagePhotoEvidence } from "@/lib/evidence";
import { isCollectedCounterPickup, isExpressCounterPickup } from "@/lib/express-shop";
import {
  pinPaymentAwaitingOperations,
  pinPaymentCollectedMinor,
  pinReceiverLine,
  pinRowSummary,
  presentPinConfirmation,
} from "@/lib/delivery-pin";
import { showsAttachmentList } from "@/lib/artwork-attachments";
import { artworkSource, orderDesignLinks } from "@/lib/design-links";
import { QaChecklistRecord } from "./QaChecklist";
import { QualityReview } from "./QualityReview";
import {
  fileCheckOf,
  fileCheckReviewSlot,
  fileCheckWaitLine,
  qaChecksFor,
  qaChecklistPayload,
  canDecideFileCheck,
} from "@/lib/file-check";
import {
  canCancelUnpaidOrder,
  cancelOrderRefusal,
  cancelledReceiptPolicy,
  paymentDecisionErrorMessage,
  receiptDecisionGuidance,
  unpaidCancelCopy,
  type CancelRefusalAction,
} from "@/lib/order-cancel";
import { useTestOperations } from "@/lib/auth/test-operations";
import { manilaWhenFrom } from "@/lib/operating-hours";
import {
  confirmBasketPayment,
  confirmPayment,
  fileRefundRequest,
  getBasket,
  getOrder,
  getUser,
  isApiError,
  listAudit,
  listEscalations,
  listIssues,
  listOrderRefunds,
  listShopFailures,
  newIdempotencyKey,
  promisePhysicalInvoice,
  rejectBasketPayment,
  rejectPayment,
  releaseMilestoneWithReceipt,
  resolveEscalation,
  transitionOrder,
  reviewFinishedProducts,
  uploadRefundEvidence,
} from "@/lib/api/client";
import type {
  Basket,
  ClientShopChatRead,
  Escalation,
  Issue,
  Order,
  PaymentInstallment,
  PayoutMilestone,
  RefundRequest,
  Role,
  ShopFailureEvent,
} from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useLegalInboxReload } from "@/lib/live/useLegalInboxReload";
import {
  receiptScanOf,
  receiptScanRowState,
  receiptScanRowVisible,
  receiptScanSummary,
  type ReceiptScanRowState,
} from "@/lib/receipt-scan";
import { formatDateTime, formatPhp } from "@/lib/format";
import { issueIsOpen, problemRowSummary } from "@/lib/problem-reports";
import {
  DESK_WINDOW_LABEL,
  deskInstant,
  deskTimes,
  isGridgoDeskInstant,
  upcomingDeskDates,
} from "@/lib/physicalInvoiceDesk";
import { milestoneName, presentOrderState } from "@/lib/order-state";
import { shopProofStages } from "@/lib/payout-plan";
import { proofCountLabel, shopProofFileIds, stageProofIds } from "@/lib/payout-proofs";
import { paymentPlanLabel, paymentProgress } from "@/lib/payments";
import {
  payoutProgress,
  payoutSummary,
  releasableMilestones,
} from "@/lib/payouts";
import {
  PRODUCTION_OVERRIDE_ACTION,
  PRODUCTION_PHOTO_COPY,
  canCorrectProduction,
  canAddProgressPhoto,
  productionCorrections,
  productionPhotoMissing,
  staffCorrections,
  productionProgressOf,
  progressPhotos,
  progressReached,
  type ProductionCorrection,
} from "@/lib/production-progress";
import {
  allLinesHaveProductSelection,
  orderSelectionSummary,
} from "@/lib/product-selection";
import { describeQuantity } from "@/lib/quantity";
import {
  FORCED_BY_GRIDGO,
  awaitingFinishedReview,
  checksAForceSkips,
  currentSubmission,
  finishedReviewStatus,
  forcedByGridgo,
  forcedReasonCodes,
  forcedReasonLabel,
  forcedSummary,
  handoverFlowOf,
  handoverVisible,
  latestReview,
  ridersPack,
  sentBackAttempts,
  skippedCheckLabel,
} from "@/lib/shop-handover";
import {
  presentRefundState,
  presentRefundStatus,
  refundIsActive,
  refundKindLabel,
} from "@/lib/refunds";
import {
  failuresForOrder,
  recoveryHoldsWork,
  recoveryNeedsOperations,
  rescheduleNeedsOperations,
} from "@/lib/shop-changes";
import { startedByOperations } from "@/lib/shop-move";
import { cn } from "@/lib/utils";
import {
  OrderAuditPanel,
  orderAuditSummary,
  useOrderAudit,
} from "@/components/audit/OrderAuditPanel";
import { auditActorIdsToResolve } from "@/lib/audit";

type Props = {
  /** Parent queue the back link returns to. Super Admin has no orders rail. */
  queueHref: string;
  queueLabel?: string;
  /** Where the payout desk lives for this account, when it has one. */
  payoutsHref?: string;
  /** Active portal role; defaults from `queueHref` (`/admin` → `super_admin`, else `ops_admin`). */
  role?: Role;
  /**
   * The destructive control at the end of the working column. Only the Super
   * Admin route passes one, so Operations never mounts it.
   */
  dangerAction?: (order: Order) => React.ReactNode;
};

/** The workspace's sections, in the order the work happens. */
type SectionId =
  | "approval"
  | "sample"
  | "payment"
  | "qa"
  | "production"
  | "instructions"
  | "shop"
  | "deadline"
  | "handover"
  | "receipt-scan"
  | "delivery-pin"
  | "counter"
  | "delivery"
  | "rider-location"
  | "payout"
  | "problem"
  | "refund"
  | "physical-invoice"
  | "chat"
  | "history"
  | "audit";

/**
 * One order, as a sequence of steps with everything about it beside them.
 *
 * Every step is a row of one accordion. A closed row still says what happened
 * there — "Paid in full", "Delivered Sep 15, photo on file" — so the page is
 * read top to bottom as a record, and opened only where the evidence or the
 * decision lives. The rows that need Operations open themselves.
 *
 * After the four production steps comes the supplier's payout: the shares of
 * the shop's price its payout plan has, in the API's order. The pictures that
 * justify those shares live on Production and Delivery; the payout row keeps
 * the wallet receipt and the release.
 *
 * On the right, the whole specification, always visible and never behind a
 * tab, because the one thing a quality check needs is to read the spec and
 * tick the boxes at the same time. Below that desktop width the same
 * specification is the order file: collapsed, and above Payment, so a phone
 * opens on the steps.
 *
 * Operations and Super Admin mount the same workspace so an inbox slip opens
 * a screen that account is allowed to use.
 */
export function OrderWorkspace({
  queueHref,
  queueLabel = "Back to queue",
  payoutsHref,
  role,
  dangerAction,
}: Props) {
  const { id: orderId } = useParams<{ id: string }>();

  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const rejectErrorRef = useRef<string | null>(null);
  const [cancellingUnpaid, setCancellingUnpaid] = useState(false);
  const [cancelError, setCancelError] = useState<unknown>(null);
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<SectionId[]>([]);
  const needed = useRef<SectionId[]>([]);
  const [release, setRelease] = useState<ReleaseTarget | null>(null);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [escalationsError, setEscalationsError] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [resolveId, setResolveId] = useState<string | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [refunds, setRefunds] = useState<RefundRequest[] | null>(null);
  /** The client's problem reports; null when they could not be read. */
  const [issues, setIssues] = useState<Issue[] | null>([]);
  /** The client–shop conversation, once its row has been opened and read. */
  const [chatRead, setChatRead] = useState<ClientShopChatRead | null>(null);
  /** The multi-shop basket this order is one group of; null for a single-shop order. */
  const [basket, setBasket] = useState<Basket | null>(null);
  const [basketError, setBasketError] = useState<string | null>(null);
  const [failures, setFailures] = useState<ShopFailureEvent[] | null>(null);
  const [failuresError, setFailuresError] = useState<string | null>(null);
  const [corrections, setCorrections] = useState<ProductionCorrection[]>([]);
  const [correcting, setCorrecting] = useState(false);
  const [correctError, setCorrectError] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  const [prohibited, setProhibited] = useState<ProhibitedItemMode | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileKey = useRef<{ signature: string; key: string } | null>(null);
  // The mount point says which tree this is; links stay inside it.
  const tree = queueHref.startsWith("/admin") ? "admin" : "ops";
  const activeRole: Role = role ?? (tree === "admin" ? "super_admin" : "ops_admin");
  const testOperations = useTestOperations();
  // Below the two-column breakpoint the order file stacks above the steps.
  const phone = usePhoneLayout();
  // Read the first time the Audit row opens, never on every refresh.
  const audit = useOrderAudit(orderId, open.includes("audit"));

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        // The attempt history is its own read: if it fails, the order and its
        // latest counter check still show, with a line saying so.
        const [next, history, orderRefunds, overrides, orderIssues] = await Promise.all([
          getOrder(orderId),
          listEscalations({ orderId }).then(
            (list) => ({ list, error: null }),
            () => ({
              list: null,
              error:
                "Earlier counter attempts could not be loaded. Refresh the order to try again.",
            }),
          ),
          // Best effort: the refund row says so when it could not be read.
          listOrderRefunds(orderId).catch(() => null),
          // Best effort: staff corrections of the production step, from the
          // audit log that records them. Without it the step still shows.
          listAudit({ orderId, action: PRODUCTION_OVERRIDE_ACTION }).catch(() => null),
          // Best effort: the problem row says so when it could not be read.
          listIssues({ orderId }).catch(() => null),
        ]);
        // A shop's timeouts, declines and cancellations are their own read,
        // made only when the order has been through a recovery. Best effort:
        // the row says so when they could not be read.
        if (next.shopRecovery) {
          try {
            setFailures(failuresForOrder(await listShopFailures(), orderId));
            setFailuresError(null);
          } catch {
            setFailuresError(
              "The shop dropouts on this order could not be loaded. Refresh the order to try again.",
            );
          }
        } else {
          setFailures(null);
          setFailuresError(null);
        }
        // One group of a multi-shop basket: its payment, siblings and combined
        // receipt live on the basket. Best effort; the payment step says so
        // and offers no action when it could not be read.
        if (next.basketId) {
          try {
            setBasket(await getBasket(next.basketId));
            setBasketError(null);
          } catch {
            setBasketError(
              "That payment could not be loaded, so it cannot be confirmed from here. Refresh the order to try again.",
            );
          }
        } else {
          setBasket(null);
          setBasketError(null);
        }
        setRefunds(orderRefunds);
        setIssues(orderIssues);
        setCorrections(productionCorrections(overrides, orderId));
        setOrder(next);
        if (history.list) setEscalations(history.list);
        setEscalationsError(history.error);
      } catch (err) {
        setOrder(null);
        setError(opsErrorMessage(err, "That order could not be loaded."));
      } finally {
        setLoading(false);
      }
    }, [orderId]),
  );

  useLiveReload(["orders", "jobs", "payouts"], load, { matchId: orderId });
  // A shop's new receipt scan also arrives as a staff notice; the order ping
  // usually lands first, and the shared flight keeps it to one read.
  useLegalInboxReload("supplier_invoice_scanned", load);

  // A file deleted early from any row: re-read the order, so a progress photo
  // leaves the gallery and every row reflects what the API now holds.
  const { version: fileDeletions } = useFileDeletionAccess();
  useEffect(() => {
    if (fileDeletions > 0) void load();
  }, [fileDeletions, load]);

  useEffect(() => {
    rejectErrorRef.current = null;
    setRejectError(null);
    setCancellingUnpaid(false);
    setCancelError(null);
    void load();
  }, [load]);

  // Open a row the moment it needs a decision -- on first load, and again when
  // a live refresh moves the order on to its next step -- and never close one:
  // a refresh must not shut what someone is reading, and a row they closed
  // themselves stays closed until it has something new to say.
  useEffect(() => {
    if (!order) return;
    const next = defaultOpenSections(order);
    const fresh = next.filter((id) => !needed.current.includes(id));
    needed.current = next;
    if (fresh.length > 0) {
      setOpen((current) => [...current, ...fresh.filter((id) => !current.includes(id))]);
    }
  }, [order]);

  // An open problem report waits on Operations: its row opens once, like the
  // other rows that need a decision, and stays as the reader leaves it.
  const problemOpen = Boolean(issues?.some(issueIsOpen));
  useEffect(() => {
    if (!problemOpen) return;
    setOpen((current) => (current.includes("problem") ? current : [...current, "problem"]));
  }, [problemOpen]);

  // The held payments desk also links to resolved reports. Their accordion
  // stays closed on ordinary workspace visits.
  const hasReports = !!issues?.length;
  useEffect(() => {
    if (!hasReports || window.location.hash !== "#problem") return;
    setOpen((current) => (current.includes("problem") ? current : [...current, "problem"]));
    document.getElementById("problem")?.scrollIntoView?.({ block: "center" });
  }, [hasReports, orderId]);

  const steps = useMemo(() => (order ? stepsFor(order) : []), [order]);

  // The rider's location while they have the order, re-read on its own clock
  // because no push arrives for a GPS fix.
  const riderTracking = useOrderRiderTracking(order);
  const riderNeedsContact = riderLocationNeedsContact(riderTracking);
  // A rider who has gone quiet is a decision for Operations: open the row
  // when that starts, and leave it to the reader after.
  useEffect(() => {
    if (!riderNeedsContact) return;
    setOpen((current) =>
      current.includes("rider-location") ? current : [...current, "rider-location"],
    );
  }, [riderNeedsContact]);

  // Who counted and who answered, by name. Best effort: a missing person
  // reads "the rider", never a raw id.
  const people = useMemo(() => {
    const ids = new Set<string>();
    if (order?.fileCheck?.reviewedBy) ids.add(order.fileCheck.reviewedBy);
    if (order?.pickupChecklist?.completedBy) ids.add(order.pickupChecklist.completedBy);
    for (const escalation of escalations) {
      if (escalation.riderId) ids.add(escalation.riderId);
      if (escalation.resolvedBy) ids.add(escalation.resolvedBy);
    }
    for (const correction of staffCorrections(order?.forcedSteps, corrections)) {
      if (correction.actorId) ids.add(correction.actorId);
    }
    // Who recorded and approved a problem report's findings.
    for (const issue of issues ?? []) {
      for (const decision of issue.faultDecisionHistory ?? []) {
        if (decision.recordedBy) ids.add(decision.recordedBy);
        if (decision.approvedBy) ids.add(decision.approvedBy);
      }
    }
    // Who decided the shop's finished work.
    if (order?.shopHandover?.review?.by) ids.add(order.shopHandover.review.by);
    for (const attempt of order?.shopHandover?.attempts ?? []) {
      if (attempt.review?.by) ids.add(attempt.review.by);
    }
    // Audit rows whose snapshot carried only an ID or email/sign-in name.
    for (const actorId of auditActorIdsToResolve(audit.entries ?? [])) {
      ids.add(actorId);
    }
    // Shops named in the acceptance, recovery and deadline rows.
    if (order?.shopAcceptance?.supplierId) ids.add(order.shopAcceptance.supplierId);
    if (order?.shopRecovery?.originalSupplierId)
      ids.add(order.shopRecovery.originalSupplierId);
    if (order?.shopRecovery?.proposal?.supplierId)
      ids.add(order.shopRecovery.proposal.supplierId);
    for (const option of order?.shopRecovery?.proposal?.alternatives ?? []) {
      if (option.supplierId) ids.add(option.supplierId);
    }
    for (const move of order?.shopMoves ?? []) {
      if (move.fromSupplierId) ids.add(move.fromSupplierId);
      if (move.toSupplierId) ids.add(move.toSupplierId);
    }
    if (order?.rescheduleRequest?.supplierId) ids.add(order.rescheduleRequest.supplierId);
    for (const event of failures ?? []) if (event.supplierId) ids.add(event.supplierId);
    // Who verified a delivery-pin payment.
    const pinPayer = order?.deliveryPin?.change?.payment?.confirmedBy;
    if (pinPayer) ids.add(pinPayer);
    // The shop that ticked the notes, each change's shop and who verified its payment.
    const ticked = order?.specialInstructionsAcknowledgement?.supplierId;
    if (ticked) ids.add(ticked);
    for (const change of order?.changeRequests ?? []) {
      if (change.supplierId) ids.add(change.supplierId);
      if (change.payment?.confirmedBy) ids.add(change.payment.confirmedBy);
    }
    // This order's shop, and each group's shop and rider, for the basket panel.
    if (order?.supplierId) ids.add(order.supplierId);
    for (const group of basket?.groups ?? []) {
      if (group.order.riderId) ids.add(group.order.riderId);
      if (group.order.supplierId) ids.add(group.order.supplierId);
    }
    return [...ids].sort().join(",");
  }, [order, escalations, corrections, failures, basket, issues, audit.entries]);

  // Ids already asked for. The `people` key grows while lookups are still out
  // (the audit rows arrive after the order), so an id in flight is never
  // asked for twice and its answer is kept whenever it lands.
  const requestedNames = useRef(new Set<string>());
  useEffect(() => {
    const missing = people
      .split(",")
      .filter((id) => id && !(id in names) && !requestedNames.current.has(id));
    if (!missing.length) return;
    for (const id of missing) requestedNames.current.add(id);
    void Promise.all(
      missing.map((id) =>
        getUser(id).then(
          // A shop reads by its shop name; everyone else by their own.
          // A record that is not a user stays unresolved.
          (user) => [id, user?.supplierName || user?.name || ""] as const,
          () => [id, ""] as const,
        ),
      ),
    ).then((found) => {
      setNames((current) => ({ ...current, ...Object.fromEntries(found) }));
    });
    // `names` is read, not watched: a lookup is made once per id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people]);

  const promoteRejectError = useCallback(() => {
    if (!rejectErrorRef.current) return;
    setActionError(rejectErrorRef.current);
    rejectErrorRef.current = null;
    setRejectError(null);
  }, []);

  async function run(
    label: string,
    action: () => Promise<Order>,
    onError?: (message: string) => void,
    options?: {
      reloadOnError?: boolean;
      formatError?: (err: unknown, fallback: string) => string;
      onSuccess?: (next: Order) => void;
    },
  ): Promise<boolean> {
    setActing(label);
    setActionError(null);
    rejectErrorRef.current = null;
    setRejectError(null);
    try {
      const next = await action();
      setOrder(next);
      setNote("");
      setChecked({});
      options?.onSuccess?.(next);
      return true;
    } catch (err) {
      const fallback = "That did not go through. Refresh the order and try again.";
      const message = options?.formatError
        ? options.formatError(err, fallback)
        : opsErrorMessage(err, fallback);
      if (onError) onError(message);
      else setActionError(message);
      if (
        options?.reloadOnError &&
        (!isApiError(err) || err.code !== "payment_rejection_reason_required")
      ) {
        void load();
      }
      return false;
    } finally {
      setActing(null);
    }
  }

  /** Confirm or reject the one transfer of a multi-shop basket, for every group. */
  async function decideBasketPayment(
    label: string,
    action: (basketId: string) => Promise<Basket>,
    onError?: (message: string) => void,
  ): Promise<boolean> {
    if (!order?.basketId) return false;
    const basketId = order.basketId;
    setActing(label);
    setActionError(null);
    rejectErrorRef.current = null;
    setRejectError(null);
    try {
      setBasket(await action(basketId));
      setNote("");
      await load();
      return true;
    } catch (err) {
      const message = paymentDecisionErrorMessage(
        err,
        "That did not go through. Refresh the order and try again.",
      );
      if (onError) onError(message);
      else setActionError(message);
      if (!isApiError(err) || err.code !== "payment_rejection_reason_required") {
        void load();
      }
      return false;
    } finally {
      setActing(null);
    }
  }

  const cancelRefusal = useMemo(
    () =>
      cancelError && order
        ? cancelOrderRefusal(cancelError, {
            order,
            basket,
            tree,
            hasShopRow: shopRowVisible(order),
            hasDeadlineRow: Boolean(order.rescheduleRequest),
          })
        : null,
    [cancelError, order, basket, tree],
  );

  /** Staff cancel before payment (`POST /orders/:id/transition` `{ state: "cancelled", reason }`). */
  async function cancelUnpaidOrder(reason: string) {
    if (!order) return;
    setActing("cancel-unpaid");
    setActionError(null);
    setCancelError(null);
    try {
      const next = await transitionOrder(order.id, "cancelled", { reason });
      setCancellingUnpaid(false);
      setCancelError(null);
      setOrder(next);
      await load();
    } catch (err) {
      const refusal = cancelOrderRefusal(err, {
        order,
        basket,
        tree,
        hasShopRow: shopRowVisible(order),
        hasDeadlineRow: Boolean(order.rescheduleRequest),
      });
      setCancelError(err);
      if (refusal.reload) void load();
    } finally {
      setActing(null);
    }
  }

  function resolveCancelAction(action: CancelRefusalAction) {
    setCancellingUnpaid(false);
    setCancelError(null);
    if (action.section) {
      const targetSection = action.section;
      setOpen((current) =>
        current.includes(targetSection) ? current : [...current, targetSection],
      );
      if (typeof document !== "undefined") {
        document.getElementById(targetSection)?.scrollIntoView?.({ block: "nearest" });
      }
    }
  }

  async function correctProduction({ reasonCode, reason }: ForcedStepInput) {
    if (!order) return;
    setActing("correct-production");
    setCorrectError(null);
    try {
      // The code and note are the forced-step record and the audit; the note
      // also carries it into the history Operations and the shop read. The
      // client's history never shows it, only "Forced by GRIDGO".
      await transitionOrder(order.id, "ready_for_dispatch", {
        reasonCode,
        reason,
        note: reason,
      });
      setCorrecting(false);
      await load();
    } catch (err) {
      setCorrectError(
        opsErrorMessage(
          err,
          "The job could not be moved on. Refresh the order and try again.",
        ),
      );
    } finally {
      setActing(null);
    }
  }

  /** GRIDGO's answer to the shop's finished, unpacked work. */
  async function reviewFinished(decision: "approved" | "rejected", note?: string) {
    if (!order) return;
    setActing("finished-review");
    setReviewError(null);
    try {
      setOrder(
        await reviewFinishedProducts(
          order.id,
          decision === "approved" ? { decision } : { decision, note: note ?? "" },
        ),
      );
      await load();
    } catch (err) {
      setReviewError(
        opsErrorMessage(err, "That decision did not go through. Refresh the order and try again."),
      );
    } finally {
      setActing(null);
    }
  }

  async function sendInstruction(instruction: string) {
    if (!resolveId) return;
    setActing("resolve-escalation");
    setResolveError(null);
    try {
      await resolveEscalation(resolveId, { resolution: instruction });
      setResolveId(null);
      await load();
    } catch (err) {
      setResolveError(
        opsErrorMessage(err, "Could not send that instruction. Try again."),
      );
    } finally {
      setActing(null);
    }
  }

  async function confirmRelease(decision: ReleaseDecision) {
    if (!release || !order) return;
    const code = release.milestone.code;
    setActing(`release-${code}`);
    setReleaseError(null);
    try {
      const result = await releaseMilestoneWithReceipt(order.id, code, decision);
      setOrder(result.order);
      setRelease(null);
    } catch (err) {
      setReleaseError(opsErrorMessage(err, "Could not release that share. Try again."));
    } finally {
      setActing(null);
    }
  }

  async function fileRefund(request: FiledRequest) {
    if (!order) return;
    setActing("file-refund");
    setFileError(null);
    try {
      const evidenceFileIds = request.evidence
        ? [(await uploadRefundEvidence(request.evidence)).fileId]
        : [];
      const body = { kind: request.kind, reason: request.reason, evidenceFileIds };
      const signature = JSON.stringify(body);
      if (fileKey.current?.signature !== signature) {
        fileKey.current = { signature, key: newIdempotencyKey() };
      }
      await fileRefundRequest(order.id, body, fileKey.current.key);
      fileKey.current = null;
      setFiling(false);
      await load();
    } catch (err) {
      setFileError(
        opsErrorMessage(err, "The refund request could not be filed. Try again."),
      );
    } finally {
      setActing(null);
    }
  }

  if (loading && !order) return <SkeletonDetail label="Loading this order…" />;
  if (error || !order) {
    return (
      <ErrorState
        body={error ?? "That order could not be found."}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }

  const status = presentOrderState(order.state, order);
  const busy = acting !== null;
  const hasPayout = Boolean(order.payoutMilestones?.length);
  const releasing = acting?.startsWith("release-")
    ? acting.slice("release-".length)
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={queueHref}
            className="text-caption text-text-muted inline-flex items-center gap-1 hover:text-text-secondary"
          >
            <ChevronLeft size={14} strokeWidth={2} aria-hidden />
            {queueLabel}
          </Link>
          <h1 className="text-h2 text-text-primary m-0 mt-1 truncate">
            {order.title || "Untitled order"}
          </h1>
          {!order.basketId ? (
            <div className="mt-1">
              <ShopHeading order={order} names={names} tree={tree} />
            </div>
          ) : null}
          {order.basketId ||
          isExpressOrder(order) ||
          isTestOrder(order) ||
          sampleTagOf(order) ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {order.basketId ? (
                <ShopModeChip
                  mode={{ kind: "multi", shops: Math.max(2, basket?.groups.length ?? 2) }}
                />
              ) : null}
              {isExpressOrder(order) ? <ExpressChip /> : null}
              <SampleTagChip order={order} />
              <TestOrderChip order={order} />
              {order.basketId && order.groupLabel ? (
                <span className="text-caption text-text-secondary">
                  This is {groupName(order.groupLabel, order)}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {forcedByGridgo(order) ? (
            <StatusChip tone="warning" icon="triangle-alert" label={FORCED_BY_GRIDGO} />
          ) : null}
          <StatusChip tone={status.tone} label={status.label} icon={status.icon} />
        </div>
      </div>

      {isCancelled(order) ? (
        <div
          className="gg-card p-3"
          style={{ borderColor: "var(--color-error)" }}
          role="status"
        >
          <p
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-medium)" }}
          >
            Cancelled {formatDateTime(order.cancelledAt)}
          </p>
          <p className="text-body text-text-secondary m-0 mt-1">
            {order.cancellationReason}
          </p>
          <p className="text-caption text-text-muted m-0 mt-2">
            Any refund is a manual transfer. This record does not move money.
          </p>
        </div>
      ) : null}

      {order.heldPayment ? (
        <div className="gg-card flex flex-wrap items-center gap-3 p-3">
          <span className="text-body">Client payment</span>
          <PaymentStatus payment={order.heldPayment} />
          <span className="text-caption text-text-secondary">Shop payouts are checked separately.</span>
        </div>
      ) : null}

      {order.refundHold ? <RefundHoldBanner refunds={refunds} tree={tree} /> : null}

      {basket ? (
        <BasketPanel basket={basket} orderId={order.id} tree={tree} names={names} />
      ) : null}

      {/*
        Steps take the width they need and the rail is fixed, because the rail's
        job is to be read at a glance while the left side is being worked.
        On a phone the same rail is one collapsed order file above Payment.
      */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {phone ? (
          <OrderFile order={order} basket={basket} payoutsHref={payoutsHref} />
        ) : null}
        <div className="flex flex-col gap-3">
          <Accordion
            multiple
            value={open}
            onValueChange={(value) => setOpen(value as SectionId[])}
            className="gg-card-flush"
          >
            {/*
              What the client approved at checkout (or for a sample): the
              frozen record that defines a correct print in a dispute.
            */}
            {approvalRowVisible(order.approvalProof, order) && order.approvalProof ? (
              <SectionRow
                id="approval"
                heading="Client approval"
                summary={approvalRowSummary(order.approvalProof)}
                marker={APPROVAL_MARKER[approvalRowTone(order.approvalProof)]}
              >
                <ApprovalProofPanel orderId={order.id} />
              </SectionRow>
            ) : null}
            {sampleTagOf(order) ? (
              <SectionRow
                id="sample"
                heading={sampleTagOf(order) === "batch" ? "Batch from sample" : "Sample"}
                summary={sampleRowSummary(order)}
                marker={APPROVAL_MARKER[sampleRowTone(order)]}
              >
                <SampleDecisionPanel order={order} tree={tree} />
              </SectionRow>
            ) : null}
            {steps.map((step) => (
              <Fragment key={step.id}>
                <StepRow
                  step={step}
                  order={order}
                  note={note}
                  onNote={setNote}
                  checked={checked}
                  onCheck={setChecked}
                  acting={acting}
                  role={activeRole}
                  testOperations={testOperations}
                  rejectError={rejectError}
                  onRejectOpen={() => {
                    rejectErrorRef.current = null;
                    setRejectError(null);
                  }}
                  onRejectForceClosed={promoteRejectError}
                  onConfirmPayment={(installment) => {
                    const wasCancelled = order.state === "cancelled";
                    void run(
                      `confirm-${installment}`,
                      () => confirmPayment(order.id, installment),
                      undefined,
                      {
                        reloadOnError: true,
                        formatError: paymentDecisionErrorMessage,
                        onSuccess: () => {
                          if (wasCancelled) {
                            setOpen((current) =>
                              current.includes("refund") ? current : [...current, "refund"],
                            );
                          }
                        },
                      },
                    );
                  }}
                  onRejectPayment={(installment, reason) =>
                    run(
                      `reject-${installment}`,
                      () => rejectPayment(order.id, installment, { reason }),
                      (message) => {
                        rejectErrorRef.current = message;
                        setRejectError(message);
                      },
                      {
                        reloadOnError: true,
                        formatError: paymentDecisionErrorMessage,
                      },
                    )
                  }
                  basket={basket}
                  basketError={basketError}
                  tree={tree}
                  onConfirmBasket={() =>
                    void decideBasketPayment("confirm-basket", confirmBasketPayment)
                  }
                  onRejectBasket={(reason) =>
                    decideBasketPayment(
                      "reject-basket",
                      (id) => rejectBasketPayment(id, { reason }),
                      (message) => {
                        rejectErrorRef.current = message;
                        setRejectError(message);
                      },
                    )
                  }
                  onOpenCancelUnpaid={() => {
                    setCancelError(null);
                    setCancellingUnpaid(true);
                  }}
                  onApprove={() =>
                    run("approve", () =>
                      transitionOrder(order.id, "supplier_assigned", {
                        note,
                        qaChecklist: qaChecklistPayload(checked),
                      }),
                    )
                  }
                  onCorrection={() =>
                    run("correction", () =>
                      transitionOrder(order.id, "client_correction", {
                        note,
                        qaChecklist: qaChecklistPayload(checked),
                      }),
                    )
                  }
                  onRequestFile={() =>
                    run("request-file", () =>
                      transitionOrder(order.id, "client_correction", {
                        note,
                        qaChecklist: qaChecklistPayload(checked),
                        qaAction: "request_file",
                      }),
                    )
                  }
                  onCancel={() =>
                    run(
                      "cancel",
                      () => transitionOrder(order.id, "cancelled", { reason: note }),
                      undefined,
                      { reloadOnError: true },
                    )
                  }
                  corrections={
                    // The Handover row carries the corrections when it shows.
                    handoverVisible(order) ? [] : staffCorrections(order.forcedSteps, corrections)
                  }
                  names={names}
                  onCorrectProduction={() => {
                    setCorrectError(null);
                    setCorrecting(true);
                  }}
                  reviewing={acting === "finished-review"}
                  reviewError={reviewError}
                  onApproveFinished={() => void reviewFinished("approved")}
                  onSendBackFinished={(reason) => void reviewFinished("rejected", reason)}
                  refunds={refunds}
                  onProhibited={setProhibited}
                />
                {/*
                Between the shop and the road: the rider's count and six
                checks at the counter. A gate on custody, not a payout stage.
              */}
                {/*
                  When a shop could not take, keep or meet the order: its
                  acceptance window and dropouts, then its deadline request.
                */}
                {/*
                  The client's notes per item, the shop's tick that it read
                  them, and any change it asked for with its money. A
                  client's transfer for a change is the team's to verify.
                */}
                {step.id === "production" && instructionsRowVisible(order) ? (
                  <SectionRow
                    id="instructions"
                    heading="Special instructions"
                    summary={instructionsRowSummary(order)}
                    marker={
                      changePaymentAwaitingStaff(order)
                        ? { icon: TriangleAlert, tone: "current" }
                        : { icon: MessageSquareText, tone: "muted" }
                    }
                    trailing={changePaymentAwaitingStaff(order) ? "Your call" : undefined}
                    current={changePaymentAwaitingStaff(order)}
                  >
                    <SpecialInstructionsPanel order={order} names={names} onUpdated={load} />
                  </SectionRow>
                ) : null}
                {step.id === "production" && shopRowVisible(order) ? (
                  <SectionRow
                    id="shop"
                    heading="Shop acceptance"
                    summary={shopRowSummary(order)}
                    marker={SHOP_MARKER[shopRowTone(order)]}
                    trailing={
                      recoveryNeedsOperations(order.shopRecovery)
                        ? "Your call"
                        : undefined
                    }
                  >
                    <ShopAcceptancePanel
                      order={order}
                      failures={failures}
                      failuresError={failuresError}
                      names={names}
                      tree={tree}
                      onChanged={load}
                    />
                  </SectionRow>
                ) : null}
                {step.id === "production" && order.rescheduleRequest ? (
                  <SectionRow
                    id="deadline"
                    heading="Deadline request"
                    summary={deadlineRowSummary(order.rescheduleRequest)}
                    marker={
                      rescheduleNeedsOperations(order.rescheduleRequest)
                        ? SHOP_MARKER.attention
                        : order.rescheduleRequest.workHeld ||
                            order.rescheduleRequest.status === "pending"
                          ? SHOP_MARKER.open
                          : SHOP_MARKER.quiet
                    }
                    trailing={
                      rescheduleNeedsOperations(order.rescheduleRequest)
                        ? "Your call"
                        : undefined
                    }
                  >
                    <DeadlinePanel
                      order={order}
                      request={order.rescheduleRequest}
                      names={names}
                      tree={tree}
                      onResolved={load}
                    />
                  </SectionRow>
                ) : null}
                {/*
                  From finished work to the rider's hands, in this order's own
                  flow: GRIDGO's review of the unpacked work (rider-packs), or
                  the shop's own packing (older flow), and any forced step.
                */}
                {step.id === "production" && handoverVisible(order) ? (
                  <SectionRow
                    id="handover"
                    heading="Handover"
                    summary={handoverSummary(order)}
                    marker={
                      finishedReviewStatus(order) === "approved" ||
                      counterStep(order) === "done"
                        ? { icon: CircleCheck, tone: "success" }
                        : { icon: CircleDot, tone: "muted" }
                    }
                  >
                    <HandoverPanel
                      order={order}
                      corrections={staffCorrections(order.forcedSteps, corrections)}
                      names={names}
                    />
                  </SectionRow>
                ) : null}
                {/*
                  The shop's own receipt scan for the order, sent before it
                  calls a rider; a gate on that call while Finance requires it.
                */}
                {step.id === "production" && receiptScanRowVisible(order, corrections) ? (
                  <SectionRow
                    id="receipt-scan"
                    heading="Receipt scan"
                    summary={receiptScanSummary(
                      receiptScanRowState(order, corrections),
                      receiptScanOf(order),
                      formatDateTime,
                    )}
                    marker={RECEIPT_SCAN_MARKER[receiptScanRowState(order, corrections)]}
                    trailing={
                      receiptScanRowState(order, corrections) === "holding"
                        ? "Shop's move"
                        : undefined
                    }
                  >
                    <ReceiptScanPanel order={order} corrections={corrections} tree={tree} />
                  </SectionRow>
                ) : null}
                {/*
                  When the shop finishes a door delivery the client is asked
                  whether they will be at the pin: their answer, receiver and
                  notes, and their one change with its money.
                */}
                {step.id === "production" && order.deliveryPin ? (
                  <SectionRow
                    id="delivery-pin"
                    heading="Delivery pin"
                    summary={pinRowSummary(order)}
                    marker={
                      pinPaymentAwaitingOperations(order)
                        ? { icon: TriangleAlert, tone: "current" }
                        : order.deliveryPin.status === "confirmed"
                          ? { icon: CircleCheck, tone: "success" }
                          : { icon: MapPin, tone: "muted" }
                    }
                    trailing={pinPaymentAwaitingOperations(order) ? "Your call" : undefined}
                    current={pinPaymentAwaitingOperations(order)}
                  >
                    <DeliveryPinPanel
                      order={order}
                      refunds={refunds}
                      tree={tree}
                      names={names}
                      onUpdated={load}
                    />
                  </SectionRow>
                ) : null}
                {step.id === "delivery" && riderTracking.shown ? (
                  <SectionRow
                    id="rider-location"
                    heading="Rider location"
                    summary={riderLocationSummary(riderTracking)}
                    marker={riderLocationMarker(riderTracking)}
                    trailing={riderNeedsContact ? "Your call" : undefined}
                  >
                    <RiderLocationPanel state={riderTracking} tree={tree} />
                  </SectionRow>
                ) : null}
                {step.id === "production" ? (
                  <CounterRow
                    order={order}
                    escalations={escalations}
                    escalationsError={escalationsError}
                    names={names}
                    resolving={busy}
                    onResolve={(id) => {
                      setResolveError(null);
                      setResolveId(id);
                    }}
                  />
                ) : null}
              </Fragment>
            ))}

            {/*
              The masked conversation between the client and the shop, from
              acceptance until the complaint window closes. Read on opening,
              because a read marks the messages read for this account.
            */}
            {order.clientShopChat ? (
              <SectionRow
                id="chat"
                heading="Client and shop chat"
                summary={chatRowSummary(order.clientShopChat, chatRead)}
                marker={
                  chatRead && isFlagged(chatRead.chat)
                    ? { icon: TriangleAlert, tone: "current" }
                    : { icon: MessagesSquare, tone: "muted" }
                }
              >
                <OrderChatThread orderId={order.id} onLoaded={setChatRead} />
                <p className="text-caption text-text-muted m-0 mt-3">
                  Every order&rsquo;s conversation, flagged ones first:{" "}
                  <Link
                    href={`/${tree}/order-chats?order=${encodeURIComponent(order.id)}`}
                    className="text-text-secondary underline-offset-2 hover:underline"
                  >
                    open Order chats
                  </Link>
                  .
                </p>
              </SectionRow>
            ) : null}

            {hasPayout ? (
              <SectionRow
                id="payout"
                heading="Supplier payout"
                summary={payoutSummary(order)}
                marker={payoutMarker(order)}
                trailing={payoutTrailing(order)}
              >
                <PayoutMilestones
                  order={order}
                  releasing={releasing}
                  onRelease={(milestone) => {
                    setReleaseError(null);
                    setRelease({ order, milestone });
                  }}
                />
                {payoutsHref ? (
                  <p className="text-caption text-text-muted m-0 mt-3">
                    Every order&rsquo;s payout, in one queue:{" "}
                    <Link
                      href={`${payoutsHref}/${order.id}`}
                      className="text-text-secondary underline-offset-2 hover:underline"
                    >
                      open the payout review
                    </Link>
                    .
                  </p>
                ) : null}
              </SectionRow>
            ) : null}

            {issues === null || issues.length ? (
              <SectionRow
                id="problem"
                heading="Problem report"
                summary={problemRowSummary(issues)}
                marker={problemMarker(issues)}
              >
                <div className="flex flex-col gap-3">
                  <BatchStandard order={order} tree={tree} />
                  <ProblemReportPanel
                    issues={issues}
                    tree={tree}
                    names={names}
                    onChanged={load}
                  />
                </div>
              </SectionRow>
            ) : null}

            {refunds?.length || order.refundHold || canFileRefund(order, refunds) ? (
              <SectionRow
                id="refund"
                heading="Client refund"
                summary={refundRowSummary(order, refunds)}
                marker={refundMarker(order, refunds)}
              >
                <RefundRowPanel
                  order={order}
                  refunds={refunds}
                  tree={tree}
                  busy={busy}
                  onFile={() => {
                    setFileError(null);
                    setFiling(true);
                  }}
                />
              </SectionRow>
            ) : null}

            {order.physicalInvoiceRequest ? (
              <SectionRow
                id="physical-invoice"
                heading="Physical invoice"
                summary={physicalInvoiceSummary(order)}
                marker={physicalInvoiceMarker(order)}
                trailing={
                  order.physicalInvoiceRequest.promisedDeliveryAt
                    ? "Promised"
                    : "Your call"
                }
              >
                <PhysicalInvoicePanel
                  order={order}
                  busy={busy}
                  onPromise={(instant) =>
                    run("physical-invoice", () =>
                      promisePhysicalInvoice(order.id, instant),
                    )
                  }
                />
              </SectionRow>
            ) : null}

            <SectionRow
              id="history"
              heading="History"
              summary={historySummary(order)}
              marker={{ icon: CircleDot, tone: "muted" }}
            >
              <Timeline entries={order.timeline} order={order} />
              {order.actions?.length ? (
                <div className="mt-4 flex flex-col gap-1">
                  <h4 className="text-body text-text-primary m-0" style={{ fontFamily: "var(--font-medium)" }}>
                    Who did what
                  </h4>
                  <OrderActions actions={order.actions} />
                </div>
              ) : null}
            </SectionRow>

            <SectionRow
              id="audit"
              heading="Audit"
              summary={orderAuditSummary(audit, tree, names)}
              marker={{ icon: ScrollText, tone: "muted" }}
            >
              <OrderAuditPanel orderId={order.id} tree={tree} state={audit} names={names} />
            </SectionRow>
          </Accordion>

          {actionError ? (
            <p className="text-body text-error m-0" role="alert">
              {actionError}
            </p>
          ) : null}

          {dangerAction?.(order)}
        </div>

        {phone ? null : (
          <SpecRail order={order} basket={basket} payoutsHref={payoutsHref} />
        )}
      </div>

      <CancelOrderDialog
        open={cancellingUnpaid}
        description={unpaidCancelCopy(order, basket).dialogDescription}
        busy={acting === "cancel-unpaid"}
        canSubmit={canCancelUnpaidOrder(order, {
          role: activeRole,
          testOperations,
          basket,
          refunds,
        })}
        refusal={cancelRefusal}
        onCancel={() => {
          setCancellingUnpaid(false);
          setCancelError(null);
        }}
        onConfirm={(reason) => void cancelUnpaidOrder(reason)}
        onResolveAction={resolveCancelAction}
      />

      <ResolveEscalationDialog
        escalationId={resolveId}
        busy={acting === "resolve-escalation"}
        error={resolveError}
        onCancel={() => {
          setResolveId(null);
          setResolveError(null);
        }}
        onSend={(instruction) => void sendInstruction(instruction)}
      />

      <CorrectProductionDialog
        open={correcting}
        ridersPack={ridersPack(order)}
        counterPickup={isExpressCounterPickup(order)}
        reasonCodes={forcedReasonCodes(order)}
        skippedChecks={checksAForceSkips(order)}
        photoMissing={productionPhotoMissing(order)}
        busy={acting === "correct-production"}
        error={correctError}
        onCancel={() => {
          setCorrecting(false);
          setCorrectError(null);
        }}
        onConfirm={(input) => void correctProduction(input)}
      />

      <FileRefundDialog
        open={filing}
        late={refundFilingLate(order)}
        busy={acting === "file-refund"}
        error={fileError}
        onCancel={() => setFiling(false)}
        onFile={(request) => void fileRefund(request)}
      />

      <ProhibitedItemDialog
        order={prohibited ? order : null}
        mode={prohibited ?? "decide"}
        holdClosed={Boolean(fileCheckReviewSlot(order)?.closed)}
        onCancel={() => setProhibited(null)}
        onDone={async (message) => {
          setProhibited(null);
          toast.add({ type: "success", title: "Prohibited item", description: message });
          await load();
        }}
      />

      {release ? (
        <ReleaseMilestoneDialog
          target={release}
          destination={order.supplierPayoutAccount ?? null}
          busy={busy}
          error={releaseError}
          onCancel={() => {
            setRelease(null);
            setReleaseError(null);
          }}
          onConfirm={(decision) => void confirmRelease(decision)}
        />
      ) : null}
    </div>
  );
}

/**
 * Rows that open on first load: the step the order is at, plus any row with
 * a decision waiting for Operations, wherever it sits. A cancelled order opens
 * its history, because the reason is the whole story.
 */
export function defaultOpenSections(order: Order): SectionId[] {
  const ids = new Set<SectionId>();
  const current = stepsFor(order).find((step) => step.status === "current");
  if (current) ids.add(current.id as SectionId);
  if (order.refundHold) ids.add("refund");
  if (counterStep(order) === "current") ids.add("counter");
  if (installmentsAwaitingConfirmation(order).length > 0) ids.add("payment");
  if (order.physicalInvoiceRequest && !order.physicalInvoiceRequest.promisedDeliveryAt) {
    ids.add("physical-invoice");
  }
  if (releasableMilestones(order).length > 0) ids.add("payout");
  if (recoveryNeedsOperations(order.shopRecovery)) ids.add("shop");
  if (order.shopRecovery?.status === "awaiting_payment") ids.add("shop");
  if (rescheduleNeedsOperations(order.rescheduleRequest)) ids.add("deadline");
  if (pinPaymentAwaitingOperations(order)) ids.add("delivery-pin");
  if (changePaymentAwaitingStaff(order)) ids.add("instructions");
  if (isCancelled(order)) ids.add("history");
  return [...ids];
}

const APPROVAL_MARKER: Record<ReturnType<typeof approvalRowTone>, MarkerSpec> = {
  approved: { icon: CircleCheck, tone: "success" },
  waiting: { icon: CircleDot, tone: "current" },
  quiet: { icon: CircleDot, tone: "muted" },
};

const COUNTER_MARKER: Record<ReturnType<typeof counterRow>["marker"], MarkerSpec> = {
  success: { icon: CircleCheck, tone: "success" },
  current: { icon: CircleDot, tone: "current" },
  "muted-lock": { icon: Lock, tone: "muted" },
  muted: { icon: CircleDot, tone: "muted" },
};

function CounterRow({
  order,
  escalations,
  escalationsError,
  names,
  resolving,
  onResolve,
}: {
  order: Order;
  escalations: Escalation[];
  escalationsError: string | null;
  names: Record<string, string>;
  resolving: boolean;
  onResolve: (escalationId: string) => void;
}) {
  const row = counterRow(order, escalations, formatDateTime);
  return (
    <SectionRow
      id="counter"
      heading="Counter check"
      summary={row.summary}
      marker={COUNTER_MARKER[row.marker]}
      trailing={row.trailing}
      current={counterStep(order) === "current"}
    >
      <CounterCheck
        order={order}
        escalations={escalations}
        escalationsError={escalationsError}
        names={names}
        resolving={resolving}
        onResolve={onResolve}
      />
    </SectionRow>
  );
}

/** The Handover row's closed line, in the order's own flow. */
function handoverSummary(order: Order): string {
  if (isExpressCounterPickup(order)) {
    if (order.state === "cancelled") return "Order cancelled before collection.";
    return isCollectedCounterPickup(order)
      ? "Client collected at the shop counter with their pickup code."
      : order.state === "ready_for_dispatch"
        ? "Ready at the shop counter for the client's pickup code."
        : "Client collects at the shop counter with their pickup code once printing is done.";
  }
  const status = finishedReviewStatus(order);
  if (status === "pending") {
    return "The shop's photos of the finished, unpacked work are waiting for your review under With the shop.";
  }
  if (status === "sent_back") {
    const last = sentBackAttempts(order).at(-1);
    return last
      ? `Sent back ${formatDateTime(last.review.at)}. Waiting for the shop's new photos.`
      : "Sent back. Waiting for the shop's new photos.";
  }
  if (order.pickupChecklist?.status === "passed") {
    return order.pickupChecklist.handoffSignature
      ? `Handed to the rider ${formatDateTime(order.pickupChecklist.handoffSignature.signedAt)}.`
      : "Handed to the rider.";
  }
  if (order.pickupChecklist?.status === "inspected") {
    return "The rider checked the unpacked items. Packing and the shop's signature are next.";
  }
  if (status === "approved") {
    const review = latestReview(order);
    return review
      ? `Finished work approved ${formatDateTime(review.at)}. The rider packs it in front of the shop.`
      : "Finished work approved. The rider packs it in front of the shop.";
  }
  if (status === "not_submitted") return "The shop sends photos of the finished, unpacked work when printing is done.";
  if (handoverFlowOf(order) === "legacy") {
    // Present tense: a correction can reach dispatch with nothing packed on record.
    return "Older handover: the shop packs the job itself.";
  }
  return forcedByGridgo(order) ? forcedSummary(order) : "Handover steps for this order.";
}

/**
 * The Handover row: the steps in this order's flow, every review of the
 * finished work, then every forced step with its reason and the checks it
 * went past. The review itself is decided in the With the shop step.
 */
function HandoverPanel({
  order,
  corrections,
  names,
}: {
  order: Order;
  corrections: ProductionCorrection[];
  names: Record<string, string>;
}) {
  const reviews = order.shopHandover?.attempts ?? [];
  const counterPickup = isExpressCounterPickup(order);
  return (
    <div className="flex flex-col gap-4">
      {counterPickup ? (
        <p className="text-body text-text-secondary m-0 max-w-prose">
          {handoverSummary(order)}
        </p>
      ) : (
        <HandoverTimeline order={order} />
      )}
      {reviews.length ? (
        <section aria-label="Finished-work reviews" className="flex flex-col gap-2">
          <h3 className="text-body text-text-primary m-0" style={{ fontFamily: "var(--font-medium)" }}>
            Reviews of the finished work
          </h3>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {reviews.map((attempt) => {
              const approved = attempt.review.decision === "approved";
              const who = (attempt.review.by && names[attempt.review.by]) || "GRIDGO";
              return (
                <li key={attempt.review.at} className="flex flex-col gap-1">
                  <span className="text-caption text-text-muted">
                    {approved ? "Approved" : "Sent back"} by {who}, {formatDateTime(attempt.review.at)}.{" "}
                    {attempt.finished.photoFileIds.length === 1
                      ? "1 photo"
                      : `${attempt.finished.photoFileIds.length} photos`}{" "}
                    sent {formatDateTime(attempt.finished.at)}.
                  </span>
                  {!approved && attempt.review.note ? (
                    <blockquote className="border-outline text-body text-text-secondary m-0 border-l-2 pl-3">
                      {attempt.review.note}
                    </blockquote>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
      {corrections.map((correction) => (
        <CorrectionNote key={correction.id} order={order} correction={correction} names={names} />
      ))}
    </div>
  );
}

function physicalInvoiceSummary(order: Order): string {
  const request = order.physicalInvoiceRequest;
  if (!request) return "";
  if (request.promisedDeliveryAt)
    return `Promised ${formatDateTime(request.promisedDeliveryAt)}. Client notified in the app.`;
  return `Paper copy requested ${formatDateTime(request.requestedAt)}.`;
}

function physicalInvoiceMarker(order: Order): MarkerSpec {
  return order.physicalInvoiceRequest?.promisedDeliveryAt
    ? { icon: CircleCheck, tone: "success" }
    : { icon: CircleDot, tone: "current" };
}

function historySummary(order: Order): string {
  const count = order.timeline.length;
  const actions = order.actions ?? [];
  if (count === 0 && actions.length) {
    const last = actions.reduce((a, b) => (b.at > a.at ? b : a));
    return `${actions.length === 1 ? "One action" : `${actions.length} actions`}, last ${formatDateTime(last.at)}.`;
  }
  if (count === 0) return "Nothing recorded yet.";
  const latest = [...order.timeline].sort((a, b) => a.at.localeCompare(b.at))[count - 1];
  return `${count === 1 ? "One event" : `${count} events`}, last ${formatDateTime(latest.at)}.`;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

type MarkerSpec = {
  icon: LucideIcon;
  tone: "success" | "current" | "muted";
};

const STEP_MARKER: Record<StepStatus, MarkerSpec> = {
  done: { icon: CircleCheck, tone: "success" },
  current: { icon: CircleDot, tone: "current" },
  locked: { icon: Lock, tone: "muted" },
};

function payoutMarker(order: Order): MarkerSpec {
  const progress = payoutProgress(order);
  if (progress.count > 0 && progress.releasedCount === progress.count) {
    return { icon: CircleCheck, tone: "success" };
  }
  return releasableMilestones(order).length > 0
    ? { icon: CircleDot, tone: "current" }
    : { icon: Lock, tone: "muted" };
}

function payoutTrailing(order: Order): string {
  const progress = payoutProgress(order);
  if (progress.count === 0) return "";
  if (progress.releasedCount === progress.count) return "Done";
  if (progress.noPayoutDue) return "No payout due";
  return releasableMilestones(order).length > 0
    ? "Your call"
    : `${progress.releasedCount} of ${progress.count} released`;
}

const RECEIPT_SCAN_MARKER: Record<ReceiptScanRowState, MarkerSpec> = {
  attached: { icon: CircleCheck, tone: "success" },
  holding: { icon: TriangleAlert, tone: "current" },
  skipped: { icon: TriangleAlert, tone: "muted" },
  missing: { icon: CircleDot, tone: "muted" },
};

const SHOP_MARKER: Record<ReturnType<typeof shopRowTone>, MarkerSpec> = {
  attention: { icon: TriangleAlert, tone: "current" },
  open: { icon: CircleDot, tone: "current" },
  done: { icon: CircleCheck, tone: "success" },
  quiet: { icon: CircleDot, tone: "muted" },
};

function riderLocationMarker(state: OrderRiderTracking): MarkerSpec {
  if (!state.active) return { icon: CircleDot, tone: "muted" };
  if (state.view?.needsContact) return { icon: TriangleAlert, tone: "current" };
  // A live location is a state, not a finished step: no green check.
  return { icon: MapPin, tone: "current" };
}

function Marker({ icon: Icon, tone }: MarkerSpec) {
  return (
    <span
      className={cn(
        "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-pill border",
        tone === "success" && "border-success text-success",
        tone === "current" && "border-outline bg-surface-variant text-text-primary",
        tone === "muted" && "border-outline-subtle text-text-muted",
      )}
      aria-hidden
    >
      <Icon size={14} strokeWidth={2} />
    </span>
  );
}

type SectionRowProps = {
  id: SectionId;
  heading: string;
  summary: string;
  marker: MarkerSpec;
  /** Short state word on the right: "Done", "You are here", "Locked". */
  trailing?: string;
  current?: boolean;
  children: React.ReactNode;
};

/**
 * One row of the workspace. The trigger carries the heading, the one-line
 * summary and the state word, so the row is read without being opened; the
 * panel carries the evidence and the actions.
 */
function SectionRow({
  id,
  heading,
  summary,
  marker,
  trailing,
  current = false,
  children,
}: SectionRowProps) {
  return (
    <AccordionItem
      value={id}
      render={<section id={id} aria-current={current ? "step" : undefined} />}
    >
      <AccordionHeader render={<h2 className="m-0 flex text-h3" />}>
        <AccordionTrigger className={cn(current && "bg-surface-variant/40")}>
          <Marker {...marker} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-h3 text-text-primary">{heading}</span>
            <span className="text-body text-text-secondary">{summary}</span>
          </span>
          {trailing ? (
            <span className="text-overline text-text-muted mt-1.5 shrink-0">
              {trailing}
            </span>
          ) : null}
        </AccordionTrigger>
      </AccordionHeader>
      <AccordionContent>
        <div className="sm:pl-9">{children}</div>
      </AccordionContent>
    </AccordionItem>
  );
}

type StepRowProps = {
  step: WorkspaceStep;
  order: Order;
  note: string;
  onNote: (value: string) => void;
  checked: Record<string, boolean>;
  onCheck: (next: Record<string, boolean>) => void;
  acting: string | null;
  role: Role;
  testOperations: boolean;
  rejectError: string | null;
  onRejectOpen: () => void;
  onRejectForceClosed: () => void;
  onConfirmPayment: (installment: PaymentInstallment) => void;
  onRejectPayment: (installment: PaymentInstallment, reason: string) => Promise<boolean>;
  basket: Basket | null;
  basketError: string | null;
  tree: "ops" | "admin";
  onConfirmBasket: () => void;
  onRejectBasket: (reason: string) => Promise<boolean>;
  onOpenCancelUnpaid: () => void;
  onApprove: () => void;
  onCorrection: () => void;
  onRequestFile: () => void;
  onCancel: () => void;
  corrections: ProductionCorrection[];
  names: Record<string, string>;
  onCorrectProduction: () => void;
  /** Rider-packs: GRIDGO's decision on the shop's finished, unpacked work. */
  reviewing: boolean;
  reviewError: string | null;
  onApproveFinished: () => void;
  onSendBackFinished: (reason: string) => void;
  /** The order's refund requests, for a prohibited-item cancellation's status. */
  refunds: RefundRequest[] | null;
  onProhibited: (mode: ProhibitedItemMode) => void;
};

function StepRow({
  step,
  order,
  note,
  onNote,
  checked,
  onCheck,
  acting,
  role,
  testOperations,
  rejectError,
  onRejectOpen,
  onRejectForceClosed,
  onConfirmPayment,
  onRejectPayment,
  basket,
  basketError,
  tree,
  onConfirmBasket,
  onRejectBasket,
  onOpenCancelUnpaid,
  onApprove,
  onCorrection,
  onRequestFile,
  onCancel,
  corrections,
  names,
  onCorrectProduction,
  reviewing,
  reviewError,
  onApproveFinished,
  onSendBackFinished,
  refunds,
  onProhibited,
}: StepRowProps) {
  const definition = STAGES.find((entry) => entry.id === step.id);
  const current = step.status === "current";
  const artwork = artworkSource(order);
  const designLinks = orderDesignLinks(order);
  const attachmentList = showsAttachmentList(order);
  const qaChecks = qaChecksFor(order);
  const busy = acting !== null;
  // While GRIDGO is closed the API refuses a pass or a send-back on a new
  // order (OPERATING_HOURS_API.md); cancelling stays open.
  const now = Date.now();
  const reviewSlot = step.id === "qa" ? fileCheckReviewSlot(order, now) : null;
  const reviewClosed = Boolean(reviewSlot?.closed && reviewSlot.scheduledAt !== null);
  const reviewClosedId = reviewClosed ? "workspace-review-closed" : undefined;
  const cancelledPending =
    step.id === "payment" && !order.basketId && order.state === "cancelled"
      ? installmentsAwaitingConfirmation(order)
      : [];
  const cancelledReconcileOnly =
    cancelledPending.length > 0 &&
    cancelledPending.every(
      (installment) =>
        cancelledReceiptPolicy(order, installment, { role, testOperations }) ===
        "reconcile_by_hand",
    );
  const trailing =
    step.id === "payment"
      ? cancelledReconcileOnly
        ? "Reconcile by hand"
        : paymentProgress(order).label
      : step.status === "done"
        ? "Done"
        : current
          ? step.id === "production" && awaitingFinishedReview(order)
            ? "Your call"
            : "You are here"
          : "Locked";

  return (
    <SectionRow
      id={step.id as SectionId}
      heading={definition?.label ?? step.label}
      summary={
        step.id === "payment" && basket
          ? basketPaymentSummary(basket)
          : cancelledReconcileOnly
            ? "Receipt received for a cancelled order — reconcile by hand."
            : stepSummary(order, step, now)
      }
      marker={STEP_MARKER[step.status]}
      trailing={trailing}
      current={current}
    >
      {step.id === "payment" ? (
        <div className="flex flex-col gap-3">
          {order.basketId ? (
            <BasketPayment
              order={order}
              basket={basket}
              basketError={basketError}
              tree={tree}
              busy={busy}
              role={role}
              testOperations={testOperations}
              rejectError={rejectError}
              onRejectOpen={onRejectOpen}
              onRejectForceClosed={onRejectForceClosed}
              onConfirm={onConfirmBasket}
              onReject={onRejectBasket}
            />
          ) : (
            <PaymentDecision
              order={order}
              busy={busy}
              role={role}
              testOperations={testOperations}
              rejectError={rejectError}
              onRejectOpen={onRejectOpen}
              onRejectForceClosed={onRejectForceClosed}
              onConfirm={onConfirmPayment}
              onReject={onRejectPayment}
            />
          )}
          {receiptDecisionGuidance(order, basket) ? (
            <p className="text-caption text-text-muted m-0 max-w-prose">
              {receiptDecisionGuidance(order, basket)}
            </p>
          ) : null}
          {canCancelUnpaidOrder(order, {
            role,
            testOperations,
            basket,
            refunds,
          }) ? (
            <div className="border-outline-subtle flex flex-col items-start gap-2 border-t pt-3">
              <p className="text-caption text-text-muted m-0 max-w-prose">
                {unpaidCancelCopy(order, basket).panelNote}
              </p>
              <Button variant="secondary" disabled={busy} onClick={onOpenCancelUnpaid}>
                Cancel this order
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {step.id === "qa" ? (
        canDecideFileCheck(order) ? (
          <div className="flex flex-col gap-3">
            {/*
              A design link is the one piece of artwork the rail cannot show:
              the file is behind it. Put it where the check is made.
            */}
            {attachmentList ? (
              // Several files and links on an item: every one of them is
              // listed here, item by item, so each can be opened and checked.
              <ArtworkAttachments order={order} audience="staff" review />
            ) : designLinks.length ? (
              <div className="flex flex-col gap-2">
                <DesignLinkLead fileToo={artwork !== "link"} />
                <DesignLinkList links={designLinks} />
              </div>
            ) : null}
            {/*
              What each file measured against its product type, and which
              warnings the client accepted, before the file is passed.
            */}
            <ArtworkGuidanceRecord order={order} audience="staff" />
            {/* Each page's strong colour, tier and price, beside the file it was read from. */}
            <ColourPricingRecord order={order} audience="staff" />
            <QualityReview
              order={order}
              checked={checked}
              onCheck={onCheck}
              disabled={busy}
              reviewClosedId={reviewClosedId}
              note={note}
              onNote={onNote}
              onRequestFile={onRequestFile}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={onApprove}
                aria-describedby={reviewClosedId}
                disabled={
                  busy || reviewClosed || qaChecks.some((check) => !checked[check.id])
                }
              >
                {acting === "approve" ? "Sending…" : "Approve and send to the shop"}
              </Button>
              <Button
                variant="secondary"
                onClick={onCorrection}
                aria-describedby={reviewClosedId}
                disabled={busy || reviewClosed || !note.trim()}
              >
                Send back for changes
              </Button>
              <Button
                variant="secondary"
                onClick={onCancel}
                disabled={busy || !note.trim()}
              >
                Cancel this order
              </Button>
              <Button variant="secondary" onClick={() => onProhibited("decide")} disabled={busy}>
                Prohibited item
              </Button>
            </div>
            {reviewClosed && reviewSlot?.scheduledAt != null ? (
              <p
                className="text-body text-text-primary m-0 rounded-card border border-outline bg-surface-variant p-3"
                id={reviewClosedId}
                role="note"
                data-testid="workspace-review-closed"
              >
                GRIDGO is closed. This file can be approved or sent back from{" "}
                {manilaWhenFrom(reviewSlot.scheduledAt, now)}. You can still open the
                artwork and tick the checks.
              </p>
            ) : null}
            <p className="text-caption text-text-muted m-0">
              Sending back keeps the client&rsquo;s payment. Both a change request and a
              cancellation need a reason — the client is told what you write. For artwork
              that goes against the Prohibited Items policy, use Prohibited item.
            </p>
          </div>
        ) : prohibitedItemHold(order) || prohibitedItemCancelled(order) ? (
          <ProhibitedItemPanel
            order={order}
            refunds={refunds}
            names={names}
            tree={tree}
            busy={busy}
            onRelease={() => onProhibited("release")}
            onCancelOrder={() => onProhibited("cancel")}
          />
        ) : step.status === "done" || order.fileCheck?.reviewedAt ? (
          <QaChecklistRecord order={order} names={names} />
        ) : (
          <p className="text-body text-text-secondary m-0">{definition?.hint}</p>
        )
      ) : null}

      {step.id === "production" ? (
        <ProductionStep
          order={order}
          hint={definition?.hint}
          corrections={corrections}
          names={names}
          busy={busy}
          onCorrect={onCorrectProduction}
          reviewing={reviewing}
          reviewError={reviewError}
          onApproveFinished={onApproveFinished}
          onSendBackFinished={onSendBackFinished}
        />
      ) : null}

      {step.id === "delivery" ? (
        <DeliveryStep order={order} hint={definition?.hint} />
      ) : null}
    </SectionRow>
  );
}

/**
 * A step's closed line. The quality check reads the file's live wait while it
 * is waiting on Operations, and when it was passed once it has been.
 */
/** The Payment row of a basket group speaks for the one payment, not the group's part. */
function basketPaymentSummary(basket: Basket): string {
  const amount = formatPhp(basket.payment?.amountMinor ?? basket.totalMinor);
  const shops = `${basket.groups.length} groups`;
  switch (basket.payment?.status) {
    case "pending_confirmation":
      return `One payment of ${amount} for ${shops} is waiting on you.`;
    case "confirmed":
      return `One payment of ${amount} for ${shops}, confirmed.`;
    default:
      if (basketPaymentUnavailable(basket)) {
        return `One payment of ${amount} for ${shops} — unavailable (a group was cancelled).`;
      }
      return `One payment of ${amount} for ${shops}, not sent yet.`;
  }
}

function stepSummary(order: Order, step: WorkspaceStep, now: number): string {
  const stage = step.id as Exclude<typeof step.id, "done">;
  if (stage === "qa") {
    const check = fileCheckOf(order);
    if (step.status === "current") {
      const waiting = fileCheckWaitLine(order, now);
      if (waiting) return waiting;
    }
    if (prohibitedItemHold(order)) return "On hold for a prohibited item.";
    if (prohibitedItemCancelled(order)) return "Cancelled for a prohibited item.";
    if (step.status === "done" && check?.status === "passed" && check.reviewedAt) {
      return `File passed ${formatDateTime(check.reviewedAt)}.`;
    }
  }
  // A dropout or a declined deadline request stops the shop's work, whatever
  // state the order still carries.
  if (stage === "production" && step.status === "current") {
    if (order.shopRecovery?.status === "awaiting_payment") {
      return "Paused: the client's payment for the new shop needs verifying. The rows below say where.";
    }
    if (recoveryHoldsWork(order.shopRecovery)) {
      return startedByOperations(order.shopRecovery?.kind)
        ? "Paused: the order is moving to another shop. The rows below say what happens next."
        : "Paused: the shop dropped out. The rows below say what happens next.";
    }
    if (order.rescheduleRequest?.workHeld) {
      return "Paused while the shop's deadline request is settled.";
    }
  }
  return stageSummary(order, stage, formatPhp, formatDateTime);
}

function PhysicalInvoicePanel({
  order,
  busy,
  onPromise,
}: {
  order: Order;
  busy: boolean;
  onPromise: (instant: string) => void;
}) {
  const request = order.physicalInvoiceRequest;
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  if (!request) return null;

  // Only times still ahead are offered: the API accepts any desk-window
  // instant, including one that has already passed today.
  const now = Date.now();
  const ahead = (ymd: string, hm: string) => Date.parse(deskInstant(ymd, hm)) > now;
  const allTimes = deskTimes();
  const lastTime = allTimes[allTimes.length - 1].value;
  const dates = upcomingDeskDates().filter((option) => ahead(option.value, lastTime));
  const times = date ? allTimes.filter((option) => ahead(date, option.value)) : allTimes;
  const instant = date && time ? deskInstant(date, time) : "";
  const ready =
    Boolean(instant) && isGridgoDeskInstant(instant) && Date.parse(instant) > now;
  const saving = busy;

  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 m-0">
        {(
          [
            ["Contact person", request.contactPerson],
            ["Office address", request.officeAddress],
            ["Operating hours", request.operatingHours],
            ["Requested at", formatDateTime(request.requestedAt)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-caption text-text-muted">{label}</dt>
            <dd className="text-body text-text-secondary m-0">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-body text-text-secondary m-0">
        Someone is there: {request.operatingHours}
      </p>
      {request.promisedDeliveryAt ? (
        <div
          className="flex items-start gap-2 rounded-field border border-outline-subtle px-3 py-2"
          role="status"
        >
          <BellRing className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <p className="text-body text-text-primary m-0">
            Promised for {formatDateTime(request.promisedDeliveryAt)}. Client notified:
            GRIDGO sends them an in-app notice with the time whenever it is set or
            changed.
          </p>
        </div>
      ) : null}
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="text-caption text-text-muted p-0">
          {request.promisedDeliveryAt ? "Change the promise" : "Promise delivery"}
          <span className="mt-0.5 block">{DESK_WINDOW_LABEL}</span>
          <span className="mt-0.5 block">
            The client gets an in-app notice with the time you set.
          </span>
        </legend>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Promise delivery date"
            className="h-12 min-w-0 flex-1 rounded-[var(--radius-field)] border border-input bg-card px-3 text-body text-foreground"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          >
            <option value="">Choose a weekday</option>
            {dates.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Promise delivery time"
            className="h-12 min-w-0 rounded-[var(--radius-field)] border border-input bg-card px-3 text-body text-foreground"
            value={time}
            onChange={(event) => setTime(event.target.value)}
          >
            <option value="">Choose a time</option>
            {times.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
      <div>
        <Button
          variant="primary"
          disabled={saving || !ready}
          onClick={() => onPromise(instant)}
        >
          {request.promisedDeliveryAt
            ? "Change promise and notify client"
            : "Set promise and notify client"}
        </Button>
      </div>
    </div>
  );
}

/**
 * The shop's own record of the job.
 *
 * First the progress photos, the same gallery the client sees, or the empty
 * frame that says none has arrived; a shop cannot pack without one. Then any
 * correction Operations made on the shop's behalf, from the audit log. Then
 * the payout proofs the gallery does not already show (a PDF, a legacy file):
 * they belong to the payout, but they are also a sight of the work.
 */
function ProductionStep({
  order,
  hint,
  corrections,
  names,
  busy,
  onCorrect,
  reviewing,
  reviewError,
  onApproveFinished,
  onSendBackFinished,
}: {
  order: Order;
  hint?: string;
  corrections: ProductionCorrection[];
  names: Record<string, string>;
  busy: boolean;
  onCorrect: () => void;
  reviewing: boolean;
  reviewError: string | null;
  onApproveFinished: () => void;
  onSendBackFinished: (reason: string) => void;
}) {
  const progress = productionProgressOf(order);
  const counterPickup = isExpressCounterPickup(order);
  const riderPacks = ridersPack(order);
  const pending = awaitingFinishedReview(order);
  // The photos under review are shown large in the review; not twice.
  const underReview = new Set(pending ? (currentSubmission(order)?.photoFileIds ?? []) : []);
  // Shop proof pictures are drawn once, under Supplier payout, as the full set
  // for each stage; a line below says how many are there.
  const proofIds = shopProofFileIds(order);
  const photos = progressPhotos(order).filter(
    (photo) => !underReview.has(photo.fileId) && !proofIds.has(photo.fileId),
  );
  // A rider-packs order owes no progress photo: no empty frame asks for one.
  const photoMissing = !riderPacks && productionPhotoMissing(order);
  // Nothing left to draw when every photo is a proof shown under Supplier payout.
  const showProgress =
    progress !== null &&
    progressReached(order) &&
    (photos.length > 0 || photoMissing);
  const finishedNotes = finishedPhotoNotes(order);
  // An API that predates the gallery does not take the correction either.
  const correctable = progress !== null && canCorrectProduction(order);
  const filed = shopProofStages(order)
    .map((milestone) => ({ milestone, count: stageProofIds(milestone).length }))
    .filter((entry) => entry.count > 0);

  const reviewStatus = finishedReviewStatus(order);
  const showFinishedWork =
    riderPacks &&
    (!counterPickup ||
      reviewStatus === "pending" ||
      reviewStatus === "sent_back" ||
      (reviewStatus === "approved" && order.state === "supplier_self_qc"));
  const finishedWork = showFinishedWork ? (
    <FinishedWorkStep
      order={order}
      names={names}
      busy={busy}
      reviewing={reviewing}
      reviewError={reviewError}
      onApprove={onApproveFinished}
      onSendBack={onSendBackFinished}
    />
  ) : null;

  if (
    !finishedWork &&
    !showProgress &&
    (!order.packingProgress || counterPickup) &&
    filed.length === 0 &&
    corrections.length === 0 &&
    !correctable
  ) {
    return (
      <p className="text-body text-text-secondary m-0">
        {counterPickup
          ? order.state === "cancelled"
            ? "Order cancelled before collection."
            : isCollectedCounterPickup(order)
              ? "Client collected at the shop counter with their pickup code."
              : order.state === "ready_for_dispatch"
                ? "Ready at the shop counter for the client's pickup code."
                : "Accepted and being printed. The client collects at the shop counter with their pickup code."
          : hint}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {finishedWork}

      {showProgress ? (
        <div>
          <p
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-medium)" }}
          >
            Progress photos
          </p>
          <p className="text-caption text-text-muted m-0 mb-2">
            {photoMissing
              ? "The client sees the same thing on their order."
              : "The client sees these on their order too."}
          </p>
          {photoMissing ? (
            <WaitingForPhoto
              tone={canAddProgressPhoto(order) ? "attention" : "neutral"}
              body={
                canAddProgressPhoto(order)
                  ? PRODUCTION_PHOTO_COPY.staffWaiting
                  : PRODUCTION_PHOTO_COPY.staffMovedOnWithout
              }
            />
          ) : (
            <ProgressGallery
              photos={photos}
              noteFor={(photo) => finishedNotes.get(photo.fileId) ?? null}
            />
          )}
        </div>
      ) : null}

      <PackingPhotos order={order} />

      {corrections.map((correction) => (
        <CorrectionNote key={correction.id} order={order} correction={correction} names={names} />
      ))}

      {filed.map(({ milestone, count }) => (
        <p key={milestone.code} className="text-caption text-text-secondary m-0">
          <span className="text-text-primary" style={{ fontFamily: "var(--font-medium)" }}>
            {shopProofHeading(milestone)}:
          </span>{" "}
          {proofCountLabel(count).toLowerCase()}, shown under Supplier payout. The client
          sees the photos among their progress photos.
        </p>
      ))}

      {correctable ? (
        <div className="border-outline-subtle flex flex-col items-start gap-2 border-t pt-3">
          <p className="text-caption text-text-muted m-0 max-w-prose">
            {counterPickup
              ? pending
                ? "Only if the photos cannot reach you: force this job past the review to ready for counter pickup. You will be asked why, and the order shows it was forced."
                : finishedReviewStatus(order) === "approved"
                  ? "Only if the shop cannot mark it ready itself: force this job to ready for counter pickup. You will be asked why, and the order shows it was forced."
                  : "Only if the shop cannot mark it ready itself and you have checked the finished work: force this job to ready for counter pickup. You will be asked why, and the order shows it was forced."
              : riderPacks
                ? pending
                  ? "Only if the photos cannot reach you: force this job past the review to ready for rider pickup. You will be asked why, and the order shows it was forced."
                  : finishedReviewStatus(order) === "approved"
                    ? "Only if the shop cannot mark it ready itself: force this job to ready for rider pickup. You will be asked why, and the order shows it was forced."
                    : "Only if the shop cannot send photos and you have checked the finished work yourself: force this job to ready for rider pickup. You will be asked why, and the order shows it was forced."
                : photoMissing
                  ? "If you have seen the finished job yourself, you can move it on without the photo. You will be asked why."
                  : "The shop has not marked this job ready for dispatch yet. You can move it on for them. You will be asked why."}
          </p>
          <Button variant="secondary" disabled={busy} onClick={onCorrect}>
            {riderPacks ? "Force to ready for pickup" : "Move to ready for dispatch"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Each reviewed finished-work photo, labelled with GRIDGO's answer to it. */
function finishedPhotoNotes(order: Order): Map<string, string> {
  const notes = new Map<string, string>();
  for (const attempt of order.shopHandover?.attempts ?? []) {
    const label =
      attempt.review?.decision === "approved"
        ? "Finished work, approved"
        : "Finished work, sent back";
    for (const fileId of attempt.finished?.photoFileIds ?? []) notes.set(fileId, label);
  }
  return notes;
}

/**
 * The finished work on a rider-packs order, where the team decides it. While
 * the shop's photos wait, the review itself: the photos, the three checks,
 * Approve, and Send back with a reason the shop reads. Before they arrive,
 * what the shop still owes, with the last send-back's reason as the shop read
 * it. Force stays below, as the exception (`gridgo-api/docs/SHOP_HANDOVER_API.md`).
 */
function FinishedWorkStep({
  order,
  names,
  busy,
  reviewing,
  reviewError,
  onApprove,
  onSendBack,
}: {
  order: Order;
  names: Record<string, string>;
  busy: boolean;
  reviewing: boolean;
  reviewError: string | null;
  onApprove: () => void;
  onSendBack: (reason: string) => void;
}) {
  const status = finishedReviewStatus(order);
  const shopName = order.supplierId ? names[order.supplierId] || null : null;
  if (status === "pending") {
    return (
      <section aria-labelledby="finished-review-heading" className="flex flex-col gap-3">
        <h3
          id="finished-review-heading"
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          Finished work to review
        </h3>
        <FinishedReviewPanel
          order={order}
          shopName={shopName}
          busy={busy || reviewing}
          error={reviewError}
          onApprove={onApprove}
          onSendBack={onSendBack}
          ticket={false}
        />
      </section>
    );
  }
  if (status === "not_submitted" || status === "sent_back") {
    if (order.state !== "production") return null;
    const last = status === "sent_back" ? sentBackAttempts(order).at(-1) : null;
    return (
      <WaitingForPhoto
        title={
          last
            ? `Sent back ${formatDateTime(last.review.at)}`
            : "No finished-work photos yet"
        }
        body={
          last
            ? "Waiting for the shop's new photos. It reads your reason word for word:"
            : "The shop photographs the finished, unpacked work and sends it here. You approve it or send it back with a reason, and the shop calls a rider only after you approve."
        }
      >
        {last ? (
          <blockquote className="border-outline text-body text-text-primary m-0 max-w-prose border-l-2 pl-3">
            {last.review.note || "No reason recorded."}
          </blockquote>
        ) : null}
      </WaitingForPhoto>
    );
  }
  if (status === "approved" && order.state === "supplier_self_qc") {
    const review = latestReview(order);
    const who = (review?.by && names[review.by]) || "GRIDGO";
    return (
      <p className="text-body text-text-secondary m-0 max-w-prose">
        {review
          ? `Finished work approved by ${who}, ${formatDateTime(review.at)}. `
          : "Finished work approved. "}
        {isExpressCounterPickup(order)
          ? "The shop marks it ready for counter pickup next."
          : "The shop marks it ready for rider pickup next."}
      </p>
    );
  }
  return null;
}

/** Who moved the job, the edge, whether a photo existed, and the reason in their words. */
function CorrectionNote({
  order,
  correction,
  names,
}: {
  /** The order's flow names the states (rider-packs has no shop packing). */
  order: Order;
  correction: ProductionCorrection;
  names: Record<string, string>;
}) {
  const who =
    (correction.actorId && names[correction.actorId]) ||
    (correction.actorRole === "super_admin" ? "Super Admin" : "Operations");
  const from = correction.from ? presentOrderState(correction.from, order).label : null;
  const to = correction.to ? presentOrderState(correction.to, order).label : null;
  return (
    <div
      className="border-outline bg-surface-variant rounded-card flex gap-3 border p-3"
      role="note"
      aria-label="Production step corrected by staff"
    >
      <ShieldAlert
        size={18}
        strokeWidth={1.75}
        className="text-warning mt-0.5 shrink-0"
        aria-hidden
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          {correction.reasonCode ? `${FORCED_BY_GRIDGO}: ${who}` : `Moved on by ${who}`}
        </p>
        <p className="text-caption text-text-muted m-0">
          {formatDateTime(correction.at)}
          {from && to ? `. From ${from} to ${to}.` : "."}
          {correction.reasonCode ? ` Reason: ${forcedReasonLabel(correction.reasonCode)}.` : ""}
          {!correction.skippedChecks.length && correction.photoMissing
            ? " No progress photo was on file."
            : ""}
        </p>
        {correction.skippedChecks.length ? (
          <p className="text-caption text-text-muted m-0">
            Skipped: {correction.skippedChecks.map(skippedCheckLabel).join("; ")}.
          </p>
        ) : null}
        {correction.reason ? (
          <blockquote className="border-outline text-body text-text-secondary m-0 mt-1 border-l-2 pl-3">
            {correction.reason}
          </blockquote>
        ) : null}
      </div>
    </div>
  );
}

/** What each shop proof shows, in the words the workspace has always used. */
function shopProofHeading(milestone: PayoutMilestone): string {
  switch (milestone.code) {
    case "printing":
      return "Printed run";
    case "packaging_qc":
      return "Packed for pickup";
    case "production_started":
      return "Production started";
    default:
      return milestoneName(milestone);
  }
}

/**
 * The photo at the door, once a rider has it. The pickup itself (count,
 * checks, photos of a failed check, the shop's signature) is the counter
 * check row above.
 */
function DeliveryStep({ order, hint }: { order: Order; hint?: string }) {
  const delivery = deliveryEvidenceItems(order);
  const packagePhoto = packagePhotoEvidence(order);

  if (delivery.length === 0 && packagePhoto.length === 0) {
    return (
      <p className="text-body text-text-secondary m-0">
        {isExpressCounterPickup(order)
          ? order.state === "cancelled"
            ? "Order cancelled before collection."
            : isCollectedCounterPickup(order)
              ? "Client collected at the shop counter with their pickup code."
              : "The client collects at the shop counter with their pickup code."
          : hint}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p
          className="text-body text-text-primary m-0 mb-2"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          {order.deliveryEvidence
            ? `At the door, ${formatDateTime(order.deliveryEvidence.recordedAt)}`
            : "Delivery photos"}
        </p>
        <EvidenceStrip items={delivery} deletable />
      </div>
      <HandoffReminder order={order} />
      {packagePhoto.length ? (
        <div>
          <p className="text-caption text-text-muted m-0 mb-2">
            Taken with the client&rsquo;s agreement, of the package only.
          </p>
          <EvidenceStrip items={packagePhoto} deletable />
        </div>
      ) : null}
    </div>
  );
}

/**
 * What the rider recorded at the door (gridgo-rider#157): the survey and
 * share reminder, and whether the client agreed to a package photo. An older
 * rider app has no reminder step, so it reads as that, never as skipped.
 */
function HandoffReminder({ order }: { order: Order }) {
  const reminder = deliveryReminderOf(order);
  if (!reminder) return null;
  if (reminder.protocolVersion === 0) {
    return (
      <p className="text-caption text-text-muted m-0">
        Delivered from an older rider app, which has no reminder step.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {reminder.remindedClient ? (
        <StatusChip
          tone="success"
          icon="circle-check"
          label="Rider reminded the client"
        />
      ) : (
        <StatusChip tone="neutral" icon="circle-dashed" label="No reminder recorded" />
      )}
      <span className="text-caption text-text-muted">
        {reminder.clientAgreedToPhoto
          ? reminder.packagePhotoFileId
            ? "Client agreed to a package photo."
            : "Client agreed to a photo; none was taken."
          : "No package photo."}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The rail
// ---------------------------------------------------------------------------

/** The workspace is two columns from here up; below it, one column. */
const PHONE_LAYOUT_QUERY = "(max-width: 1023px)";

function usePhoneLayout(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(PHONE_LAYOUT_QUERY);
    const apply = () => setPhone(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return phone;
}

/** Closed line for the phone's order file: what is being made, without the plates. */
function orderFileSummary(order: Order): string {
  const selection = orderSelectionSummary(order);
  if (selection) return selection;
  const made = [describeQuantity(order.quantity, order.unit), order.size, order.material]
    .filter((part) => part && part !== "—")
    .join(", ");
  return made || "Specification, artwork, and delivery";
}

/**
 * The specification, collapsed, for a phone. Opening it is the same rail the
 * desktop keeps beside the steps.
 */
function OrderFile({
  order,
  basket,
  payoutsHref,
}: {
  order: Order;
  basket: Basket | null;
  payoutsHref?: string;
}) {
  return (
    <Collapsible defaultOpen={false} className="gg-card-flush">
      <CollapsibleTrigger
        className={cn(
          "group flex min-h-11 w-full items-start justify-between gap-3 px-4 py-3 text-left",
          "hover:bg-overlay-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action-yellow",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-h3 text-text-primary">Order file</span>
          <span className="text-body text-text-secondary">{orderFileSummary(order)}</span>
        </span>
        <ChevronDown
          size={16}
          strokeWidth={2}
          aria-hidden
          className="mt-1 shrink-0 text-text-muted transition-transform duration-200 motion-reduce:transition-none group-data-[panel-open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <div className="px-4 pb-4">
          <SpecRail order={order} basket={basket} payoutsHref={payoutsHref} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function SpecRail({
  order,
  basket,
  payoutsHref,
}: {
  order: Order;
  basket: Basket | null;
  payoutsHref?: string;
}) {
  const { paidMinor, remainingMinor } = paymentProgress(order);
  const plan = paymentPlanLabel(order);
  const payout = payoutProgress(order);
  const hasArtwork = artworkSource(order) !== "none";
  const allSelection = allLinesHaveProductSelection(order);
  return (
    <aside
      className="flex flex-col gap-3 lg:sticky lg:top-4 lg:self-start"
      aria-label="Order details"
    >
      <section className="gg-card p-3">
        <h2 className="text-overline text-text-muted m-0 mb-2">This order</h2>
        <p
          className="text-body-lg text-text-primary m-0"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          {order.title || "Untitled order"}
        </p>
        {allSelection ? (
          <ProductSelectionRecord order={order} className="mt-2" />
        ) : (
          <>
            <p className="text-body text-text-secondary m-0 mt-1">
              {describeQuantity(order.quantity, order.unit)}
            </p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 m-0 mt-2">
              {(
                [
                  ["Size", order.size],
                  ["Material", order.material],
                  ["Finish", order.finish],
                ] as const
              )
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-caption text-text-muted">{label}</dt>
                    <dd className="text-body text-text-secondary m-0">{value}</dd>
                  </div>
                ))}
            </dl>
            <ProductSelectionRecord order={order} className="mt-3" />
          </>
        )}
        {/* The client's layout is part of the agreed spec, frozen at checkout. */}
        <PrintLayoutRecord order={order} className="mt-3" />
        {/* A hardbound book's cover and spine, frozen at checkout. */}
        <CoverSpineRecord order={order} audience="staff" className="mt-3" />
        {/* The client's exact colours are agreed spec too, frozen at checkout. */}
        <ExactColoursRecord order={order} audience="staff" className="mt-3" />
        {/*
          The colour reading is price evidence: while the file check is open
          it sits in the Quality check step, after it here.
        */}
        {canDecideFileCheck(order) ? null : (
          <ColourPricingRecord order={order} audience="staff" className="mt-3" />
        )}
      </section>

      {hasArtwork ? (
        <section className="gg-card p-3">
          <h2 className="text-overline text-text-muted m-0 mb-2">Artwork</h2>
          <OrderArtwork order={order} />
          {/*
            While the file check is open the record sits in the Quality check
            step, where the decision is made. After it, it stays here: the
            evidence when a claim about a soft or off-colour print comes in.
          */}
          {canDecideFileCheck(order) ? null : (
            <ArtworkGuidanceRecord order={order} audience="staff" className="mt-3" />
          )}
        </section>
      ) : null}

      <OrderFileDeletions order={order} />

      <section className="gg-card p-3">
        <h2 className="text-overline text-text-muted m-0 mb-2">Money</h2>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 m-0">
          {/*
            The shop's price and GRIDGO's fee on top of it, then delivery and
            who it belongs to. Operations and Super Admin only: the API strips
            these from every other role, and the client's own receipt folds the
            fee into the price of the work.
          */}
          <OrderMoneyLines
            order={order}
            totalLabel={
              order.basketId && order.groupLabel
                ? `${groupName(order.groupLabel, order)} total`
                : "Client total"
            }
          />
          {basket ? (
            <>
              <dt className="text-caption text-text-muted">Whole order, one payment</dt>
              <dd className="text-body text-text-secondary m-0 tabular-nums">
                {formatPhp(basket.payment?.amountMinor ?? basket.totalMinor)} for{" "}
                {basket.groups.length} groups
              </dd>
            </>
          ) : null}
          {plan ? (
            <>
              <dt className="text-caption text-text-muted">Payment plan</dt>
              <dd className="text-body text-text-secondary m-0">{plan}</dd>
            </>
          ) : null}
          <dt className="text-caption text-text-muted">Paid</dt>
          <dd className="text-body text-text-secondary m-0 tabular-nums">
            {paidMinor != null ? formatPhp(paidMinor) : "—"}
          </dd>
          {/* A dearer pin's top-up is its own collection, never an installment. */}
          {pinPaymentCollectedMinor(order) !== null ? (
            <>
              <dt className="text-caption text-text-muted">Paid for the pin change</dt>
              <dd className="text-body text-text-secondary m-0 tabular-nums">
                {formatPhp(pinPaymentCollectedMinor(order)!)}
              </dd>
            </>
          ) : null}
          <dt className="text-caption text-text-muted">Remaining</dt>
          <dd className="text-body text-text-secondary m-0 tabular-nums">
            {remainingMinor != null ? formatPhp(remainingMinor) : "—"}
          </dd>
          {payout.count > 0 ? (
            <>
              <dt className="text-caption text-text-muted">To the shop</dt>
              <dd className="text-body text-text-secondary m-0 tabular-nums">
                {payout.noPayoutDue
                  ? "Cash at the counter"
                  : payout.releasedMinor !== null && payout.totalMinor !== null
                  ? `${formatPhp(payout.releasedMinor)} of ${formatPhp(payout.totalMinor)}`
                  : `${payout.releasedCount} of ${payout.count} shares`}
              </dd>
            </>
          ) : null}
        </dl>
        {payoutsHref && payout.count > 0 ? (
          <Link
            href={`${payoutsHref}/${order.id}`}
            className="text-caption text-text-secondary mt-2 inline-block underline-offset-2 hover:underline"
          >
            Review this payout
          </Link>
        ) : null}
      </section>

      <section className="gg-card p-3">
        <h2 className="text-overline text-text-muted m-0 mb-2">Delivery</h2>
        <p className="text-body text-text-secondary m-0">{order.address || "Not set"}</p>
        {order.deliveryPin ? (
          <div className="mt-2 flex flex-col items-start gap-1">
            <StatusChip {...presentPinConfirmation(order.deliveryPin)} />
            <span className="text-caption text-text-muted">
              Receiver: {pinReceiverLine(order.deliveryPin)}
            </span>
          </div>
        ) : null}
        {order.promiseBy ? (
          <p className="text-caption text-text-muted m-0 mt-2">
            Client was promised {formatDateTime(order.promiseBy)}
          </p>
        ) : null}
        {/* Older orders without promiseBy retain readyBy as a shop deadline only. */}
        {order.readyBy ? (
          <p className="text-caption text-text-muted m-0 mt-2">
            Shop ready by {formatDateTime(order.readyBy)}
          </p>
        ) : null}
      </section>
    </aside>
  );
}

// Keep the milestone type in this module's public surface for callers that
// pass a release target through.
export type { PayoutMilestone };

// ---------------------------------------------------------------------------
// Problem report
// ---------------------------------------------------------------------------

function problemMarker(issues: Issue[] | null): MarkerSpec {
  if (issues === null) return { icon: TriangleAlert, tone: "current" };
  if (issues.some(issueIsOpen)) return { icon: TriangleAlert, tone: "current" };
  return { icon: CircleCheck, tone: "success" };
}

// ---------------------------------------------------------------------------
// Client refund
// ---------------------------------------------------------------------------

const HANDOVER_STATES = new Set([
  "delivered",
  "issue_window_open",
  "completed",
  "payout_released",
]);

/** After handover, filing closes at the complaint deadline; late cases are Super Admin's. */
export function refundFilingLate(order: Order, now = Date.now()): boolean {
  const handedOver =
    Boolean(order.issueWindowOpenedAt) || HANDOVER_STATES.has(order.state);
  if (!handedOver) return false;
  if (order.state === "completed" || order.state === "payout_released") return true;
  if (!order.issueWindowExpiresAt) return true;
  return now >= Date.parse(order.issueWindowExpiresAt);
}

/** Money was confirmed and no request is open: a refund can be filed for the client. */
export function canFileRefund(order: Order, refunds: RefundRequest[] | null): boolean {
  if (refunds === null || order.refundHold) return false;
  if (refunds.some(refundIsActive)) return false;
  if (Object.values(order.payments ?? {}).some((payment) => payment?.status === "confirmed")) {
    return true;
  }
  if ((order.supplementalTotalMinor ?? 0) > 0) return true;
  if ((pinPaymentCollectedMinor(order) ?? 0) > 0) return true;
  return changeRequestsOf(order).some(
    (request) =>
      request.status === "applied" &&
      ((request.totalMinor ?? 0) > 0 || Boolean(request.payment?.confirmedAt)),
  );
}

function latestRefund(refunds: RefundRequest[] | null): RefundRequest | null {
  if (!refunds?.length) return null;
  const sorted = [...refunds].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return sorted.find(refundIsActive) ?? sorted[0];
}

/** A delivery-fee credit starts reserved and waiting on the client's QR; say so. */
function refundRowState(refund: RefundRequest) {
  return refund.kind === "delivery_pin"
    ? presentRefundState(refund)
    : presentRefundStatus(refund.status);
}

function refundRowSummary(order: Order, refunds: RefundRequest[] | null): string {
  const latest = latestRefund(refunds);
  if (!latest) {
    if (refunds === null && order.refundHold) {
      return "A refund request is open. It could not be loaded here.";
    }
    return "No refund requested.";
  }
  const status = refundRowState(latest).label;
  const amount = latest.payment?.amountMinor ?? latest.settlement?.totalMinor;
  return `${refundKindLabel(latest.kind)}: ${status}${
    amount !== undefined ? `, ${formatPhp(amount)}` : ""
  }.`;
}

function refundMarker(order: Order, refunds: RefundRequest[] | null): MarkerSpec {
  const latest = latestRefund(refunds);
  if (order.refundHold || (latest && refundIsActive(latest))) {
    return { icon: CircleDot, tone: "current" };
  }
  if (latest?.status === "paid") return { icon: CircleCheck, tone: "success" };
  return { icon: CircleDot, tone: "muted" };
}

function RefundHoldBanner({
  refunds,
  tree,
}: {
  refunds: RefundRequest[] | null;
  tree: "ops" | "admin";
}) {
  const active = refunds?.find(refundIsActive) ?? null;
  return (
    <div
      className="gg-card flex flex-wrap items-center justify-between gap-3 p-3"
      role="status"
    >
      <div className="min-w-0 max-w-prose">
        <p
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          A client refund request is open
        </p>
        <p className="text-body text-text-secondary m-0 mt-1">
          Work and every payout on this order are paused until the refund is settled or
          rejected. Claims on the order stay separate.
        </p>
      </div>
      <Link
        href={active ? `/${tree}/refunds/${active.id}` : `/${tree}/refunds`}
        className="text-body text-text-primary inline-flex min-h-11 items-center underline-offset-2 hover:underline"
      >
        Open the refund case
      </Link>
    </div>
  );
}

function RefundRowPanel({
  order,
  refunds,
  tree,
  busy,
  onFile,
}: {
  order: Order;
  refunds: RefundRequest[] | null;
  tree: "ops" | "admin";
  busy: boolean;
  onFile: () => void;
}) {
  const sorted = [...(refunds ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const late = refundFilingLate(order);
  const mayFile = canFileRefund(order, refunds) && (!late || tree === "admin");
  return (
    <div className="flex flex-col gap-3">
      {refunds === null ? (
        <p className="text-body text-text-secondary m-0">
          Refund requests on this order could not be loaded. Refresh the order to try
          again.
        </p>
      ) : null}
      {sorted.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {sorted.map((refund) => {
            const status = refundRowState(refund);
            const amount = refund.payment?.amountMinor ?? refund.settlement?.totalMinor;
            return (
              <li
                key={refund.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-outline-subtle px-3 py-2"
              >
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <span className="text-body text-text-primary">
                    {refundKindLabel(refund.kind)}, filed{" "}
                    {formatDateTime(refund.createdAt)}
                    {amount !== undefined ? (
                      <span className="tabular-nums">, {formatPhp(amount)}</span>
                    ) : null}
                  </span>
                  <StatusChip
                    tone={status.tone}
                    label={status.label}
                    icon={status.icon}
                  />
                </div>
                <Link
                  href={`/${tree}/refunds/${refund.id}`}
                  className="text-caption text-text-secondary inline-flex min-h-11 items-center underline-offset-2 hover:underline"
                >
                  Open the refund case
                </Link>
              </li>
            );
          })}
        </ul>
      ) : refunds !== null ? (
        <p className="text-body text-text-secondary m-0">
          The client has not asked for a refund. They can from their order in the GRIDGO
          app.
        </p>
      ) : null}
      {mayFile ? (
        <div className="flex flex-col gap-2">
          <p className="text-caption text-text-muted m-0">
            If the client asked you instead, file it for them. Filing pauses work and
            payouts at once; the client still adds their own receiving QR.
          </p>
          <div>
            <Button variant="secondary" disabled={busy} onClick={onFile}>
              File a refund for the client
            </Button>
          </div>
        </div>
      ) : refunds?.some((refund) => refund.kind === "delivery_pin" && refundIsActive(refund)) ? (
        <p className="text-caption text-text-muted m-0">
          The delivery-fee credit is still open. Finish paying it before filing another
          refund on this order; only one can be open at a time.
        </p>
      ) : canFileRefund(order, refunds) && late ? (
        <p className="text-caption text-text-muted m-0">
          The complaint deadline has passed. Super Admin files and decides late refund
          cases.
        </p>
      ) : null}
    </div>
  );
}
