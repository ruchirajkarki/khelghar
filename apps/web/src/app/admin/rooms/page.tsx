import Link from "next/link";
import { lobbyUi } from "@/components/lobby/ui";
import { requireStaff } from "@/lib/admin";
import { listLiveRooms } from "@/lib/internal";
import { can } from "@/lib/permissions";
import { ActionForm } from "../_ui/action-form";
import { ago, gameLabel } from "../_ui/format";
import { closeRoom } from "../actions";

export const metadata = { title: "Live rooms" };

const MODE: Record<string, string> = { solo: "Solo", private: "Private", quick: "Quick play" };

export default async function RoomsPage({
  searchParams,
}: {
  searchParams: Promise<{ closed?: string; game?: string }>;
}) {
  const sp = await searchParams;
  const staff = await requireStaff({ room: ["list"] });
  const result = await listLiveRooms();
  const mayClose = can(staff.role, { room: ["close"] });

  if (!result.ok) {
    return (
      <div className="mt-8 max-w-2xl">
        <p className={lobbyUi.error}>{result.message}</p>
        {result.reason === "not-configured" && (
          <p className="mt-4 text-sm text-muted">
            Put the same <code className="font-mono">KHELGHAR_INTERNAL_SECRET</code> in the
            site&apos;s and the game server&apos;s settings, then restart both. The same secret
            links reports to accounts.
          </p>
        )}
      </div>
    );
  }

  const rooms = [...result.rooms].sort(
    (a, b) => b.players.length - a.players.length || a.game.localeCompare(b.game),
  );
  const people = rooms.reduce((s, r) => s + r.players.length, 0);

  return (
    <div className="mt-8">
      {sp.closed && (
        <p
          role="status"
          className="mb-6 rounded-[5px] bg-surface px-4 py-2 text-sm ring-1 ring-line"
        >
          Closed {gameLabel(sp.game ?? "")} room <span className="font-mono">{sp.closed}</span>.
          Everyone at the table was disconnected.
        </p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p>
          <span className="font-heading text-2xl tabular-nums">{rooms.length}</span>{" "}
          <span className="text-muted">{rooms.length === 1 ? "room" : "rooms"} open,</span>{" "}
          <span className="font-heading text-2xl tabular-nums">{people}</span>{" "}
          <span className="text-muted">{people === 1 ? "person" : "people"} seated</span>
        </p>
        <Link href="/admin/rooms" className={lobbyUi.quietButton} prefetch={false}>
          Refresh
        </Link>
      </div>

      {rooms.length === 0 ? (
        <p className="mt-8 text-muted">No one is playing online right now.</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-medium">Game</th>
                <th className="py-2 pr-4 font-medium">Code</th>
                <th className="py-2 pr-4 font-medium">Mode</th>
                <th className="py-2 pr-4 font-medium">Seated</th>
                <th className="py-2 pr-4 font-medium">Opened</th>
                {mayClose && (
                  <th className="py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => (
                <tr key={r.roomId} className="border-b border-line align-top">
                  <td className="py-3 pr-4 font-semibold">{gameLabel(r.game)}</td>
                  <td className="py-3 pr-4 font-mono">{r.roomId}</td>
                  <td className="py-3 pr-4">
                    {MODE[r.mode] ?? r.mode}
                    {r.locked && <span className="text-muted">, playing</span>}
                  </td>
                  <td className="py-3 pr-4">
                    {r.players.length === 0 ? (
                      <span className="text-muted">
                        {r.clients ? `${r.clients} connected` : "empty"}
                      </span>
                    ) : (
                      <ul>
                        {r.players.map((p, i) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat across guests
                          <li key={`${p.name}-${i}`}>
                            {p.userId ? (
                              <Link
                                href={`/admin/players/${p.userId}`}
                                className="hover:text-accent"
                              >
                                {p.name}
                              </Link>
                            ) : (
                              <>
                                {p.name} <span className="text-muted">(guest)</span>
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-muted">{ago(r.createdAt)}</td>
                  {mayClose && (
                    <td className="py-3">
                      <ActionForm
                        action={closeRoom}
                        hidden={{ roomId: r.roomId, game: r.game }}
                        submit="Close"
                        confirm="Yes, close it"
                        submitClass={lobbyUi.quietButton}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-6 max-w-2xl text-sm text-muted">
        Closing a room disconnects everyone at the table and ends their game. Use it for a table
        that is abusive or stuck. Games outside the shared lobby show only how many are connected.
      </p>
    </div>
  );
}
