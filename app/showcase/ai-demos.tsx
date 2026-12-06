"use client";

import * as React from "react";
import { AiPreviewCard } from "@/components/ai/ai-preview-card";
import { AiStrip } from "@/components/ai/ai-strip";
import { type CitedSource, CitedSourceChips } from "@/components/ai/cited-source-chips";
import { SparklesButton } from "@/components/ai/sparkles-button";
import { StreamingText } from "@/components/ai/streaming-text";
import { Section } from "./section";

const SUMMARY =
  "Across 12 comments, three themes stand out: the invite step drops people, search feels slow on large projects, and the wiki needs a clearer landing page.";

const ANSWER =
  "The most reported blocker is the invitation flow: 4 of 12 comments mention codes expiring before they are used. A close second is search latency on projects with more than 500 issues.";

const SOURCES: CitedSource[] = [
  { id: "s1", label: "ENG-128 Onboarding checklist", kind: "issue" },
  { id: "s2", label: "Wiki: Q4 onboarding notes", kind: "page" },
  { id: "s3", label: "Comment by Ana Novak", kind: "comment" },
];

export default function AiShowcase() {
  const [action, setAction] = React.useState("None yet");
  const [source, setSource] = React.useState("None yet");

  return (
    <>
      <Section title="AI: sparkles buttons">
        <div className="flex flex-wrap items-center gap-2">
          <SparklesButton label="Summarize" onClick={() => setAction("Summarize")} />
          <SparklesButton label="Generating" loading />
          <SparklesButton label="Unavailable" disabled />
        </div>
        <p className="text-xs text-muted-foreground">Last action: {action}</p>
      </Section>

      <Section title="AI: action strip">
        <AiStrip onAction={(id) => setAction(`${id} requested`)} />
      </Section>

      <Section title="AI: preview card">
        <div className="max-w-2xl">
          <AiPreviewCard
            text={SUMMARY}
            onAccept={() => setAction("Draft accepted")}
            onEdit={(value) => setAction(`Edited (${value.length} chars)`)}
            onDiscard={() => setAction("Draft discarded")}
          />
        </div>
        <p className="text-xs text-muted-foreground">Last action: {action}</p>
      </Section>

      <Section title="AI: cited sources">
        <CitedSourceChips sources={SOURCES} onSelect={(id) => setSource(id)} />
        <p className="text-xs text-muted-foreground">Selected source: {source}</p>
      </Section>

      <Section title="AI: streaming answer">
        <div className="max-w-2xl">
          <StreamingText text={ANSWER} />
        </div>
      </Section>
    </>
  );
}
