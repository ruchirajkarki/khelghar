"use client";
/** The forms that appear both on a page and in the side panel. */
import type { GameMode } from "@khelghar/platform/db/schema";
import Link from "next/link";
import { useId, useState } from "react";
import { BAN_LENGTHS } from "@/lib/action-state";
import { setGameAccess } from "@/lib/game-actions";
import { MODE_HELP, MODE_LABEL } from "@/lib/managed-games";
import { banPlayer, closeReport } from "@/lib/player-actions";
import { ActionForm } from "./action-form";
import { Choice, labelClass } from "./bits";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

export function BanForm({
  userId,
  name,
  reportId = 0,
  onDone,
}: {
  userId: string;
  name: string;
  /** Banning because of this report marks it handled. */
  reportId?: number;
  onDone?: () => void;
}) {
  const id = useId();
  return (
    <ActionForm
      action={banPlayer}
      hidden={{ userId, reportId }}
      submit="Ban player"
      confirm={`Yes, ban ${name}`}
      className="space-y-4"
      onDone={onDone}
    >
      {reportId > 0 && (
        <p className="text-sm text-muted-foreground">
          Banning because of report #{reportId}, which is then marked handled.
        </p>
      )}
      <div>
        <label htmlFor={id} className={labelClass}>
          Reason (the player sees this)
        </label>
        <Textarea id={id} name="reason" rows={2} maxLength={300} required className="mt-1" />
      </div>
      <fieldset>
        <legend className={labelClass}>How long</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {BAN_LENGTHS.map((b) => (
            <Choice key={b.days} name="days" value={b.days} defaultChecked={b.days === 7}>
              {b.label}
            </Choice>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-muted-foreground">It also signs them out on every device.</p>
    </ActionForm>
  );
}

export function GameAccessForm({
  slug,
  mode,
  note,
  groupIds,
  groups,
}: {
  slug: string;
  mode: GameMode;
  note: string | null;
  groupIds: number[];
  groups: { id: number; name: string }[];
}) {
  const id = useId();
  const [picked, setPicked] = useState<GameMode>(mode);
  return (
    <ActionForm action={setGameAccess} hidden={{ slug }} submit="Save" className="space-y-5">
      <fieldset
        onChange={(e) => {
          const t = e.target as unknown as HTMLInputElement;
          if (t.name === "mode") setPicked(t.value as GameMode);
        }}
      >
        <legend className="sr-only">Who can play</legend>
        <div className="flex flex-wrap gap-2">
          {(["on", "groups", "off"] as const).map((m) => (
            <Choice key={m} name="mode" value={m} defaultChecked={m === mode}>
              {MODE_LABEL[m]}
            </Choice>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{MODE_HELP[picked]}</p>
      </fieldset>
      {/* Hidden, not removed: saving another mode keeps the ticked groups and the note. */}
      <fieldset hidden={picked !== "groups"}>
        <legend className={labelClass}>Groups that can play it</legend>
        {groups.length === 0 ? (
          <p className="mt-1 text-sm">
            No groups yet.{" "}
            <Link href="/groups" className="underline underline-offset-2">
              Make one
            </Link>
            , like “Beta testers”.
          </p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-2">
            {groups.map((g) => (
              <Choice
                key={g.id}
                type="checkbox"
                name="groups"
                value={g.id}
                defaultChecked={groupIds.includes(g.id)}
              >
                {g.name}
              </Choice>
            ))}
          </div>
        )}
      </fieldset>
      <div hidden={picked !== "off"}>
        <label htmlFor={id} className={labelClass}>
          Note for players (optional)
        </label>
        <Input
          id={id}
          name="note"
          maxLength={300}
          defaultValue={note ?? ""}
          placeholder="Back after the Dashain update"
          className="mt-1"
        />
      </div>
    </ActionForm>
  );
}

export function HandleReport({ id, onDone }: { id: number; onDone?: () => void }) {
  const noteId = useId();
  return (
    <div className="flex flex-col gap-2">
      <ActionForm
        action={closeReport}
        hidden={{ reportId: id, status: "resolved" }}
        submit="Mark handled"
        className="space-y-2"
        onDone={onDone}
      >
        <label htmlFor={noteId} className="sr-only">
          What was done
        </label>
        <Input id={noteId} name="note" maxLength={300} placeholder="What was done (optional)" />
      </ActionForm>
      <ActionForm
        action={closeReport}
        hidden={{ reportId: id, status: "dismissed" }}
        submit="Dismiss"
        variant="ghost"
        onDone={onDone}
      />
    </div>
  );
}
