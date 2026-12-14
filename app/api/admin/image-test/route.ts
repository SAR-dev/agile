import { testImageProcessing } from "@/lib/admin/service";
import { jsonFail, jsonOk, originGuard } from "@/lib/auth/http";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { contextImagePolicySchema } from "@/lib/images/policy";
import { logger } from "@/lib/logger";
import { getCtx } from "@/lib/permissions/ctx";

/**
 * Admin test panel for image processing: runs one context policy against a
 * sample upload and returns before/after sizes (and a preview) without
 * storing anything. Multipart is used because server actions cap body size.
 */
export async function POST(request: Request) {
  const forbidden = originGuard(request);
  if (forbidden) return forbidden;
  const ctx = await getCtx();
  if (!ctx) return jsonFail("unauthorized", "Sign in required", 401);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const policyRaw = form?.get("policy");
  if (!(file instanceof File) || typeof policyRaw !== "string") {
    return jsonFail("validation", "An image file and a policy are required");
  }
  let policyJson: unknown;
  try {
    policyJson = JSON.parse(policyRaw) as unknown;
  } catch {
    return jsonFail("validation", "Invalid image policy");
  }
  const policy = contextImagePolicySchema.safeParse(policyJson);
  if (!policy.success) return jsonFail("validation", "Invalid image policy");

  try {
    const result = await testImageProcessing(ctx, {
      contextPolicy: policy.data,
      mimeType: file.type || "application/octet-stream",
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    return jsonOk(result);
  } catch (error) {
    if (error instanceof ForbiddenError) return jsonFail("forbidden", error.message, 403);
    if (error instanceof ValidationError) return jsonFail("validation", error.message, 400);
    logger.error({ err: error }, "image processing test failed");
    return jsonFail("internal", "The test image could not be processed", 500);
  }
}
