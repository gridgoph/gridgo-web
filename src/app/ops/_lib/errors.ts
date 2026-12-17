/**
 * Plain recovery copy from API errors for Operations screens.
 * Branch on `kind` / `code` — never string-match the server's message.
 */

import { isApiError } from "@/lib/api/client";
import { PLATFORM_CONSTRAINT_COPY } from "@/lib/api/constraints";
import { RIDER_SHARE_INVALID } from "@/lib/delivery-split";
import { manilaWhen } from "@/lib/operating-hours";

/** Codes worth naming precisely, because each has a different way out. */
const CODE_COPY: Record<string, string> = {
  payment_not_pending: PLATFORM_CONSTRAINT_COPY.payment_not_pending.guidance,
  balance_not_required: PLATFORM_CONSTRAINT_COPY.balance_not_required.guidance,
  payment_rejection_reason_required:
    "Say what was wrong with the payment. The client only gets your reason to work from.",
  cancellation_reason_required:
    "Say why this order is being cancelled. The client reads your reason.",
  cancellation_reason_invalid:
    "Write the reason as plain text of at most 2,000 characters.",
  payment_decision_pending:
    "A payment receipt is waiting for review. Decide that receipt first before cancelling.",
  payment_confirmed_refund_required:
    "A payment is already confirmed on this order. Cancel it through a refund request instead.",
  payment_order_cancelled:
    "This order is cancelled. This payment receipt cannot be decided here and must be reconciled by hand.",
  basket_payment_unavailable:
    "A group in this basket was cancelled, so this basket can no longer accept payment.",
  group_shop_decision_pending:
    "The host is reviewing a replacement shop for this group order. Wait for that decision first.",
  cash_governed_handover_required:
    "Cash on delivery orders follow the cash handover route and cannot be changed here.",
  cash_route_required:
    "Cash on delivery orders follow the cash handover route.",
  payment_already_confirmed:
    "This installment was already confirmed, and confirmed money cannot be reversed here. Reconcile it with the wallet by hand instead.",
  assignment_notification_required:
    PLATFORM_CONSTRAINT_COPY.assignment_notification_required.guidance,
  payout_held: PLATFORM_CONSTRAINT_COPY.payout_held.guidance,
  pof_required: PLATFORM_CONSTRAINT_COPY.pof_required.guidance,
  milestone_not_reached: PLATFORM_CONSTRAINT_COPY.milestone_not_reached.guidance,
  issue_window_closed: PLATFORM_CONSTRAINT_COPY.issue_window_closed.guidance,
  pickup_escalation_open: PLATFORM_CONSTRAINT_COPY.pickup_escalation_open.guidance,
  verification_not_approved: PLATFORM_CONSTRAINT_COPY.verification_not_approved.guidance,
  supplier_not_approved: PLATFORM_CONSTRAINT_COPY.verification_not_approved.guidance,
  rider_not_approved: PLATFORM_CONSTRAINT_COPY.verification_not_approved.guidance,
  rider_documents_incomplete:
    "This rider still needs a current driver's licence on file before they can be approved.",
  document_expired:
    "This rider's driver's licence has expired. They need to replace it before you can approve.",
  approval_state_conflict:
    "This rider has not finished sending their application. Ask them to submit it from the rider app, then try again.",
  approval_case_stale: "This approval was updated. Refresh and review it again.",
  note_required: "Add a note for the record before reinstating this account.",
  claim_hold_active:
    "A claim is holding payouts on this order. Clear the claim before it is packed or moved to ready for dispatch.",
  service_not_restorable:
    "One of the ticked service lines was not suspended with this account, so reinstating cannot bring it back. Refresh, then review that line on the Service lines tab.",
  escalation_already_resolved:
    "Someone has already given an instruction on this escalation. Refresh to see it.",
  escalation_closed:
    "Someone has already given an instruction on this escalation. Refresh to see it.",
  resolution_required:
    "Write the instruction. The rider is waiting at the shop and this is what they act on.",
  production_override_reason_required:
    "Write why you are forcing this step. The note is kept in the audit log.",
  production_override_reason_code_required:
    "Choose why you are forcing this step, then try again.",
  production_override_reason_too_long:
    "Shorten the note to 2,000 characters or fewer.",
  // Finished-work review (SHOP_HANDOVER_API.md).
  production_review_note_required:
    "Write what the shop needs to fix. It cannot be sent back without a reason.",
  invalid_production_review: "Choose Approve or Send back, then try again.",
  production_review_not_available:
    "Someone has already reviewed these photos, or the shop is no longer waiting. Refresh to see where it stands.",
  finished_product_photo_required:
    "A photo in this submission is no longer on file, so it cannot be reviewed. Ask the shop to send its photos again.",
  production_finished_required:
    "The shop has not sent photos of the finished work yet.",
  production_review_required:
    "The finished work has not been approved yet.",
  handover_flow_not_available:
    "This order follows the older handover, so it has no finished-work review. Refresh the order.",
  production_photo_required:
    "The shop has not sent a progress photo. Move the job on with a written reason instead.",
  production_penalty_pending:
    "This order was finished late and its late-production deduction has not been worked out yet. It is settled within a minute or so; refresh, then release the reduced share.",
  production_deadline_not_missed:
    "This job is no longer open and overdue, so there is nothing to record. Refresh to see where it stands.",
  supplier_not_found: "That account is not a shop, so it has no late jobs to show.",
  production_photo_upload_not_allowed:
    "This job has left production, so it no longer takes progress photos. Refresh the order.",
  file_check_reason_required:
    "Say what the client needs to fix. The file cannot be sent back without a reason.",
  // Prohibited items at the file check (ORDER_MATCH_API.md).
  prohibited_item_before_production_only:
    "Production has already started on this order, so it can no longer be held or cancelled from the file check.",
  prohibited_item_file_check_required:
    "This order is no longer at the file check. Refresh to see where it stands.",
  prohibited_item_hold:
    "This order is on hold for a prohibited item. Release the hold or cancel it from the Quality check row first.",
  prohibited_item_refund_required:
    "This order was paid, so it is cancelled through a full refund. Use Cancel with a full refund.",
  prohibited_item_full_refund_required:
    "A prohibited-item cancellation refunds everything the client paid, with nothing kept for the shop or rider. Preview the settlement again at the full amount.",
  shop_recovery_pending:
    "This order is already waiting on a replacement or a refund. Refresh to see where it stands.",
  shop_cancel_not_available:
    "The rider has already collected this order, so the shop can no longer drop it.",
  shop_recovery_requires_operations:
    "A share was already paid to the shop, so this order needs your decision before anything moves.",
  shop_acceptance_expired:
    "The shop's hour to accept has passed. GRIDGO is offering the client a replacement or a refund.",
  shop_late_not_eligible:
    "This order is not late enough to move for lateness: its ready-by has not passed and it is not marked for reassignment. Pick another cause or wait.",
  invalid_shop_recovery_cause: "Pick why the order is moving: the shop is late, GRIDGO, or the client.",
  shop_recovery_reason_required: "Write why the order is moving, in 1 to 2,000 characters.",
  shop_recovery_not_available:
    "This order has no shop to move it from, or it is past the point a shop can be changed. Refresh to see where it stands.",
  invalid_shop_move_cover:
    "Set GRIDGO's cover from 0% to 100% of the original service fee, in whole hundredths of a percent.",
  reschedule_resolution_unavailable:
    "This deadline request is no longer waiting on Operations. Refresh to see its outcome.",
  reschedule_fulfillment_stopped:
    "Work on this order is paused by a declined deadline request. Resolve the request first.",
  invalid_reschedule_reason: "Write the resolution in 1 to 2,000 characters.",
  invalid_hub_pickup: "Enter the pick-up fee as a whole amount of 0 or more.",
  invalid_hub_pickup_schedule:
    "Check the hub hours: closing after opening, no overlaps on a day, and closures with a first and last day.",
  transition_not_allowed:
    "That step is not available from where this order is now. Refresh and take the action the order offers.",
  payment_method_not_allowed:
    "Only digital QR payment exists on this platform. Cash on delivery was withdrawn.",
  payment_route_retired:
    "Pilot Credits can no longer pay for an order. Grants and balances still exist, but the client pays by QR transfer.",
  order_not_found: "That order was not found. Refresh the queue.",
  invalid_rider_commission_rate: RIDER_SHARE_INVALID,
  invalid_delivery_fee_bands:
    "The API holds a different set of delivery zones from this screen. Reload the page, then set the limits and prices again.",
  invalid_downpayment_percent:
    "Checkout takes either the full amount or 75% now and 25% before delivery. Choose one of the two.",
  promise_outside_business_hours:
    "Promise a Monday–Friday time from 8:00 am up to, but not including, 5:00 pm Philippine time.",
  invalid_physical_invoice:
    "Choose a date and a time for the paper invoice, then set the promise.",
  physical_invoice_not_found:
    "This order no longer has a paper-invoice request. Refresh the order.",
  // Client refunds (gridgo-api/docs/REFUNDS_API.md § Refusals).
  refund_window_closed:
    "The filing window has closed. Super Admin files and decides late refund cases.",
  refund_super_admin_required:
    "This refund was filed after the complaint deadline, so Super Admin decides it.",
  refund_requires_super_admin:
    "That settlement would take back money already paid to the shop or earned by the rider. There is no override. Refer the remedy to Super Admin.",
  refund_exceeds_available_funds:
    "That is more than the money GRIDGO still holds for this order. There is no override. Refer anything larger to Super Admin.",
  refund_no_available_funds:
    "No money is left to return on this order. Refer the client's remedy to Super Admin.",
  refund_amount_mismatch:
    "The figures moved since the preview. Preview the settlement again and approve the new total.",
  refund_collection_reconciliation_required:
    "A payment on this order is not settled yet. Confirm or reject the submitted payment first, then preview again.",
  refund_payment_not_verified:
    "No confirmed payment exists on this order, so there is nothing to refund yet.",
  refund_fulfillment_stopped:
    "This order is stopped for a refund. Resolve the refund before continuing work on it.",
  refund_already_open:
    "This order already has an open refund request. Work that one instead.",
  refund_stale:
    "Someone else changed this refund while you were reading it. Reload it and check again.",
  // Delivery pin (DELIVERY_PIN_API.md).
  delivery_pin_stale:
    "The delivery pin changed while you were reading it. The order has been reloaded; check it again.",
  delivery_pin_payment_mismatch:
    "The amount must be exactly the pin's fee difference. Check the transfer against it.",
  delivery_pin_payment_unavailable:
    "No pin payment is waiting any more. Someone may already have decided it; the order has been reloaded.",
  delivery_pin_payment_pending:
    "The client's pin payment is waiting on Operations. Verify or reject it before a rider is assigned.",
  delivery_pin_money_reconciliation_required:
    "This order's money needs reconciling first: a payment is still pending, or a refund is already open. Resolve that, then decide the pin payment.",
  delivery_pin_idempotency_conflict:
    "This decision was already sent with different details. Reload the order and decide again.",
  delivery_pin_locked:
    "The delivery pin can no longer change on this order.",
  invalid_delivery_pin_request:
    "Write a reason of up to 2,000 characters, then try again.",
  // Change requests (ORDER_CHANGES_API.md).
  change_request_stale:
    "The change request moved on while you were reading it. The order has been reloaded; check it again.",
  change_payment_unavailable:
    "No change payment is waiting any more. Someone may already have decided it; the order has been reloaded.",
  change_payment_mismatch:
    "The amount must be exactly what the client owes for the change. Check the transfer against it.",
  change_payment_reference_used:
    "That transfer reference is already recorded against another payment. Reject this one and ask the client for the right transfer.",
  change_request_idempotency_conflict:
    "This decision was already sent with different details. Reload the order and decide again.",
  change_request_window_closed:
    "The job has moved past production, so this change can no longer be applied. Reject the payment or reconcile it by hand.",
  change_request_supplier_changed:
    "The order has a different shop now, so this change cannot be applied. Reject the payment or reconcile it by hand.",
  change_deadline_stale:
    "The order's dates changed since the shop asked, so this change cannot be applied as it stands.",
  change_deadline_operations_required:
    "A late-production deduction applies to this order, so this time change needs reconciling by hand.",
  change_payment_pending:
    "A client's payment for a change is waiting. Verify or reject it on the Special instructions row first.",
  change_payment_reconciliation_required:
    "A paid change belongs to this order's shop. Reconcile it before the order moves to another shop.",
  invalid_change_request:
    "Write a reason of up to 2,000 characters, then try again.",
  supplement_payout_amount_mismatch:
    "The transfer must be this share plus every paid change extra. Reload the order and release again.",
  supplement_payout_receipt_required:
    "This share includes a paid change extra, so it needs the wallet receipt and its reference.",
  refund_idempotency_conflict:
    "This action was already sent with different details. Reload the refund and start again.",
  refund_destination_locked:
    "A transfer is reserved or unconfirmed, so the receiving account cannot change now.",
  refund_destination_stale:
    "The client's receiving QR changed. Reload, verify the current one, then reserve again.",
  refund_destination_verification_required:
    "Open the client's receiving QR and confirm the wallet shows the same name before marking it reviewed.",
  refund_complaint_not_substantiated:
    "A complaint needs substantiating evidence before it can be reviewed. If it has none, reject it with a reason.",
  refund_work_stop_required:
    "Confirm that production and delivery have stopped before approving.",
  refund_payment_reserved:
    "Another payer already reserved this transfer. Do not send money. Reload to see who.",
  refund_payer_required:
    "Only the person who reserved this transfer, or Super Admin, can record or reconcile it.",
  refund_payment_attempt_required:
    "Reserve the transfer first. If money was already sent, record that same transfer; never send again.",
  refund_duplicate_transfer:
    "That wallet reference is already recorded against a refund. Reconcile the original transfer; do not send a second one.",
  refund_payment_mismatch:
    "Record the exact reserved transfer and amount. Reload the refund and try again.",
  refund_no_transfer_confirmation_required:
    "Confirm that no money left the wallet before freeing this refund for another attempt.",
  invalid_refund_paid_at:
    "Enter when the wallet sent the money. It cannot be in the future.",
  invalid_refund_file:
    "Upload the screenshot again. It must be a JPEG, PNG or WebP you uploaded yourself.",
  refund_supplier_payout_not_pending:
    "No shop settlement payout is waiting on this refund. Reload it.",
  refund_supplier_payout_amount_mismatch:
    "Pay the shop exactly the agreed settlement amount. Reload and try again.",
  refund_supplier_destination_verification_required:
    "The shop's receiving QR changed or was not verified. Reload, check the current QR, then record the payment.",
  refund_supplier_transfer_evidence_required:
    "Add the wallet reference and the transfer screenshot. Both are required.",
  refund_supplier_reconciliation_required:
    "This order has no shop to owe a settlement to. Reconcile it with Super Admin before approving.",
  refund_state_conflict:
    "This refund has moved on since you opened it. Reload it and take the step it shows now.",
  supplier_principal_not_collected:
    "The client's confirmed payments do not cover this share yet. Confirm the payment first, then release it.",
  supplier_payout_paused:
    "This shop's payouts are paused. Check its payout account and verification, then try again once the pause ends.",
  supplier_payout_account_required:
    "This shop has no confirmed payout account. Ask its owner to add one in the supplier app under Account, then Where you get paid.",
  shop_owner_claim_required:
    "Nobody has claimed this shop as its owner yet. The owner has to claim it before GRIDGO can pay it.",
  review_data_money_forbidden:
    "This is a test order, so no real money can move on it.",
  refund_settlement_payout_hold:
    "A refund settlement replaced this order's remaining shares. Pay what the shop is still owed as the settlement payout.",
  refund_not_found: "That refund request was not found. Refresh the inbox.",
  test_operations_forbidden:
    "Not available for test operations. This step works with real customers, shops or riders.",
};

