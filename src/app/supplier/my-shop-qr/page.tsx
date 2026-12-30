"use client";

import { useEffect, useState } from "react";
import { notFound } from "next/navigation";
import { FileText, Gift, LockKeyhole, ScanQrCode, type LucideIcon } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

import { SignDownloads, signLabels } from "@/components/shop-codes/SignDownloads";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { ownerShopCode } from "@/lib/api/shop-codes";
import type { ShopCode } from "@/lib/api/types";
import { usePreviewOwnerShop } from "@/lib/auth/design-preview";

export default function MyShopQrPage() {
  const shopId = usePreviewOwnerShop();
  if (!shopId) return notFound();
  return <CounterSign key={shopId} shopId={shopId} />;
}

function InfoRow({
  icon: Icon,
  title,
  detail,
  count,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  count?: number;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Icon aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <strong className="text-body">{title}</strong>
        <p className="text-caption text-text-secondary m-0">{detail}</p>
      </div>
      {count != null && (
        <strong className="gg-sign-success bg-success/10 rounded-field px-3 py-1 tabular-nums">
          {count}
        </strong>
      )}
    </div>
  );
}

function CounterSign({ shopId }: { shopId: string }) {
  const [shop, setShop] = useState<ShopCode | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [requestFailed, setRequestFailed] = useState(false);

  useEffect(() => {
    let active = true;
    ownerShopCode(shopId, "read").then(
      (result) => {
        if (active) setShop(result);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, shopId]);

  async function requestSign() {
    if (requesting || shop?.signStatus !== "not_ordered") return;
    setRequesting(true);
    setRequestFailed(false);
    try {
      setShop(await ownerShopCode(shopId, "request"));
    } catch {
      setRequestFailed(true);
    } finally {
      setRequesting(false);
    }
  }

  if (failed)
    return (
      <ErrorState
        title="Your shop QR is unavailable"
        body="Only approved shops have a counter code. Check your connection and try again."
        action={
          <Button
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        }
      />
    );
  if (!shop) return <LoadingBlock label="Loading your shop QR…" />;

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-5">
      <p className="text-body text-text-secondary m-0 lg:col-span-2">For your counter</p>
      <div className="bg-action-yellow text-action-yellow-on flex min-w-0 flex-col items-center justify-center gap-1 rounded-[24px] p-4 text-center">
        <div className="relative">
          <QRCodeSVG
            value={shop.url}
            title={`Shop QR for ${shop.code}`}
            level="H"
            marginSize={4}
            size={180}
            className="rounded-2xl lg:size-[270px]"
          />
          <div
            aria-hidden
            className="bg-action-yellow absolute top-1/2 left-1/2 grid aspect-square w-[16%] -translate-1/2 grid-cols-3 gap-[7%] rounded-[20%] p-[2%]"
          >
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="rounded-full bg-black" />
            ))}
          </div>
        </div>
        <strong className="text-body-lg mt-2 max-w-full [overflow-wrap:anywhere]">
          {shop.shopName}
        </strong>
        <strong className="text-[26px] leading-8 tracking-wide">{shop.code}</strong>
        {shop.paused && <span className="text-body">Code paused</span>}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="gg-card-flush">
          <InfoRow
            icon={LockKeyhole}
            title="This code never changes"
            detail="Your sign keeps working even if you move or change your name."
          />
        </div>
        <div className="gg-card-flush divide-outline-subtle divide-y">
          <InfoRow
            icon={ScanQrCode}
            title="Scans this week"
            detail="Includes repeat scans and closed hours"
            count={shop.stats.scansThisWeek}
          />
          <InfoRow
            icon={FileText}
            title="Orders from your QR"
            detail="In-store orders"
            count={shop.stats.orders}
          />
          <InfoRow
            icon={Gift}
            title="New GRIDGO users"
            detail="New clients who first scanned here"
            count={shop.stats.newUsers}
          />
        </div>
        <Dialog>
          <DialogTrigger render={<Button fullWidth variant="primary" />}>
            Download for printing
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>The counter sign</DialogTitle>
            <DialogDescription>
              Print at actual size. Keep the white border.
            </DialogDescription>
            <SignDownloads code={shop.code} shopId={shopId} />
          </DialogContent>
        </Dialog>
        {shop.signStatus === "not_ordered" ? (
          <Button
            fullWidth
            onClick={() => void requestSign()}
            disabled={requesting}
            className="h-auto whitespace-normal border-text-primary"
          >
            {requesting ? "Requesting…" : "Order an official GRIDGO sign"}
          </Button>
        ) : (
          <p className="text-body m-0 text-center" role="status">
            Official sign · {signLabels[shop.signStatus]}
          </p>
        )}
        {requestFailed && (
          <p role="alert" className="text-error m-0">
            Could not confirm the request. Try again.
          </p>
        )}
      </div>
    </div>
  );
}
