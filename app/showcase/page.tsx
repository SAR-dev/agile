"use client";

import { Plus } from "lucide-react";
import { Suspense } from "react";
import { toast } from "sonner";
import { IssueCard } from "@/components/issues/issue-card";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Label } from "@/components/ui/label";
import { AiDraftLozenge, Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import AiShowcase from "./ai-demos";
import { AuthShowcase } from "./auth-demos";
import BoardShowcase from "./board-demos";
import GenericShowcase from "./generic-demos";
import IssuesShowcase from "./issues-demos";
import NotificationsHomeShowcase from "./notifications-home-demos";
import { Section } from "./section";
import SettingsShowcase from "./settings-demos";
import SystemShowcase from "./system-demos";
import WikiShowcase from "./wiki-demos";

const PRIORITIES: Priority[] = ["highest", "high", "medium", "low"];

export default function Showcase() {
  return (
    <TooltipProvider>
      <div className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Component showcase</h1>
        <p className="text-muted-foreground">Warm Paper design system. Review here before building pages.</p>

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-2">
            <Button>+ Create</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="subtle">Subtle</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Delete</Button>
            <Button variant="link">Link</Button>
            <Button size="sm">Small (28px)</Button>
            <Button size="icon" variant="secondary" aria-label="Add">
              <Plus />
            </Button>
            <Button disabled>Disabled</Button>
          </div>
        </Section>

        <Section title="Fields">
          <div className="grid max-w-md gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" placeholder="Your name" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bad">Email (invalid)</Label>
              <Input id="bad" aria-invalid defaultValue="ana@" />
            </div>
            <Select defaultValue="in_progress">
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todo">To do</SelectItem>
                <SelectItem value="in_progress">In progress</SelectItem>
                <SelectItem value="done">Done</SelectItem>
              </SelectContent>
            </Select>
            <Textarea placeholder="Description" />
            <div className="flex items-center gap-2">
              <Checkbox id="c1" defaultChecked />
              <Label htmlFor="c1">Email me about mentions</Label>
            </div>
          </div>
        </Section>

        <Section title="Lozenges, priority, types, avatars">
          <div className="flex flex-wrap items-center gap-3">
            <StatusLozenge status="todo" />
            <StatusLozenge status="in_progress" />
            <StatusLozenge status="done" />
            <Lozenge>Auth</Lozenge>
            <Lozenge tone="danger">Blocked</Lozenge>
            <AiDraftLozenge />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {PRIORITIES.map((p) => (
              <span key={p} className="flex items-center gap-1 text-xs">
                <PriorityIcon priority={p} />
                {p}
              </span>
            ))}
            <TypeDot type="story" />
            <TypeDot type="bug" />
            <TypeDot type="task" />
            <TypeDot type="epic" />
            <IssueKey projectKey="ENG" number={42} />
            <UserAvatar name="Rafi Sayed" />
            <UserAvatar name="Ana Novak" />
            <UserAvatar name="Kenji Tanaka" />
          </div>
        </Section>

        <Section title="Issue card">
          <div className="max-w-xs">
            <IssueCard
              projectKey="ENG"
              number={38}
              title="Six-box code input with paste support and auto-advance"
              type="story"
              priority="high"
              points={5}
              epic="Auth"
              assignee={{ id: "u1", name: "Rafi Sayed" }}
            />
          </div>
        </Section>

        <Section title="Table">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>KEY</TableHead>
                <TableHead>TITLE</TableHead>
                <TableHead>STATUS</TableHead>
                <TableHead>ASSIGNEE</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>
                  <IssueKey projectKey="ENG" number={41} />
                </TableCell>
                <TableCell>Rate limit the login code endpoint</TableCell>
                <TableCell>
                  <StatusLozenge status="todo" />
                </TableCell>
                <TableCell>
                  <UserAvatar name="Ana Novak" />
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>
                  <IssueKey projectKey="ENG" number={38} />
                </TableCell>
                <TableCell>Six-box code input</TableCell>
                <TableCell>
                  <StatusLozenge status="in_progress" />
                </TableCell>
                <TableCell>
                  <UserAvatar name="Rafi Sayed" />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Section>

        <Section title="Tabs">
          <Tabs defaultValue="comments">
            <TabsList>
              <TabsTrigger value="comments">Comments</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>
            <TabsContent value="comments" className="pt-3 text-muted-foreground">
              Comments go here.
            </TabsContent>
            <TabsContent value="activity" className="pt-3 text-muted-foreground">
              Activity log goes here.
            </TabsContent>
          </Tabs>
        </Section>

        <Section title="Overlays">
          <div className="flex flex-wrap items-center gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">Dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Archive project?</DialogTitle>
                  <DialogDescription>The project and its issues become read-only. You can restore it later.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="secondary">Cancel</Button>
                  <Button variant="destructive">Archive</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Issue panel (sheet)</Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>ENG-38 Six-box code input</SheetTitle>
                  <SheetDescription>Side panel at about 60% width.</SheetDescription>
                </SheetHeader>
              </SheetContent>
            </Sheet>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary">Menu</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Copy link</DropdownMenuItem>
                <DropdownMenuItem>Move to sprint</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="secondary">Popover</Button>
              </PopoverTrigger>
              <PopoverContent>Link issue search goes here.</PopoverContent>
            </Popover>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost">Tooltip</Button>
              </TooltipTrigger>
              <TooltipContent>Copy key (Y)</TooltipContent>
            </Tooltip>
            <Button
              variant="secondary"
              onClick={() => toast.success("Issue created", { action: { label: "Undo", onClick: () => undefined } })}
            >
              Toast
            </Button>
          </div>
        </Section>

        <Section title="Empty and loading">
          <EmptyState title="No issues match these filters" action={<Button variant="secondary">Clear filters</Button>} />
          <div className="grid grid-cols-1 gap-2">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8 w-2/3" />
          </div>
        </Section>

        <GenericShowcase />
        <IssuesShowcase />
        <BoardShowcase />
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading wiki demos…</p>}>
          <WikiShowcase />
        </Suspense>
        <NotificationsHomeShowcase />
        <SettingsShowcase />
        <AiShowcase />
        <SystemShowcase />
        <AuthShowcase />
      </div>
    </TooltipProvider>
  );
}
