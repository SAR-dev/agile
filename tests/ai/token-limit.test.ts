import { describe, expect, it } from "vitest";
import { tokenLimitParam } from "@/lib/ai/token-limit";

describe("tokenLimitParam", () => {
  it("uses max_completion_tokens only for OpenAI's own API", () => {
    expect(tokenLimitParam("https://api.openai.com/v1")).toBe("max_completion_tokens");
    expect(tokenLimitParam("https://openrouter.ai/api/v1")).toBe("max_tokens");
    expect(tokenLimitParam("not a url")).toBe("max_tokens");
  });
});
