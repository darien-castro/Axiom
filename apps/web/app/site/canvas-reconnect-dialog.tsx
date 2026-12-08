"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "./sidebar-account.module.css";

export default function CanvasReconnectDialog({ onReconnect }: { onReconnect: () => void }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const tokenInput = useRef<HTMLInputElement>(null);

  function changeOpen(nextOpen: boolean, details: Dialog.Root.ChangeEventDetails) {
    if (saving && !nextOpen) {
      details.cancel();
      return;
    }
    setOpen(nextOpen);
    if (!nextOpen) {
      setToken("");
      setError("");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const apiKey = token.trim();
    if (!apiKey || saving) return;

    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ apiKey }),
      });

      if (!response.ok) {
        setError(response.status === 401
          ? "This key is invalid. Ensure it's entered correctly and try again."
          : "Couldn’t reconnect to Canvas. Try again.");
        return;
      }

      setToken("");
      setOpen(false);
      onReconnect();
    } catch {
      setError("Couldn’t reconnect to Canvas. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen} disablePointerDismissal={saving}>
      <Dialog.Trigger className="mt-1 inline-block cursor-pointer rounded-sm text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
        Reconnect
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop canvas-reconnect-backdrop fixed inset-0 z-50" />
        <Dialog.Popup initialFocus={tokenInput} className={`${styles.reconnectDialog} dialog-panel canvas-reconnect-panel fixed left-1/2 top-1/2 z-50 max-h-[85dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-xl`}>
          <Dialog.Title className="text-lg font-semibold">Reconnect Canvas</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted-foreground">
            Create a new key in{" "}
            <a className="font-medium text-foreground underline underline-offset-4" href="https://uncc.instructure.com/profile/settings" target="_blank" rel="noreferrer">
              Approved Integrations
            </a>
            {" "} in Canvas and paste it below.
          </Dialog.Description>
          <form className="mt-5 space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="reconnect-canvas-token">Canvas API key</Label>
              <Input ref={tokenInput} id="reconnect-canvas-token" type="password" autoComplete="off"
                value={token} onChange={event => setToken(event.target.value)} readOnly={saving} />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Dialog.Close render={<Button type="button" variant="outline" disabled={saving} />}>
                Cancel
              </Dialog.Close>
              <Button type="submit" disabled={saving || !token.trim()}>
                {saving ? "Reconnecting…" : "Reconnect"}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
