"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { TextField } from "@/components/field";

export function PickSearch({ what, q }: { what: "room" | "asset"; q: string }) {
  const router = useRouter();
  const [value, setValue] = useState(q);
  const [, start] = useTransition();
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        start(() => router.replace(`/mobile/pick?what=${what}${value.trim() ? `&q=${encodeURIComponent(value.trim())}` : ""}`));
      }}
    >
      <TextField
        label={what === "room" ? "Room name, number or building" : "Asset name, number or room"}
        icon={Search}
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Type and press Search"
      />
    </form>
  );
}
