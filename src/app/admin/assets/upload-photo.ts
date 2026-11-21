import { prepareAssetPhoto } from "./actions";

// Browser side of an asset photo upload: a one-time signed link from the
// server, then the file goes straight to the private "asset-photos" bucket.
// Storage checks the type and the 10 MB limit again.

export async function uploadAssetPhoto(file: File): Promise<{ path: string; error: null } | { path: null; error: string }> {
  let ticket;
  try {
    ticket = await prepareAssetPhoto({ name: file.name, type: file.type, size: file.size });
  } catch {
    return { path: null, error: "Couldn't start the upload. Check your connection and try again." };
  }
  if (ticket.error || !ticket.url || !ticket.path || !ticket.contentType) return { path: null, error: ticket.error ?? "Couldn't start the upload. Try again." };
  const { url, path, contentType } = ticket;
  try {
    const headers: Record<string, string> = { "content-type": contentType, "x-upsert": "false" };
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (key) headers.apikey = key;
    const res = await fetch(url, { method: "PUT", headers, body: file });
    if (res.ok) return { path, error: null };
    if (res.status === 413) return { path: null, error: "That photo is too large. Photos can be up to 10 MB." };
    return { path: null, error: "The upload didn't finish. Try again." };
  } catch {
    return { path: null, error: "The upload stopped. Check your connection and try again." };
  }
}
