"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Panel } from "@/components/ui/panel";
import { formatTime } from "@/lib/dates";
import { roomsInUseQuery } from "@/lib/query/dashboard";
import { qk } from "@/lib/query/keys";
import { useRoomAccessChanges } from "@/lib/supabase/use-room-access-changes";
import { formatCount } from "@/lib/table-params";

/** Dashboard · Rooms in use now (owner, 09-12-2026, live): who is checked in
 *  where. A check-in or check-out anywhere in the client reloads this panel
 *  only (its own TanStack query), not the whole dashboard. */
export function RoomsInUse({ orgId, timeZone }: { orgId: string; timeZone: string }) {
  const queryClient = useQueryClient();
  const { rooms, totalRooms } = useQuery(roomsInUseQuery(orgId)).data ?? { rooms: [], totalRooms: 0 };
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [live, setLive] = useState(false);
  useRoomAccessChanges(orgId, () => {
    setLive(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void queryClient.invalidateQueries({ queryKey: qk.roomsInUse(orgId) }), 400);
  });
  const people = rooms.reduce((n, r) => n + r.people.length, 0);

  return (
    <Panel
      title="Rooms in use now"
      action={
        <Link href="/admin/locations/rooms" className="text-small">
          All rooms
        </Link>
      }
    >
      <p className="text-small text-text-2">
        {formatCount(rooms.length)} of {formatCount(totalRooms)} {totalRooms === 1 ? "room" : "rooms"} in use · {formatCount(people)}{" "}
        {people === 1 ? "person" : "people"} checked in
        <span className="sr-only" aria-live="polite">
          {live ? " (updated)" : ""}
        </span>
      </p>
      {rooms.length === 0 ? (
        <p className="text-small text-text-3">Nobody is checked in right now.</p>
      ) : (
        <ul className="flex flex-col">
          {rooms.slice(0, 8).map((r) => (
            <li key={r.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
              <Link href={`/admin/locations/rooms/${encodeURIComponent(r.code)}`} className="truncate text-cell font-medium">
                {r.name}
              </Link>
              <span className="text-small text-text-3">{r.place}</span>
              <span className="text-small text-text-2">
                {r.people
                  .map((p) => `${p.name}${p.role === "guest" ? " (guest)" : ""}, since ${formatTime(p.since, timeZone)}`)
                  .join(" · ")}
              </span>
            </li>
          ))}
          {rooms.length > 8 && <li className="pt-2 text-small text-text-3">and {formatCount(rooms.length - 8)} more</li>}
        </ul>
      )}
    </Panel>
  );
}
