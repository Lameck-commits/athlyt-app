import { useState } from "react";

export async function signOut() {
  const res = await fetch("/api/auth/logout", { method: "POST" });
  if (!res.ok) return;
  localStorage.clear();
  location.reload();
}

export function AccountBox({ hasPassword, username }: { hasPassword: boolean; username: string }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const submit = async (action: "register" | "login") => {
    try {
      const res = await fetch(`/api/auth/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: name, password }),
      });
      if (!res.ok) {
        const body = await res.json();
        return setMessage(res.status === 429 ? "Too many tries. Wait 15 minutes." : body.message);
      }
      // Signing into another account must not carry this device's local data across.
      if (action === "login") localStorage.clear();
      location.reload();
    } catch {
      setMessage("Couldn’t reach the server.");
    }
  };

  const field = "w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground";
  const button = "flex-1 rounded-lg border border-primary/40 py-2 text-xs font-bold uppercase text-primary";
  return (
    <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
      {hasPassword ? (
        <div className="text-xs text-foreground">Signed in as {username}</div>
      ) : (
        <>
          <div className="text-xs text-muted-foreground">Create a sign-in to use your profile on other devices, or sign in to an existing one.</div>
          <input className={field} placeholder="Account name" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
          <input className={field} placeholder="Password (8+ characters)" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="flex gap-2">
            <button className={button} onClick={() => submit("register")}>Create</button>
            <button className={button} onClick={() => submit("login")}>Sign in</button>
          </div>
          {message && <div className="text-xs text-destructive">{message}</div>}
        </>
      )}
      <DeleteAccount hasPassword={hasPassword} />
      <a href="/privacy.html" className="block text-xs text-muted-foreground underline">Privacy policy</a>
    </div>
  );
}

function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  const remove = async () => {
    try {
      const res = await fetch("/api/auth/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) return setMessage((await res.json()).message);
      localStorage.clear();
      location.reload();
    } catch {
      setMessage("Couldn’t reach the server.");
    }
  };

  if (!open) return <button className="text-xs text-destructive underline" onClick={() => setOpen(true)}>Delete my account</button>;
  return (
    <div className="space-y-2 rounded-lg border border-destructive/50 p-3 text-xs">
      <div className="text-foreground">This permanently deletes your profile, meals and workout history. It can’t be undone.</div>
      {hasPassword && (
        <input className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-foreground" type="password" placeholder="Your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      )}
      <div className="flex gap-2">
        <button className="flex-1 rounded-lg bg-destructive py-2 font-bold uppercase text-white" onClick={remove}>Delete forever</button>
        <button className="flex-1 rounded-lg border border-border py-2 uppercase text-muted-foreground" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {message && <div className="text-destructive">{message}</div>}
    </div>
  );
}
