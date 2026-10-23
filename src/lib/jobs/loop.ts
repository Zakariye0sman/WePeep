// The worker's loop: take a job, run it, repeat; rest when there is nothing to do. One loop per process.
import { randomUUID } from "node:crypto";

import { backUp } from "@/lib/site/backups";
import { housekeeping } from "@/lib/site/housekeeping";
import { jobHandlers } from "@/lib/jobs/handlers";
import { runOne } from "@/lib/jobs/queue";
import { newsService } from "@/lib/news";
import { geocodeDue } from "@/lib/places/geocode";

const IDLE_MS = 3_000;
const AFTER_ERROR_MS = 15_000;
const HOUSEKEEPING_EVERY_MS = 60 * 60 * 1000;

const holder = globalThis as unknown as { prosophicWorker?: { stop: () => void } };

/** Starts the loop (once per process, however often this is called). Returns a way to stop it. */
export function startWorker(label = "worker"): { stop: () => void } {
  if (holder.prosophicWorker) return holder.prosophicWorker;
  const workerId = `${label}-${randomUUID().slice(0, 8)}`;
  const handlers = jobHandlers();
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let tidiedAt = 0;

  const tick = async () => {
    if (stopped) return;
    let wait = IDLE_MS;
    try {
      if (await runOne(handlers, workerId)) wait = 0;   // there was work: look for more at once
    } catch (error) {
      console.error("[worker] the queue could not be read", error);
      wait = AFTER_ERROR_MS;
    }
    if (wait === IDLE_MS && !stopped && Date.now() - tidiedAt > HOUSEKEEPING_EVERY_MS) {
      // About once an hour: what the Privacy Policy says is deleted on a schedule (expired sessions and sign-in links,
      // files uploaded but never posted), and once a day copies of the database and the uploads, where they are wanted.
      tidiedAt = Date.now();
      try {
        await housekeeping();
      } catch (error) {
        console.error("[worker] the hourly tidy-up failed", error);
      }
      try {
        await backUp();
      } catch (error) {
        console.error("[worker]", error);
      }
    }
    if (wait === IDLE_MS && !stopped) {
      // Nothing queued: a place not yet on the map is looked up (one at a time, paced)...
      try {
        await geocodeDue();
      } catch (error) {
        console.error("[worker] a place could not be put on the map", error);
      }
    }
    if (wait === IDLE_MS && !stopped) {
      // ...and the News page's reports that are waiting for a score get their turn (it paces itself).
      try {
        await newsService().scoreDue();
      } catch (error) {
        console.error("[worker] the news could not be scored", error);
      }
    }
    if (!stopped) {
      timer = setTimeout(tick, wait);
      timer.unref?.();   // (the loop alone does not keep a process alive)
    }
  };
  void tick();

  holder.prosophicWorker = {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      holder.prosophicWorker = undefined;
    },
  };
  return holder.prosophicWorker;
}
