"use client";

import Link from "next/link";
import { useState } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NoticeToast } from "@/components/ui/notice-toast";
import { formatDate } from "@/lib/dates";
import type { UnitToRegister } from "@/lib/requisitions-server";
import { RegisterAssetDialog, type RegisterPlaces } from "../register-asset-dialog";

type Row = { unit: UnitToRegister; requisitionCode: string; title: string; givenTo: string; canRegister: boolean };

export function UnitsView({ units, places, today, timeZone }: { units: Row[]; places: RegisterPlaces; today: string; timeZone: string }) {
  const [open, setOpen] = useState<UnitToRegister | null>(null);
  const [notice, setNotice] = useState<{ error: string | null; success: string | null }>({ error: null, success: null });
  const th = "border-b border-border px-3 py-2 text-left text-[12.5px] font-medium whitespace-nowrap text-text-2";
  const td = "border-b border-border px-3 py-2 align-top";
  return (
    <>
      <NoticeToast notice={notice} />
      {units.length === 0 ? (
        <p className="rounded-md border border-border bg-surface p-6 text-center text-small text-text-3">Nothing to register.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full border-separate border-spacing-0 text-cell">
            <thead>
              <tr>
                <th scope="col" className={th}>Asset</th>
                <th scope="col" className={th}>Request</th>
                <th scope="col" className={th}>Given to</th>
                <th scope="col" className={th}>Issued</th>
                <th scope="col" className={th}>
                  <span className="sr-only">Register</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {units.map(({ unit, requisitionCode, title, givenTo, canRegister }) => (
                <tr key={unit.id}>
                  <td className={td}>
                    <span className="font-medium">{unit.name}</span>
                    <span className="id block text-small text-text-3">{unit.spareCode}</span>
                  </td>
                  <td className={td}>
                    <Link href={`/admin/procurement/requisitions?view=all&open=${unit.requisitionId}`} className="id">
                      {requisitionCode || "—"}
                    </Link>
                    <span className="block text-small text-text-2">{title}</span>
                  </td>
                  <td className={td}>{givenTo}</td>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{formatDate(unit.issuedAt, timeZone)}</td>
                  <td className={`${td} text-right`}>
                    {canRegister && (
                      <Button size="sm" variant="secondary" onClick={() => setOpen(unit)}>
                        <MapPin aria-hidden /> Register
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <RegisterAssetDialog
          key={open.id}
          unit={open}
          places={places}
          today={today}
          onClose={() => setOpen(null)}
          onDone={(success) => {
            setOpen(null);
            setNotice({ error: null, success });
          }}
        />
      )}
    </>
  );
}
