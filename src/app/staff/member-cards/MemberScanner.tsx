"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OrganizationLogo } from "@/components/organization-partners/OrganizationLogo";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/lib/api/client";
import { boothLogo, scanMemberCard, type MemberCard } from "@/lib/api/member-cards";
import { formatPhp } from "@/lib/format";
import { dayWords, lastPerkDay } from "@/lib/organization-partners";

const invalid =
  "This code is invalid, expired or already used. Ask the member to show a fresh QR.";
export function MemberScanner({ onDenied }: { onDenied: () => void }) {
  const [camera, setCamera] = useState(false);
  const [card, setCard] = useState<MemberCard>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    if (!card) return;
    const timer = setTimeout(() => setCard(undefined), 60000);
    return () => clearTimeout(timer);
  }, [card]);

  const check = useCallback(
    async (token: string) => {
      if (inFlight.current) return;
      setCamera(false);
      setError("");
      setCard(undefined);
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return setError(invalid);
      inFlight.current = true;
      setBusy(true);
      try {
        const result = await scanMemberCard(token);
        if (result.status === "active") setCard(result);
        else setError(invalid);
      } catch (err) {
        if (isApiError(err) && [401, 403].includes(err.status)) onDenied();
        else if (isApiError(err) && err.code === "member_card_invalid") setError(invalid);
        else if (isApiError(err) && err.status === 404) setUnsupported(true);
        else
          setError(
            "Could not verify the card. Check the connection and scan a fresh QR.",
          );
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [onDenied],
  );
  const unavailable = useCallback(() => {
    setCamera(false);
    setError("Camera unavailable. Allow camera access or use a counter scanner.");
  }, []);
  if (unsupported)
    return <p role="status">This server does not support member card scans yet.</p>;
  if (busy) return <p role="status">Checking membership…</p>;
  if (card)
    return (
      <>
        <VerifiedCard card={card} />
        <Button variant="primary" onClick={() => setCard(undefined)}>
          Check another member
        </Button>
      </>
    );
  return (
    <section className="gg-card flex flex-col gap-4 p-5">
      <p className="text-body text-text-secondary">
        Scan the personal QR on the member’s screen. Each code works once. Checking a card
        uses no perk.
      </p>
      {error && (
        <p role="alert" className="text-body text-error">
          {error}
        </p>
      )}
      {camera ? (
        <>
          <Camera onCode={check} onError={unavailable} />
          <Button onClick={() => setCamera(false)}>Stop camera</Button>
        </>
      ) : (
        <>
          <Button
            variant="primary"
            onClick={() => {
              setError("");
              setCamera(true);
            }}
          >
            Scan with camera
          </Button>
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const input = event.currentTarget.elements.namedItem(
                "code",
              ) as HTMLInputElement;
              const token = input.value.trim();
              input.value = "";
              void check(token);
            }}
          >
            <Field>
              <FieldLabel htmlFor="code">Counter scanner</FieldLabel>
              <Input
                id="code"
                name="code"
                type="password"
                autoComplete="off"
                placeholder="Scan the member QR"
                required
              />
            </Field>
            <Button type="submit">Check</Button>
          </form>
        </>
      )}
    </section>
  );
}

function VerifiedCard({ card }: { card: MemberCard }) {
  const { perk } = card;
  return (
    <section
      role="status"
      className="flex flex-col gap-4 rounded-3xl bg-primary p-5 text-primary-foreground"
    >
      <div className="flex items-center gap-3">
        <OrganizationLogo
          name={card.label}
          fileId={card.logoFileId}
          resolve={boothLogo}
        />
        <div>
          <b>{card.organizationName || card.label}</b>
          <p>GRIDGO partner org</p>
        </div>
      </div>
      <div className="break-words">
        <h2 className="text-xl font-bold">{card.name}</h2>
        <p>Member ID {card.membershipId} · Active</p>
      </div>
      {perk ? (
        <div>
          <b>
            {"rateBps" in perk
              ? `${perk.rateBps / 100}% off printing + GRIDGO fee`
              : `Up to ${formatPhp(perk.amountMinor)} off`}
          </b>
          <p>
            {perk.left} of{" "}
            {"maxOrdersPerMonth" in perk
              ? `${perk.maxOrdersPerMonth} left this month`
              : `${perk.maxOrdersPerTerm} left this term`}
          </p>
          <p>Perk ends {dayWords(lastPerkDay(perk.validUntil))}</p>
          {!perk.available && <p>Perk unavailable</p>}
        </div>
      ) : (
        <p>No active perk</p>
      )}
    </section>
  );
}

function Camera({
  onCode,
  onError,
}: {
  onCode: (code: string) => void;
  onError: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let stopped = false,
      stream: MediaStream | undefined,
      timer: number | undefined;
    const player = video.current!;
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    async function start() {
      const { default: decode } = await import("jsqr");
      if (stopped) return;
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      if (stopped) return release();
      player.srcObject = stream;
      await player.play();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Camera unavailable");
      const read = () => {
        if (stopped) return;
        try {
          const size = Math.min(player.videoHeight, player.videoWidth);
          if (size && player.readyState >= 2) {
            const side = Math.min(640, size);
            canvas.width = canvas.height = side;
            ctx.drawImage(
              player,
              (player.videoWidth - size) / 2,
              (player.videoHeight - size) / 2,
              size,
              size,
              0,
              0,
              side,
              side,
            );
            const qr = decode(ctx.getImageData(0, 0, side, side).data, side, side);
            if (qr) return onCode(qr.data);
          }
          timer = window.setTimeout(read, 180);
        } catch {
          onError();
        }
      };
      read();
    }
    void start().catch(() => {
      if (!stopped) onError();
    });
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      release();
      player.srcObject = null;
    };
  }, [onCode, onError]);
  return (
    <video
      ref={video}
      playsInline
      muted
      aria-label="Member QR camera"
      className="aspect-square w-full rounded-2xl object-cover"
    />
  );
}
