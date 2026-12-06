import type { AppRole } from "@/hooks/use-auth";

export const IDENTITY_MAX_BYTES = 10 * 1024 * 1024;
export const IDENTITY_ACCEPT = "image/png,image/jpeg,image/webp,image/heic,application/pdf";
export function identityFileError(file: { size: number; type: string }): string | null {
  if (file.size <= 0 || file.size > IDENTITY_MAX_BYTES) return "Choose a document under 10 MB.";
  if (!IDENTITY_ACCEPT.split(",").includes(file.type)) return "Choose a JPG, PNG, WebP, HEIC or PDF document.";
  return null;
}
export function canReviewIdentity(roles: AppRole[]) {
  return roles.includes("super_admin") || roles.includes("support_agent");
}
export function canSubmitIdentity(status: string | undefined) {
  return status === undefined || status === "reupload";
}
const IDENTITY_STATUS_LABELS: Record<string, string> = { pending: "Under review", approved: "Verified", reupload: "Re-upload needed" };
export const identityStatus = (status: string) => IDENTITY_STATUS_LABELS[status] ?? status;