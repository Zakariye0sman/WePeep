// The background worker as its own process: `npm run worker`. Use this (with WORKER_IN_APP="0") when the web server
// runs as more than one instance; on one machine the web server runs the same loop itself (src/instrumentation.ts).
import "dotenv/config";

async function main() {
  const { startWorker } = await import("@/lib/jobs/loop");
  const worker = startWorker("worker");
  console.log("[worker] running. Ctrl+C to stop.");
  const keepAlive = setInterval(() => {}, 60_000);
  const stop = () => {
    worker.stop();
    clearInterval(keepAlive);
    console.log("[worker] stopped.");
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

void main();
