# Background work and uploads

What runs on its own (the jobs, the clean-ups) and where uploaded files go.

## Background work

Fact-checks run from a queue in the database (`Job` table, `src/lib/jobs/`). The same work is never queued twice, a failed job is retried with a growing delay up to five times, and a job left running by a worker that died is handed back. By default the web server runs the worker loop itself, which suits one machine. With more than one web instance, set `WORKER_IN_APP=0` and run `npm run worker` once.

## Uploads

`src/lib/storage/` is one small interface with two implementations: a local folder and S3-compatible storage. Files are served through `/media/[id]`, which checks that the file belongs to a published post (or to the person asking), supports range requests for video, and sends headers that stop an uploaded document from running scripts.
