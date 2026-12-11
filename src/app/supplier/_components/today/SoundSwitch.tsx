"use client";

import { useSyncExternalStore } from "react";

import { Switch } from "@/components/ui/switch";
import {
  readNotificationSoundEnabled,
  subscribeNotificationSoundEnabled,
  writeNotificationSoundEnabled,
} from "@/lib/live/notificationSound";
import { cn } from "@/lib/utils";

/** Today's sound switch: the Desk chime on this browser, on or off. */
export function SoundSwitch({ className }: { className?: string }) {
  const enabled = useSyncExternalStore(
    subscribeNotificationSoundEnabled,
    readNotificationSoundEnabled,
    () => true,
  );
  return (
    <section
      aria-labelledby="alerts-heading"
      className={cn("gg-card flex shrink-0 items-center justify-between gap-3 px-4 py-3", className)}
      data-testid="today-sound"
    >
      <div className="flex min-w-0 flex-col">
        <h2
          id="alerts-heading"
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          Sound for new jobs
        </h2>
        <p className="text-caption text-text-muted m-0">
          {enabled ? "Plays on this computer" : "Off here. New jobs still show on the bell."}
        </p>
      </div>
      <Switch
        checked={enabled}
        aria-labelledby="alerts-heading"
        onCheckedChange={(next) => writeNotificationSoundEnabled(Boolean(next))}
      />
    </section>
  );
}
