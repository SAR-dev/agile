"use client";

import { useState } from "react";
import { IssueCard } from "@/components/issues/issue-card";
import { AppShell, Rail, Sidebar, Topbar } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import type { IssueType, Priority } from "@/components/ui/issue-meta";

type Card = { n: number; title: string; type: IssueType; priority: Priority; points: number; epic: string; who: string };

const COLUMNS: { name: string; bar: string; cards: Card[] }[] = [
  {
    name: "To do",
    bar: "border-status-todo-bar",
    cards: [
      {
        n: 41,
        title: "Rate limit the login code endpoint per email and per IP",
        type: "story",
        priority: "high",
        points: 3,
        epic: "Auth",
        who: "Ana Novak",
      },
      {
        n: 44,
        title: "Invite email template with expiry notice",
        type: "story",
        priority: "medium",
        points: 2,
        epic: "Invites",
        who: "Kenji Tanaka",
      },
      {
        n: 52,
        title: "Session list shows wrong device for Safari",
        type: "bug",
        priority: "high",
        points: 1,
        epic: "Auth",
        who: "Ana Novak",
      },
    ],
  },
  {
    name: "In progress",
    bar: "border-status-progress-bar",
    cards: [
      {
        n: 38,
        title: "Six-box code input with paste support and auto-advance",
        type: "story",
        priority: "medium",
        points: 5,
        epic: "Auth",
        who: "Rafi Sayed",
      },
      {
        n: 40,
        title: "Recovery codes: show once, copy and download",
        type: "story",
        priority: "medium",
        points: 3,
        epic: "Auth",
        who: "Kenji Tanaka",
      },
    ],
  },
  {
    name: "Done",
    bar: "border-status-done-bar",
    cards: [
      {
        n: 31,
        title: "Magic link handler redirects to 2FA when enabled",
        type: "story",
        priority: "low",
        points: 2,
        epic: "Auth",
        who: "Rafi Sayed",
      },
      {
        n: 33,
        title: "Hash login codes and compare in constant time",
        type: "task",
        priority: "medium",
        points: 3,
        epic: "Auth",
        who: "Kenji Tanaka",
      },
    ],
  },
];

export function BoardDemo() {
  const [open, setOpen] = useState(false);
  return (
    <AppShell
      rail={<Rail workspaceInitials="AC" user={{ id: "u1", name: "Rafi Sayed" }} />}
      sidebar={
        <Sidebar
          title="Engineering"
          titleKey="ENG"
          items={[
            { id: "board", label: "Board", href: "#", active: true },
            { id: "backlog", label: "Backlog", href: "#" },
            { id: "issues", label: "Issues", href: "#" },
            { id: "epics", label: "Epics", href: "#" },
            { id: "sprints", label: "Sprints", href: "#" },
            { id: "settings", label: "Settings", href: "#" },
          ]}
          starred={[
            { id: "ds", label: "Design System", href: "#" },
            { id: "mob", label: "Mobile", href: "#" },
          ]}
        />
      }
      topbar={<Topbar breadcrumb={["Acme", "Engineering", "Board"]} onSearch={() => setOpen(true)} />}
    >
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold">Sprint 14</h1>
          <span className="text-muted-foreground">Nov 30 – Dec 10 · 4 days left</span>
          <div className="flex-1" />
          <Button variant="secondary">Complete sprint</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input className="w-44" placeholder="Filter issues" aria-label="Filter issues" />
          {["My issues", "Blocked", "Epic", "Label"].map((c) => (
            <Button key={c} variant="secondary" className="rounded-full">
              {c}
            </Button>
          ))}
        </div>
        <div className="flex gap-4 overflow-x-auto pt-2">
          {COLUMNS.map((col) => (
            <section key={col.name} className="flex min-w-64 flex-1 flex-col gap-2.5">
              <div className={`flex items-center gap-2 border-t-[3px] pt-2 text-xs ${col.bar}`}>
                <span className="font-semibold">{col.name}</span>
                <span className="text-muted-foreground">{col.cards.length}</span>
                <div className="flex-1" />
                <span className="text-muted-foreground">{col.cards.reduce((a, c) => a + c.points, 0)} pts</span>
              </div>
              {col.cards.map((c) => (
                <IssueCard
                  key={c.n}
                  projectKey="ENG"
                  number={c.n}
                  title={c.title}
                  type={c.type}
                  priority={c.priority}
                  points={c.points}
                  epic={c.epic}
                  assignee={{ id: c.who, name: c.who }}
                />
              ))}
              <Button variant="ghost" className="justify-center border border-dashed border-border-strong text-muted-foreground">
                + Create
              </Button>
            </section>
          ))}
        </div>
      </div>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search issues and pages, or run an action" />
        <CommandList>
          <CommandEmpty>No results</CommandEmpty>
          <CommandGroup heading="Issues">
            <CommandItem>ENG-38 Six-box code input</CommandItem>
            <CommandItem>ENG-41 Rate limit the login code endpoint</CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </AppShell>
  );
}
