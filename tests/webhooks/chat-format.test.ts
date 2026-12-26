import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chatBody, chatTargetFor, summarizeEvent } from "@/lib/webhooks/chat-format";

const data = { key: "ENG-12", title: "Fix paste", statusName: "In Progress" };

describe("chat webhook body formatting (G11)", () => {
  it("recognises Slack, Discord and Teams incoming-webhook URLs and nothing else", () => {
    expect(chatTargetFor("https://hooks.slack.com/services/T000/B000/XXXX")).toBe("slack");
    expect(chatTargetFor("https://discord.com/api/webhooks/123/abc")).toBe("discord");
    expect(chatTargetFor("https://discordapp.com/api/webhooks/123/abc")).toBe("discord");
    expect(chatTargetFor("https://outlook.office.com/webhook/abc/IncomingWebhook/def")).toBe("teams");
    expect(chatTargetFor("https://example.com/hooks")).toBeNull();
    expect(chatTargetFor("https://discord.com/channels/1/2")).toBeNull();
    expect(chatTargetFor("https://hooks.slack.com.evil.example/services/x")).toBeNull();
    expect(chatTargetFor("not a url")).toBeNull();
  });

  it("summarizes known event payloads and degrades gracefully for unknown ones", () => {
    expect(summarizeEvent("ticket.status_changed", data)).toBe("[Agile] ticket.status_changed · ENG-12 · Fix paste · In Progress");
    expect(summarizeEvent("ping", { ping: true })).toBe("[Agile] ping");
  });

  it("builds the JSON shape each service requires", () => {
    expect(JSON.parse(chatBody("slack", "ticket.created", data))).toEqual({
      text: "[Agile] ticket.created · ENG-12 · Fix paste · In Progress",
    });
    expect(JSON.parse(chatBody("discord", "ticket.created", data))).toEqual({
      content: "[Agile] ticket.created · ENG-12 · Fix paste · In Progress",
      allowed_mentions: { parse: [] },
    });
    expect(JSON.parse(chatBody("teams", "ticket.created", data))).toEqual({
      text: "[Agile] ticket.created · ENG-12 · Fix paste · In Progress",
    });
  });

  it("shows an automation's own message after the ticket key", () => {
    expect(summarizeEvent("automation.message", { ticketKey: "ENG-12", message: "Ship\nit" })).toBe("[Agile] · ENG-12 · Ship it");
  });

  it("neutralizes user-controlled mass mentions and caps length", () => {
    const hostile = { key: "ENG-1", title: "<!channel> <@U123> & @everyone" };
    expect(JSON.parse(chatBody("slack", "ticket.created", hostile)).text).toContain("&lt;!channel&gt; &lt;@U123&gt; &amp;");
    const discord = JSON.parse(chatBody("discord", "ticket.created", hostile));
    expect(discord.allowed_mentions).toEqual({ parse: [] });
    expect(discord.content).not.toContain("@everyone");
    expect(JSON.parse(chatBody("discord", "ticket.created", { key: "ENG-1", title: "x".repeat(5000) })).content.length).toBeLessThanOrEqual(
      1900,
    );
  });
});

describe("worker.js keeps a byte-for-byte equivalent formatter", () => {
  it("renders the same bodies and targets as lib/webhooks/chat-format.ts", () => {
    const source = readFileSync(path.resolve(__dirname, "../../worker.js"), "utf8");
    const match = source.match(/\/\/ <chat-format>([\s\S]*?)\/\/ <\/chat-format>/);
    expect(match).not.toBeNull();
    const worker = new Function(`${match?.[1]}\nreturn { chatTargetFor, chatBody };`)() as {
      chatTargetFor: (url: string) => string | null;
      chatBody: (target: string, event: string, data: Record<string, unknown>) => string;
    };

    const urls = [
      "https://hooks.slack.com/services/T/B/X",
      "https://discord.com/api/webhooks/1/a",
      "https://outlook.office.com/webhook/a/b",
      "https://hooks.slack.com.evil.example/x",
      "http://hooks.slack.com/services/T/B/X",
      "https://example.com",
      "nope",
    ];
    for (const url of urls) expect(worker.chatTargetFor(url)).toBe(chatTargetFor(url));

    const payloads: Record<string, unknown>[] = [
      data,
      { key: "ENG-1", title: "<!channel> <@U123> & @everyone @Here" },
      { name: "Sprint 4", status: "closed" },
      { key: "ENG-1", title: "x".repeat(5000) },
      { ping: true },
    ];
    for (const target of ["slack", "discord", "teams"] as const) {
      for (const payload of payloads)
        expect(worker.chatBody(target, "ticket.created", payload)).toBe(chatBody(target, "ticket.created", payload));
    }
  });
});
