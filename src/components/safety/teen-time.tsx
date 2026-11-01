"use client";

// A teen's limits (lib/accounts/teens.ts): each minute the app is in front of them is counted, and once a parent's limit
// is reached the app closes, with one exception. The You screen stays open, because the panic button is on it: a time
// limit must never stand between someone and help.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Stop = "hours" | "day" | "week" | null;

const WORDS: Record<Exclude<Stop, null>, string> = {
  hours: "Prosophic is closed at this hour",
  day: "That is your time for today",
  week: "That is your time for this week",
};

export function TeenTime() {
  const path = usePathname();
  const [stop, setStop] = useState<Stop>(null);

  useEffect(() => {
    let gone = false;
    const ask = (method: "GET" | "POST") =>
      fetch("/api/you/time", { method })
        .then((answer) => (answer.ok ? (answer.json() as Promise<{ stop: Stop }>) : null))
        .then((said) => {
          if (said && !gone) setStop(said.stop);
        })
        .catch(() => undefined);
    void ask("GET");
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void ask("POST");
    }, 60_000);
    return () => {
      gone = true;
      window.clearInterval(timer);
    };
  }, []);

  if (!stop || path === "/you") return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="teen-stop" className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-paper p-6 text-center" data-teen-stop>
      <h2 id="teen-stop" className="headline text-2xl">{WORDS[stop]}</h2>
      <p className="mt-2 text-ink-soft">Your parent sets this.</p>
      <Link href="/you" className="button mt-6">Safety</Link>
      <p className="hint mt-4">In an emergency, call 911.</p>
    </div>
  );
}
