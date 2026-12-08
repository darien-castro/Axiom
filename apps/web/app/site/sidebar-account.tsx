"use client";

import { Menu } from "@base-ui/react/menu";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import CanvasReconnectDialog from "./canvas-reconnect-dialog";
import styles from "./sidebar-account.module.css";

type Profile = { name: string; avatarUrl: string | null };

function fallbackProfile(): Profile | null {
  return document.cookie.split("; ").some((cookie) => cookie.startsWith("AxiomCookie="))
    ? { name: "Canvas account", avatarUrl: null } : null;
}

export default function SidebarAccount({ onReconnect }: { onReconnect: () => void }) {
  const pathname = usePathname();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [canvasUnlinked, setCanvasUnlinked] = useState(false);
  const [toastDismissed, setToastDismissed] = useState(false);

  useEffect(() => {
    let request: AbortController | undefined;

    async function loadProfile() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch(`/api/me/profile`, { credentials: "include", signal: controller.signal });
        if (response.ok) {
          const next = await response.json() as Profile;
          if (controller.signal.aborted) return;
          setProfile(next);
          setCanvasUnlinked(false);
          setToastDismissed(false);
        } else {
          const body = response.status === 401 ? await response.json().catch(() => null) : null;
          if (controller.signal.aborted) return;
          setProfile(fallbackProfile());
          if (response.status === 401) setCanvasUnlinked(body?.code === "CANVAS_UNLINKED");
        }
      } catch {
        if (!controller.signal.aborted) setProfile(fallbackProfile());
      }
    }

    void loadProfile();
    window.addEventListener("axiom-session-change", loadProfile);
    window.addEventListener("focus", loadProfile);
    return () => {
      request?.abort();
      window.removeEventListener("axiom-session-change", loadProfile);
      window.removeEventListener("focus", loadProfile);
    };
  }, [pathname]);

  async function signOut() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/verify`, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error();
      window.location.replace("/");
    } catch {
      setError("Couldn’t sign out. Try again.");
      setPending(false);
    }
  }

  const showToast = canvasUnlinked && !toastDismissed;
  if (!profile && !error && !showToast) return null;

  return <div className="min-w-0">
    {profile && <Menu.Root modal={false}>
      <Menu.Trigger aria-label={`Account menu for ${profile.name}`} title={profile.name} disabled={pending}
        className="flex w-full min-w-0 items-center justify-center gap-3 rounded-xl px-1 py-2 text-left text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring md:justify-start md:px-3">
        <ProfilePhoto key={profile.avatarUrl ?? profile.name} profile={profile} />
        <span className="hidden truncate md:block">{profile.name}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="right" align="end" sideOffset={24} className="z-50">
          <Menu.Popup className="min-w-36 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg">
            <Menu.Item onClick={() => void signOut()}
              className="cursor-default rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-muted">
              Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>}
    {error && <p role="alert" className="mt-1 wrap-anywhere text-xs text-destructive">{error}</p>}
    {(profile || showToast) && createPortal(
      <div data-open={showToast} inert={!showToast}
        className={`${styles.toast} fixed inset-x-4 bottom-4 z-40 rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-lg sm:left-auto sm:right-6 sm:bottom-6 sm:w-80`}>
        <div className="flex items-start justify-between gap-3">
          <p role="status" className="text-sm font-semibold">Your Canvas API key has expired or been revoked</p>
          <button type="button" aria-label="Dismiss Canvas notification" onClick={() => setToastDismissed(true)}
            className="-mt-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <CanvasReconnectDialog onReconnect={() => {
          setToastDismissed(true);
          window.dispatchEvent(new Event("axiom-session-change"));
          onReconnect();
        }} />
      </div>,
      document.body,
    )}
  </div>;
}

function ProfilePhoto({ profile }: { profile: Profile }) {
  const [failed, setFailed] = useState(false);
  const initials = profile.name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();

  return profile.avatarUrl && !failed
    ? <Image src={profile.avatarUrl} alt="" width={32} height={32} unoptimized referrerPolicy="no-referrer"
        onError={() => setFailed(true)} className="size-8 shrink-0 rounded-full object-cover" />
    : <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs text-secondary-foreground">{initials}</span>;
}
