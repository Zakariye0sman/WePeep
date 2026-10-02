// Runs once when the web server starts. Unless WORKER_IN_APP is "0", the server also runs the background queue
// (fact-checks) itself, so one machine needs no second process.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if ((process.env.WORKER_IN_APP ?? "1") === "0") return;
  const { startWorker } = await import("@/lib/jobs/loop");
  startWorker("web");
}
