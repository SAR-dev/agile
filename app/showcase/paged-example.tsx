import { Pagination } from "@/components/ui/pagination";

const noop = () => undefined;

/** 120 items at 25 per page is 5 pages; the page is fixed so the footer shows one state. */
export function PagedExample({ page }: { page: number }) {
  const pageSize = 25;
  const total = 120;
  return (
    <div className="w-full rounded-lg border border-border bg-background">
      <Pagination
        page={page}
        pageCount={Math.ceil(total / pageSize)}
        from={page * pageSize + 1}
        to={Math.min(total, (page + 1) * pageSize)}
        total={total}
        onPageChange={noop}
        className="border-t-0"
      />
    </div>
  );
}
