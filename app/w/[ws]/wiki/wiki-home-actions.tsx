"use client";

import { FileText, Plus, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { searchWikiAction } from "@/app/actions/wiki-pages";
import { createSpaceAction } from "@/app/actions/wiki-spaces";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { PageHit } from "@/lib/search/service";

export type SpaceItem = {
  id: string;
  key: string;
  name: string;
  description: string;
  pageCount: number;
  updated: string;
  starred: boolean;
};

export type PageItem = {
  id: string;
  spaceKey: string;
  title: string;
  excerpt: string;
  author: string;
  authorId: string;
  authorAvatarUrl?: string | null;
  updated: string;
};

type WikiHomeActionsProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaces: SpaceItem[];
  isOwner: boolean;
};

export function WikiHomeActions({ workspaceSlug, workspaceId, spaces, isOwner }: WikiHomeActionsProps) {
  const router = useRouter();
  const t = useTranslations("wikiHome");
  const nav = useTranslations("nav");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [pageHits, setPageHits] = React.useState<PageHit[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [key, setKey] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const search = query.trim().toLowerCase();
  const matchedSpaces = search
    ? spaces.filter((space) => `${space.name} ${space.key} ${space.description}`.toLowerCase().includes(search))
    : spaces;

  // Pages come from the real full-text search (every page, ACL-filtered), debounced.
  React.useEffect(() => {
    if (!searchOpen) return;
    const term = query.trim();
    if (!term) {
      setPageHits(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchWikiAction({ workspaceId, query: term })
        .then((result) => {
          if (!cancelled) setPageHits(result.ok ? result.data : []);
        })
        .catch(() => {
          if (!cancelled) setPageHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchOpen, query, workspaceId]);

  const createSpace = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;
    const trimmedName = name.trim();
    const trimmedKey = key.trim().toUpperCase();
    if (!trimmedName) {
      setFieldErrors({ name: t("invalidSpace") });
      setTimeout(() => document.getElementById("space-name")?.focus(), 0);
      return;
    }
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(trimmedKey)) {
      setFieldErrors({ key: t("invalidSpace") });
      setTimeout(() => document.getElementById("space-key")?.focus(), 0);
      return;
    }
    setFieldErrors({});
    setCreating(true);
    const result = await createSpaceAction({ workspaceId, key: trimmedKey, name: trimmedName, description: null });
    setCreating(false);
    if (!result.ok) {
      const fields = result.error.fields ?? {};
      setFieldErrors(fields);
      if (Object.keys(fields).length === 0) {
        toast.error(result.error.message);
      } else {
        setTimeout(() => document.getElementById(fields.name ? "space-name" : "space-key")?.focus(), 0);
      }
      return;
    }
    setCreateOpen(false);
    setName("");
    setKey("");
    toast.success(t("spaceCreated", { key: trimmedKey }));
    router.refresh();
  };

  return (
    <>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogTrigger asChild>
          <Button variant="secondary">
            <Search className="size-4" /> {nav("searchWiki")}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("searchTitle")}</DialogTitle>
            <DialogDescription>{t("searchDescription")}</DialogDescription>
          </DialogHeader>
          <Input
            aria-label={t("searchAria")}
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto" aria-busy={searching || undefined}>
            {matchedSpaces.map((space) => (
              <button
                key={space.id}
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  router.push(`/w/${workspaceSlug}/wiki/${space.key}`);
                }}
                className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
              >
                <Star className="size-4 text-muted-foreground" /> <span className="font-medium">{space.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{space.key}</span>
              </button>
            ))}
            {(pageHits ?? []).map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  router.push(`/w/${workspaceSlug}/wiki/${page.spaceKey}/${page.id}`);
                }}
                className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" /> <span className="truncate">{page.title}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">{page.spaceKey}</span>
              </button>
            ))}
            {searching ? (
              <span className="flex items-center gap-2 px-2 py-1 text-sm text-muted-foreground">
                <Spinner /> {t("searching")}
              </span>
            ) : null}
            {!searching && matchedSpaces.length === 0 && (pageHits ?? []).length === 0 && search ? (
              <p className="px-2 py-3 text-sm text-muted-foreground">{t("noMatches", { query })}</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {isOwner ? (
        <Dialog
          open={createOpen}
          onOpenChange={(open) => {
            if (!open && creating) return;
            setCreateOpen(open);
          }}
        >
          <DialogTrigger asChild>
            <Button>
              <Plus className="size-4" /> {t("createSpace")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <form onSubmit={createSpace} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>{t("createSpace")}</DialogTitle>
                <DialogDescription>{t("createSpaceDescription")}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="space-name">{t("name")}</Label>
                <Input
                  id="space-name"
                  placeholder={t("spaceNamePlaceholder")}
                  value={name}
                  disabled={creating}
                  aria-invalid={fieldErrors.name ? true : undefined}
                  aria-describedby={fieldErrors.name ? "space-name-error" : undefined}
                  onChange={(event) => {
                    setName(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, name: "" }));
                  }}
                />
                <p id="space-name-error" role={fieldErrors.name ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                  {fieldErrors.name ?? ""}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="space-key">{t("key")}</Label>
                <Input
                  id="space-key"
                  placeholder={t("spaceKeyPlaceholder")}
                  value={key}
                  disabled={creating}
                  aria-invalid={fieldErrors.key ? true : undefined}
                  aria-describedby={fieldErrors.key ? "space-key-error" : undefined}
                  onChange={(event) => {
                    setKey(event.target.value.toUpperCase());
                    setFieldErrors((prev) => ({ ...prev, key: "" }));
                  }}
                />
                <p id="space-key-error" role={fieldErrors.key ? "alert" : undefined} className="min-h-4 text-xs text-destructive">
                  {fieldErrors.key ?? ""}
                </p>
              </div>
              <DialogFooter>
                <Button type="button" variant="secondary" disabled={creating} onClick={() => setCreateOpen(false)}>
                  {t("cancel")}
                </Button>
                <Button type="submit" disabled={creating}>
                  {t("createSpace")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
