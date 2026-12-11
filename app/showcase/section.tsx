import { useId } from "react";

/** One titled block of the showcase. `ShowcaseNav` discovers these through `data-showcase-section` and links to their ids. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section id={id} data-showcase-section className="flex min-w-0 scroll-mt-16 flex-col gap-3 border-b border-border py-6 lg:scroll-mt-6">
      <h2 className="text-lg font-semibold text-balance">{title}</h2>
      {children}
    </section>
  );
}
