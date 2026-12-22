"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { BanForm, HandleReport } from "@/components/forms";
import { useOpenPanel } from "@/components/side-panel";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { useLive } from "@/lib/use-live";

/** Re-reads the inbox when a report comes in or another moderator closes one. */
export function KeepFresh({ pin }: { pin?: string }) {
  const router = useRouter();
  const { live } = useLive();
  const now = `${live.openReports}|${live.reports.map((r) => r.id)}`;
  const seen = useRef(now);

  // With no report in the address, wide screens show the first one. Put it in the
  // address, so a refresh can't swap in another report just before a click.
  useEffect(() => {
    if (pin && window.matchMedia("(min-width: 64rem)").matches)
      router.replace(pin, { scroll: false });
  }, [pin, router]);

  useEffect(() => {
    if (seen.current === now) return;
    seen.current = now;
    router.refresh();
  }, [now, router]);
  return null;
}

/** The report forms; once one worked, the next report opens. */
export function HandleHere({ id, next }: { id: number; next: string }) {
  const router = useRouter();
  return <HandleReport id={id} onDone={() => router.replace(next)} />;
}

export function BanHere({
  userId,
  name,
  reportId,
  next,
}: {
  userId: string;
  name: string;
  reportId: number;
  next: string;
}) {
  const router = useRouter();
  return (
    <BanForm userId={userId} name={name} reportId={reportId} onDone={() => router.replace(next)} />
  );
}

/** Shown while the table the report came from is still being played. */
export function TableStillOpen({ game, code }: { game: string; code: string }) {
  const { live } = useLive();
  const open = useOpenPanel();
  const room = live.rooms.ok
    ? live.rooms.rooms.find((r) => r.roomId === code && r.game === game)
    : undefined;
  if (!room) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3 text-sm">
      <p>This table is still open, with {plural(room.clients, "person", "people")} connected.</p>
      <Button variant="outline" size="sm" onClick={() => open({ kind: "room", id: code })}>
        Look at the table
      </Button>
    </div>
  );
}
