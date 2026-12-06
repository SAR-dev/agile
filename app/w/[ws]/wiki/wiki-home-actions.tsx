"use client";

import { FileText, Plus, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { SparklesButton } from "@/components/ai/sparkles-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
  spaces: SpaceItem[];
  pages: PageItem[];
  isOwner: boolean;
};

export function WikiHomeActions({ workspaceSlug, spaces, pages, isOwner }: WikiHomeActionsProps) {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [key, setKey] = React.useState("");
  const [access, setAccess] = React.useState("view");

  const search = query.trim().toLowerCase();
  const matchedSpaces = search
    ? spaces.filter((space) => `${space.name} ${space.key} ${space.description}`.toLowerCase().includes(search))
    : spaces;
  const matchedPages = search ? pages.filter((page) => `${page.title} ${page.excerpt}`.toLowerCase().includes(search)) : [];

  const createSpace = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedKey = key.trim().toUpperCase();
    if (!trimmedName || !/^[A-Z][A-Z0-9]{1,9}$/.test(trimmedKey)) {
      toast.error("Enter a name and a key of 2–10 uppercase letters or digits");
      return;
    }
    toast.success(`Space ${trimmedKey} created with ${access} access`);
    setCreateOpen(false);
    setName("");
    setKey("");
  };

  return (
    <>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogTrigger asChild>
          <Button variant="secondary">
            <Search className="size-4" /> Search wiki
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Search the wiki</DialogTitle>
            <DialogDescription>Find a space or a page by name.</DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Search spaces and pages"
            placeholder="Try “invites” or “AUTH”…"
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
              <p className="px-2 py-3 text-sm text-muted-foreground">No matches for “{query}”.</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <SparklesButton label="Ask AI" onClick={() => toast.success("Ask AI is ready — pick a page to ask about")} />

      {isOwner ? (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="size-4" /> Create space
            </Button>
          </DialogTrigger>
          <DialogContent>
            <form onSubmit={createSpace} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>Create space</DialogTitle>
                <DialogDescription>Spaces group related pages and their access rules.</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="space-name">Name</Label>
                <Input id="space-name" placeholder="Customer research" value={name} onChange={(event) => setName(event.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="space-key">Key</Label>
                <Input id="space-key" placeholder="RES" value={key} onChange={(event) => setKey(event.target.value.toUpperCase())} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="space-access">Default access</Label>
                <Select value={access} onValueChange={setAccess}>
                  <SelectTrigger id="space-access">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No access</SelectItem>
                    <SelectItem value="view">Can view</SelectItem>
                    <SelectItem value="edit">Can edit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Create space</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
