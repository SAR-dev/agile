import "dotenv/config";
import { BUCKET, ensureBucket } from "../lib/storage/s3";

/**
 * Idempotently create the attachments bucket. Run once after starting the
 * RustFS container (and by the worker at startup) so uploads work without a
 * manual console step.
 */
ensureBucket()
  .then(() => {
    console.log(`Bucket "${BUCKET}" is ready.`);
  })
  .catch((error) => {
    console.error("Failed to ensure bucket:", error);
    process.exitCode = 1;
  });
