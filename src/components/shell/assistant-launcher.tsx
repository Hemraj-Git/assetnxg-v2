"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

// The assistant's code (the chat, its forms and their checks) is only
// downloaded when someone is about to use it: on hover or focus of the
// button, or the first click. Until then every desk page carries just this
// button.

const load = () => import("./assistant-panel");
const Panel = dynamic(() => load().then((m) => m.AssistantPanel), {
  ssr: false,
  loading: () => <Trigger busy />,
});

function Trigger({ busy, onOpen }: { busy?: boolean; onOpen?: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Ask AssetNXG"
      title="Ask AssetNXG"
      aria-busy={busy || undefined}
      onClick={onOpen}
      onPointerEnter={() => void load()}
      onFocus={() => void load()}
    >
      <Sparkles aria-hidden />
    </Button>
  );
}

export function AssistantLauncher({ timeZone }: { timeZone: string }) {
  const [wanted, setWanted] = useState(false);
  if (wanted) return <Panel timeZone={timeZone} initiallyOpen />;
  return <Trigger onOpen={() => setWanted(true)} />;
}
