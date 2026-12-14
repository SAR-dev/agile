"use client";

import { FileText, Plus, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createSpaceAction } from "@/app/actions/wiki-spaces";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type SpaceItem = {
  id: string;
  key: string;
  name: string;
  description: string;
  pageCount: number;
  updated: string;
  starred: boolean;
};

export type PageItem = { id: string; spaceKey: string; title: string; excerpt: string; author: string; authorId: string; updated: string };

type WikiHomeActionsProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaces: SpaceItem[];
  pages: PageItem[];
  isOwner: boolean;
};

export function WikiHomeActions({ workspaceSlug, workspaceId, spaces, pages, isOwner }: WikiHomeActionsProps) {
  const router = useRouter();
  const t = useTranslations("wikiHome");
  const nav = useTranslations("nav");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [key, setKey] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  const search = query.trim().toLowerCase();
  const matchedSpaces = search
    ? spaces.filter((space) => `${space.name} ${space.key} ${space.description}`.toLowerCase().includes(search))
    : spaces;
  const matchedPages = search ? pages.filter((page) => `${page.title} ${page.excerpt}`.toLowerCase().includes(search)) : [];

  const createSpace = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedKey = key.trim().toUpperCase();
    if (!trimmedName || !/^[A-Z][A-Z0-9]{1,9}$/.test(trimmedKey)) {
      toast.error(t("invalidSpace"));
      return;
    }
    setCreating(true);
    const result = await createSpaceAction({ workspaceId, key: trimmedKey, name: trimmedName, description: null });
    setCreating(false);
    if (!result.ok) {
      toast.error(result.error.message);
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
          <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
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
            {matchedPages.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  router.push(`/w/${workspaceSlug}/wiki/${page.spaceKey}/${page.id}`);
                }}
                className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
              >
                <FileText className="size-4 text-muted-foreground" /> <span className="truncate">{page.title}</span>
              </button>
            ))}
            {matchedSpaces.length === 0 && matchedPages.length === 0 ? (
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
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="space-key">{t("key")}</Label>
                <Input
                  id="space-key"
                  placeholder={t("spaceKeyPlaceholder")}
                  value={key}
                  disabled={creating}
                  onChange={(event) => setKey(event.target.value.toUpperCase())}
                />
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
