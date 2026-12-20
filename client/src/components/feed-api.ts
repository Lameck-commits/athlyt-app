import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";

export type FeedPost = {
  id: number; username: string; text: string; createdAt: string;
  media: Array<{ type: "image"; preview: string }>; likes: number; liked: boolean; mine: boolean;
};
const KEY = ["/api/posts"];
export const refreshPosts = () => queryClient.invalidateQueries({ queryKey: KEY });

export async function feedRequest(method: string, path = "", body?: object) {
  const res = await fetch(`/api/posts${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "Request failed");
  return res.json();
}

// Shrinks a photo so a post stays small and quick to load.
export function shrinkImage(file: File | string, maxSide = 1080): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => reject(new Error("Couldn’t read that photo."));
    img.src = typeof file === "string" ? file : URL.createObjectURL(file);
  });
}

// Moves posts saved on this device by the old version into the shared feed, once.
let importing: Promise<void> | null = null;
async function importLocal() {
  const OLD = "athlyt-feed-posts";
  let old: any[] = [];
  try { old = JSON.parse(localStorage.getItem(OLD) || "[]"); } catch { return; }
  while (old.length) {
    const p = old[old.length - 1];
    const images = await Promise.all((p.media || []).filter((m: any) => m.type === "image").slice(0, 4).map((m: any) => shrinkImage(m.preview).catch(() => null)));
    if (p.text || images.some(Boolean)) {
      await feedRequest("POST", "", { text: String(p.text || "").slice(0, 1000), images: images.filter(Boolean) });
    }
    old.pop();
    localStorage.setItem(OLD, JSON.stringify(old));
  }
}

export function usePosts() {
  importing ??= importLocal().then(() => { void refreshPosts(); }).catch(() => { importing = null; });
  return useQuery<FeedPost[]>({ queryKey: KEY, queryFn: () => feedRequest("GET"), refetchInterval: 30_000 });
}
