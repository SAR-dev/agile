"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { waitsForEnter } from "@/lib/search/query";
import { applyTicketSheetParams, chipsToParams, clearTicketFilterParams } from "@/lib/tickets/filter-model";
import { parseTicketSort, type TicketSort } from "@/lib/tickets/pagination";
import { SORT_KEYS, SORT_LABELS } from "./tickets-row";

type Args = {
  /** Active server-side filter params (everything except `selected`). */
  filterParams: Record<string, string>;
  /** The URL's trimmed query; the box keeps what was typed when only the spacing differs. */
  queryText: string;
  /** Kept in the query string while filters change. */
  selectedKey: string | null;
  initialSort: TicketSort;
};

/**
 * The ticket list's URL state: the search box, sort, group and visible columns, plus
 * every handler that writes them back to the query string.
 */
export function useTicketListUrl({ filterParams, queryText, selectedKey, initialSort }: Args) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState(queryText);
  const queryTimer = useRef<number | undefined>(undefined);
  // The URL holds the trimmed query; keep the box as typed when only the spacing differs.
  useEffect(() => setQuery((typed) => (typed.trim() === queryText ? typed : queryText)), [queryText]);

  const [pending, startTransition] = useTransition();
  const replaceParams = (next: Record<string, string>) => {
    const params = new URLSearchParams(next);
    if (selectedKey) params.set("selected", selectedKey);
    const qs = params.toString();
    // The current rows stay on screen (marked busy) until the new ones arrive.
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  const applyChips = (chips: string[], text: string) => {
    window.clearTimeout(queryTimer.current);
    setQuery(text);
    const next = chipsToParams(chips);
    if (text.trim()) next.q = text.trim();
    replaceParams(next);
  };
  const applyQuery = (value: string) => {
    window.clearTimeout(queryTimer.current);
    const next = { ...filterParams };
    if (value.trim()) next.q = value.trim();
    else delete next.q;
    replaceParams(next);
  };
  const onQueryChange = (value: string) => {
    setQuery(value);
    window.clearTimeout(queryTimer.current);
    // A half-typed `status:` would empty the list, so structured queries apply on Enter.
    if (!waitsForEnter(value)) queryTimer.current = window.setTimeout(() => applyQuery(value), 350);
  };
  const applySheet = (draft: Record<string, string>) => replaceParams(applyTicketSheetParams(filterParams, draft));
  const clearFilters = () => replaceParams(clearTicketFilterParams(filterParams));
  const clearSearchAndFilters = () => {
    window.clearTimeout(queryTimer.current);
    setQuery("");
    const { q: _q, ...rest } = filterParams;
    replaceParams(clearTicketFilterParams(rest));
  };

  const [sortLabel, setSortLabel] = useState(SORT_LABELS[initialSort]);
  const serverSort: TicketSort = SORT_KEYS[sortLabel] ?? initialSort;
  const [groupBy, setGroupBy] = useState(filterParams.group ?? "None");
  const [hidden, setHidden] = useState<string[]>(() => (filterParams.cols ? filterParams.cols.split(",").filter(Boolean) : []));

  const handleSortChange = (label: string) => {
    setSortLabel(label);
    replaceParams({ ...filterParams, sort: SORT_KEYS[label] ?? "updated" });
  };
  const handleGroupChange = (value: string) => {
    setGroupBy(value);
    const next = { ...filterParams };
    if (value === "None") delete next.group;
    else next.group = value;
    replaceParams(next);
  };
  const handleToggleColumn = (columnId: string) => {
    const nextHidden = hidden.includes(columnId) ? hidden.filter((item) => item !== columnId) : [...hidden, columnId];
    setHidden(nextHidden);
    const next = { ...filterParams };
    if (nextHidden.length > 0) next.cols = nextHidden.join(",");
    else delete next.cols;
    replaceParams(next);
  };
  const applyViewParams = (params: Record<string, string>) => {
    window.clearTimeout(queryTimer.current);
    setQuery(params.q ?? "");
    setGroupBy(params.group ?? "None");
    setHidden(params.cols ? params.cols.split(",").filter(Boolean) : []);
    setSortLabel(SORT_LABELS[parseTicketSort(params.sort)]);
    replaceParams(params);
  };

  return {
    query,
    pending,
    sortLabel,
    serverSort,
    groupBy,
    hidden,
    replaceParams,
    applyChips,
    applyQuery,
    onQueryChange,
    applySheet,
    clearFilters,
    clearSearchAndFilters,
    handleSortChange,
    handleGroupChange,
    handleToggleColumn,
    applyViewParams,
  };
}
