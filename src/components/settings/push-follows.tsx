"use client";

// This phone's notifications go to the account in use (several accounts on one phone, lib/accounts/on-this-phone.ts). The site keeps
// a phone's notification address with one sign-in (lib/notifications/push.ts), so each time the app is opened, an address this
// browser holds, where the phone allows notifications, is handed to the account signed in: an account just added is
// then the one told. Nothing happens where notifications were never turned on, or were turned off.
import { useEffect } from "react";

export function PushFollows({ userId }: { userId: string }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || Notification.permission !== "granted") return;
    void navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((held) => (held ? fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(held) }) : null))
      .catch(() => undefined);
  }, [userId]);
  return null;
}
