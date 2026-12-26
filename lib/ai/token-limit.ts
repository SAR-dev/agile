/**
 * OpenAI's own API deprecated `max_tokens`, and its reasoning models reject it in
 * favour of `max_completion_tokens`. Other compatible servers keep `max_tokens`.
 */
export function tokenLimitParam(baseUrl: string): "max_tokens" | "max_completion_tokens" {
  try {
    return new URL(baseUrl.trim()).hostname === "api.openai.com" ? "max_completion_tokens" : "max_tokens";
  } catch {
    return "max_tokens";
  }
}
