"use client";
/** Ctrl+K: jump to a page, a live room, a game or a player. */
import { useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { gameLabel, plural, tableMode } from "@/lib/format";
import { MODE_LABEL } from "@/lib/managed-games";
import { getJson, useLive } from "@/lib/use-live";
import { NAV } from "./nav";
import { useOpenPanel } from "./side-panel";
import { Button } from "./ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui/command";

interface Found {
  players: { id: string; name: string; email: string; banned: boolean | null }[];
}

export function Search() {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { live } = useLive();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Wait for a pause in typing before asking the server.
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 200);
    return () => clearTimeout(t);
  }, [typed]);

  const players = useQuery({
    queryKey: ["search", q],
    queryFn: ({ signal }) => getJson<Found>(`/api/search?q=${encodeURIComponent(q)}`, signal),
    enabled: open && q.length >= 2,
  });

  const go = (then: () => void) => {
    setOpen(false);
    setTyped("");
    then();
  };
  const words = typed.trim().toLowerCase();
  const has = (...text: string[]) => text.some((t) => t.toLowerCase().includes(words));
  const pages = NAV.filter((n) => has(n.label));
  const games = words ? live.games.filter((g) => has(g.name, g.slug)).slice(0, 6) : [];
  const rooms =
    words && live.rooms.ok
      ? live.rooms.rooms
          .filter((r) => has(r.roomId, gameLabel(r.game), ...r.players.map((p) => p.name)))
          .slice(0, 6)
      : [];
  // Wait for the answer to what is typed now, not to the previous letters.
  const found = q === typed.trim() && q.length >= 2 ? (players.data?.players ?? []) : [];
  const searching = words.length >= 2 && (q !== typed.trim() || players.isFetching);

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="justify-start gap-2 font-normal text-muted-foreground sm:w-72"
      >
        <SearchIcon aria-hidden />
        <span className="max-sm:sr-only">Search players, games, rooms</span>
        <kbd className="ml-auto hidden font-sans text-xs sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Find a player, game, room or page"
      >
        {/* We filter ourselves: players come from the server already matched. */}
        <Command shouldFilter={false}>
          <CommandInput
            value={typed}
            onValueChange={setTyped}
            placeholder="Name, email, game or room code"
          />
          <CommandList>
            <CommandEmpty>
              {searching ? "Searching…" : players.isError ? "Search failed." : "Nothing found."}
            </CommandEmpty>
            {found.length > 0 && (
              <CommandGroup heading="Players">
                {found.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={`player-${p.id}`}
                    onSelect={() => go(() => router.push(`/players/${p.id}`))}
                  >
                    <span>{p.name}</span>
                    <span className="truncate text-muted-foreground">{p.email}</span>
                    {p.banned && <span className="ml-auto text-destructive">Banned</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {rooms.length > 0 && (
              <CommandGroup heading="Live rooms">
                {rooms.map((r) => (
                  <CommandItem
                    key={r.roomId}
                    value={`room-${r.roomId}`}
                    onSelect={() => go(() => openPanel({ kind: "room", id: r.roomId }))}
                  >
                    <span>{gameLabel(r.game)}</span>
                    <span className="font-mono text-muted-foreground">{r.roomId}</span>
                    <span className="ml-auto text-muted-foreground">
                      {tableMode(r.mode)}, {plural(r.clients, "person", "people")}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {games.length > 0 && (
              <CommandGroup heading="Games">
                {games.map((g) => (
                  <CommandItem
                    key={g.slug}
                    value={`game-${g.slug}`}
                    onSelect={() => go(() => router.push(`/games/${g.slug}`))}
                  >
                    <span>{g.name}</span>
                    <span className="ml-auto text-muted-foreground">{MODE_LABEL[g.mode]}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {pages.length > 0 && (
              <CommandGroup heading="Pages">
                {pages.map((n) => (
                  <CommandItem
                    key={n.href}
                    value={`page-${n.href}`}
                    onSelect={() => go(() => router.push(n.href))}
                  >
                    <n.icon aria-hidden />
                    {n.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
