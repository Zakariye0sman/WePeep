// Runs once when the web server starts. Unless WORKER_IN_APP is "0", the server also runs the background queue
// (fact-checks) itself, so one machine needs no second process. And each error the server has while answering someone is
// counted, and the site's administrators told of a new kind (lib/site/errors.ts).
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VITEST) return;
  const { recordServerError } = await import("@/lib/site/errors");
  await recordServerError({ message: error instanceof Error ? error.message : String(error), path: request.path, method: request.method, kind: context.routeType });
};

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if ((process.env.WORKER_IN_APP ?? "1") === "0") return;
  const { startWorker } = await import("@/lib/jobs/loop");
  startWorker("web");
}
