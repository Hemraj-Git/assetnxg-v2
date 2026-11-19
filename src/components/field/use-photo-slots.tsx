"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EVIDENCE_MAX_BYTES, evidenceSrc, type EvidenceTable } from "@/lib/evidence";
import { prepareEvidenceUpload } from "@/lib/evidence-actions";
import type { PhotoState } from "./PhotoCapture";

// The photos on one screen (the on-site photo, the after-repair photo, a
// checklist step's photo…), each in a named slot (v1 usePhotoSlots). Taking
// one opens the rear camera; the picture is made smaller on the phone and
// uploads at once. If the upload fails the picture stays on the phone and
// Retry sends it again; nothing goes into the record until it has uploaded.

type Slot =
  | { status: "uploading"; previewUrl: string; file: Blob; percent?: number }
  | { status: "uploaded"; path: string; previewUrl: string; at?: string }
  | { status: "failed"; previewUrl: string; file: Blob };

const clock = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const MAX_SIDE = 1600;

/** A phone photo, re-encoded as a JPEG of at most 1600 px a side. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return blob ?? file;
  } catch {
    return file;
  }
}

function put(url: string, body: Blob, onProgress: (p: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", body.type || "image/jpeg");
    xhr.setRequestHeader("x-upsert", "false");
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (key) xhr.setRequestHeader("apikey", key);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(body);
  });
}

export function usePhotoSlots(
  target: { table: EvidenceTable; recordId: string },
  saved: Record<string, string | null | undefined>,
  onInvalid: (message: string) => void,
) {
  // Photos already on the record start as uploaded.
  const [slots, setSlots] = useState<Record<string, Slot>>(() => {
    const out: Record<string, Slot> = {};
    for (const [key, path] of Object.entries(saved)) if (path) out[key] = { status: "uploaded", path, previewUrl: evidenceSrc(path)! };
    return out;
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingKey = useRef<string | null>(null);
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const upload = useCallback(
    async (key: string, file: Blob, previewUrl: string) => {
      setSlots((prev) => ({ ...prev, [key]: { status: "uploading", previewUrl, file } }));
      let path: string | null = null;
      try {
        const ticket = await prepareEvidenceUpload({ ...target, type: file.type || "image/jpeg", size: file.size });
        if (ticket.error || !ticket.url || !ticket.path) {
          if (ticket.error) onInvalid(ticket.error);
        } else if (
          await put(ticket.url, file, (percent) =>
            setSlots((prev) => (prev[key]?.status === "uploading" && prev[key].file === file ? { ...prev, [key]: { ...prev[key], percent } } : prev)),
          )
        ) {
          path = ticket.path;
        }
      } catch {
        path = null;
      }
      setSlots((prev) => {
        const cur = prev[key];
        // A retake started meanwhile: that one wins.
        if (!cur || !("file" in cur) || cur.file !== file) return prev;
        return { ...prev, [key]: path ? { status: "uploaded", path, previewUrl, at: clock(new Date()) } : { status: "failed", previewUrl, file } };
      });
    },
    [target, onInvalid],
  );

  const take = useCallback((key: string) => {
    pendingKey.current = key;
    inputRef.current?.click();
  }, []);

  const onPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    const key = pendingKey.current;
    if (!picked || !key) return;
    if (!picked.type.startsWith("image/")) return onInvalid("Take a photo, or choose a picture.");
    const file = await shrink(picked);
    if (file.size > EVIDENCE_MAX_BYTES) return onInvalid("That photo is too large. Photos can be up to 10 MB.");
    const previewUrl = URL.createObjectURL(file);
    previews.current.push(previewUrl);
    void upload(key, file, previewUrl);
  };

  const retry = (key: string) => {
    const s = slots[key];
    if (s?.status === "failed") void upload(key, s.file, s.previewUrl);
  };

  /** The stored path for a slot: only once it has really uploaded. */
  const pathOf = (key: string) => {
    const s = slots[key];
    return s?.status === "uploaded" ? s.path : "";
  };

  const stateOf = (key: string): PhotoState => {
    const s = slots[key];
    if (!s) return { status: "empty" };
    if (s.status === "uploading") return { status: "uploading", previewUrl: s.previewUrl, percent: s.percent };
    if (s.status === "failed") return { status: "failed", previewUrl: s.previewUrl };
    return { status: "uploaded", previewUrl: s.previewUrl, at: s.at };
  };

  const all = Object.values(slots);
  const input = (
    <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onPicked(e)} tabIndex={-1} aria-hidden />
  );

  return {
    input,
    take,
    retry,
    pathOf,
    stateOf,
    uploading: all.filter((s) => s.status === "uploading").length,
    failed: all.filter((s) => s.status === "failed").length,
  };
}

export type PhotoSlots = ReturnType<typeof usePhotoSlots>;
