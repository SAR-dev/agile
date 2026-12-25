// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { SCENES } from "@/components/marketing/story-scenes";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

afterEach(() => cleanup());

const fail = (error: Error) => {
  throw error;
};

describe.each([
  ["en", en],
  ["ja", ja],
] as const)("landing story scenes (%s)", (locale, messages) => {
  const ids = Object.keys(SCENES) as (keyof typeof SCENES)[];

  it.each(ids)("%s renders every step and says why it matters", (id) => {
    const { scene: Scene, last, marks } = SCENES[id];
    const story = messages.landing.story[id];
    expect(story.before.length).toBeGreaterThan(0);
    expect(marks[0]).toBeLessThan(marks[1]);
    expect(marks[1]).toBeLessThanOrEqual(last);
    for (let step = 0; step <= last; step++) {
      const { container } = render(
        <NextIntlClientProvider locale={locale} messages={messages} onError={fail}>
          <Scene step={step} />
        </NextIntlClientProvider>,
      );
      expect(container.textContent).toContain(story.scene.problem);
      expect(container.textContent).toContain(story.scene.result);
      // The problem is the visible line at the start, the result at the end.
      const hidden = (text: string) => [...container.querySelectorAll(".invisible")].some((node) => node.textContent === text);
      if (step === 0) expect([hidden(story.scene.problem), hidden(story.scene.result)]).toEqual([false, true]);
      if (step === last) expect([hidden(story.scene.problem), hidden(story.scene.result)]).toEqual([true, false]);
      cleanup();
    }
  });
});
