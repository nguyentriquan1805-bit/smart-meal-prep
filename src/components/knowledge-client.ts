import type { KnowledgeImage } from "@/lib/knowledge";

export async function knowledgeRequest<T>(
  action: string,
  body?: object,
): Promise<T> {
  const response = await fetch(
    "/api/knowledge/" + action,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          ...(body instanceof FormData
            ? { body }
            : {
                body: JSON.stringify(body),
                headers: { "Content-Type": "application/json" },
              }),
        },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(
      new Error(
        result?.error ?? "Không hoàn tất thao tác. Kiểm tra lại dữ liệu.",
      ),
      { review: result?.review },
    );
  }
  return result;
}

export async function uploadKnowledgeImage(
  file: File,
): Promise<Pick<KnowledgeImage, "id" | "name">> {
  const data = new FormData();
  data.set("file", file);
  return knowledgeRequest("images", data);
}
export const knowledgeError = (error: unknown) =>
  error instanceof Error ? error.message : "Không hoàn tất thao tác.";
