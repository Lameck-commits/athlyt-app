import { useState } from "react";
import { feedRequest, refreshPosts } from "@/components/feed-api";

const REASONS = [["spam", "Spam"], ["inappropriate", "Inappropriate"], ["harassment", "Harassment"], ["other", "Other"]] as const;

export function PostMenu({ postId, onError }: { postId: number; onError: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const run = (request: Promise<unknown>) =>
    request.then(refreshPosts).catch(() => onError("Couldn’t send that. Try again.")).finally(() => setOpen(false));

  if (!open) return <button className="ml-auto text-[10px] uppercase text-muted-foreground" onClick={() => setOpen(true)}>Report / Block</button>;
  return (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-1 text-[10px] uppercase">
      <span className="text-muted-foreground">Report:</span>
      {REASONS.map(([value, label]) => (
        <button key={value} className="rounded border border-border px-1.5 py-0.5 text-foreground" onClick={() => run(feedRequest("POST", `/${postId}/report`, { reason: value }))}>{label}</button>
      ))}
      <button className="rounded border border-destructive/50 px-1.5 py-0.5 text-destructive" onClick={() => run(feedRequest("POST", `/${postId}/block-author`))}>Block user</button>
      <button className="text-muted-foreground" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}
