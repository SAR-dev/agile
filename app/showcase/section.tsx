export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border py-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