export function opsErrorMessage(err: unknown, fallback: string): string {
  if (!isApiError(err)) return fallback;

  // Manual work on a new order waits for operating hours (OPERATING_HOURS_API.md).
  if (err.code === "outside_operating_hours") {
    const at = err.detail("scheduledReviewAt");
    return typeof at === "string" && Number.isFinite(Date.parse(at))
      ? `GRIDGO is closed, so this waits for operating hours. Try again from ${manilaWhen(at)}.`
      : "GRIDGO is closed, so this waits for operating hours. Try again when it opens.";
  }

  // A shop's own dispatch hours (SHOP_HOURS_API.md): the API says when.
  if (err.code === "outside_shop_hours") {
    const at = err.detail("nextDispatchAt");
    return typeof at === "string" && Number.isFinite(Date.parse(at))
      ? `The shop is closed for dispatch. Assign a rider from ${manilaWhen(at)}.`
      : "The shop is closed for dispatch. Assign a rider when it opens.";
  }

  if (Object.hasOwn(CODE_COPY, err.code)) return CODE_COPY[err.code];

  switch (err.kind) {
    case "unauthorized":
      return "Your session expired. Sign in again to carry on.";
    case "forbidden":
      return "This action is restricted to Operations and Super Admin.";
    case "not_found":
      return "That record was not found. Refresh and try again.";
    case "conflict":
      return "The platform refused this change because the record moved on. Refresh and review where it stands now.";
    case "validation":
      return "Check the details you entered and try again.";
    case "server":
      return "The API failed processing this request. Retry in a moment.";
    default:
      return fallback;
  }
}
