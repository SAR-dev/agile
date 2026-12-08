import { Bell, BookOpen, Check, Command, KanbanSquare, ListTodo, Search, ShieldCheck, Timer } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Kbd } from "@/components/ui/kbd";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

const APP_NAME = "Workspace";

const FEATURES: { icon: React.ComponentType<{ className?: string }>; title: string; body: string }[] = [
  {
    icon: KanbanSquare,
    title: "A board that stays out of the way",
    body: "Drag cards between To do, In progress and Done. Filter by assignee, label, type, epic or text, and add issues inline from any column.",
  },
  {
    icon: ListTodo,
    title: "Backlog and sprints",
    body: "Reorder the backlog by dragging. Start a sprint with a goal, complete it, and carry unfinished work forward. The sprint report shows scope changes and a burndown.",
  },
  {
    icon: BookOpen,
    title: "A wiki next to the work",
    body: "Spaces with their own access levels, nested pages, version history with diff and restore, and inline comments. Type an issue key in a page and it becomes a live link.",
  },
  {
    icon: Timer,
    title: "Issues with the details that matter",
    body: "Rich text descriptions, attachments, threaded comments with mentions, and links such as blocks and is blocked by. Edits warn instead of overwriting someone else's change.",
  },
  {
    icon: Search,
    title: "Search that finds both",
    body: "One full-text search across issues and wiki pages. Type a full issue key to jump straight to it. Pages you cannot access never show up.",
  },
  {
    icon: Bell,
    title: "Notifications you can act on",
    body: "Mentions, assignments, replies and status changes land in your inbox, with email where configured. Watch an issue to follow it.",
  },
];

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["⌘K"], label: "Search and jump" },
  { keys: ["C"], label: "Create an issue" },
  { keys: ["G", "B"], label: "Go to the board" },
  { keys: ["G", "I"], label: "Go to issues" },
  { keys: ["G", "W"], label: "Go to the wiki" },
];

const SELF_HOSTING: string[] = [
  "Runs on your own server with Docker Compose: the app, PostgreSQL 16, S3-compatible file storage and your SMTP server.",
  "Search uses PostgreSQL full-text search, so there is no separate search service to run.",
  "Nightly database dumps and file sync, with a documented restore and rollback routine.",
  "One public entry point, with TLS and security headers handled at the edge.",
];

const ACCESS_STEPS: { title: string; body: string }[] = [
  { title: "Get an invite", body: "A workspace owner sends an invitation to your email address." },
  { title: "Accept it", body: "Open the link, confirm the prefilled email, and choose your name." },
  { title: "Sign in", body: "Enter the six-digit code we email you. Turn on two-factor authentication under Account." },
];

type PreviewCard = {
  number: number;
  title: string;
  type: IssueType;
  priority: Priority;
  points: number;
  assignee: string;
  blocked?: boolean;
};

const PREVIEW_COLUMNS: { name: string; bar: string; cards: PreviewCard[] }[] = [
  {
    name: "To do",
    bar: "border-status-todo-bar",
    cards: [
      { number: 12, title: "Review invite email wording", type: "task", priority: "medium", points: 2, assignee: "Aiko Tanaka" },
      { number: 15, title: "Export the sprint report", type: "story", priority: "low", points: 3, assignee: "Sam Lee" },
    ],
  },
  {
    name: "In progress",
    bar: "border-status-progress-bar",
    cards: [
      { number: 8, title: "Drag and drop on the backlog", type: "story", priority: "high", points: 5, assignee: "Priya Nair" },
      {
        number: 9,
        title: "Retry failed attachment uploads",
        type: "bug",
        priority: "highest",
        points: 2,
        assignee: "Aiko Tanaka",
        blocked: true,
      },
    ],
  },
  {
    name: "Done",
    bar: "border-status-done-bar",
    cards: [{ number: 4, title: "Connect the SMTP server", type: "task", priority: "medium", points: 1, assignee: "Sam Lee" }],
  },
];

function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-[1120px] px-5", className)} {...props} />;
}

function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex max-w-[640px] flex-col gap-2">
      <p className="text-[11px] font-semibold tracking-wide text-primary-strong uppercase">{eyebrow}</p>
      <h2 id={id} className="text-xl font-semibold md:text-[28px] md:leading-tight">
        {title}
      </h2>
      {children ? <p className="text-base text-muted-foreground">{children}</p> : null}
    </div>
  );
}

function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
          <Image src="/logo.svg" alt="" aria-hidden="true" width={24} height={24} className="size-6" priority />
          <span className="text-base font-semibold">{APP_NAME}</span>
        </Link>
        <nav aria-label="Page sections" className="hidden items-center gap-1 md:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="#features">Features</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#self-hosting">Self-hosting</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#access">Access</Link>
          </Button>
        </nav>
        <Button asChild size="sm">
          <Link href="/login">Sign in</Link>
        </Button>
      </Container>
    </header>
  );
}

function BoardPreview() {
  return (
    // Decorative product sketch: the surrounding copy carries the meaning, so hide it from assistive tech.
    <div aria-hidden="true" className="rounded-xl border border-border bg-muted p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-semibold">Sprint 4</span>
        <span className="text-xs text-muted-foreground">Ship the backlog · 5 days left</span>
        <Lozenge tone="progress" className="ml-auto">
          Active
        </Lozenge>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PREVIEW_COLUMNS.map((col) => (
          <div key={col.name} className={`flex flex-col gap-2.5 border-t-[3px] pt-2 ${col.bar}`}>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold">{col.name}</span>
              <span className="text-muted-foreground">{col.cards.length}</span>
            </div>
            {col.cards.map((card) => (
              <div key={card.number} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                <p className="line-clamp-2 text-sm font-medium">{card.title}</p>
                <div className="flex items-center gap-2">
                  <TypeDot type={card.type} />
                  <IssueKey projectKey="DEMO" number={card.number} />
                  {card.blocked ? <Lozenge tone="danger">Blocked</Lozenge> : null}
                  <span className="ml-auto flex items-center gap-2">
                    <PriorityIcon priority={card.priority} />
                    <Lozenge>{card.points}</Lozenge>
                    <UserAvatar name={card.assignee} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="border-b border-border">
      <Container className="flex flex-col gap-10 py-12 md:py-20">
        <div className="flex max-w-[720px] flex-col gap-5">
          <Lozenge tone="neutral" className="self-start">
            Self-hosted · Invitation only
          </Lozenge>
          <h1 id="hero-title" className="text-[32px] leading-[1.15] font-semibold tracking-tight md:text-[48px]">
            Issues, sprints and a wiki in one calm workspace.
          </h1>
          <p className="text-lg text-muted-foreground md:text-xl">
            A lightweight Jira and wiki for teams that want to plan work and write things down, on a server they control.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="#features">See what is inside</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Access is by invitation only. Ask a workspace owner to invite you.</p>
        </div>
        <BoardPreview />
      </Container>
    </section>
  );
}

function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="features-title" eyebrow="Features" title="Everything a small team needs to plan, build and document.">
          Issues and a wiki share one search, one set of people and one set of permissions.
        </SectionHeading>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
                <Icon className="size-4" />
              </span>
              <h3 className="text-base font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Keyboard() {
  return (
    <section aria-labelledby="keyboard-title" className="border-b border-border bg-muted">
      <Container className="flex flex-col gap-6 py-12 md:flex-row md:items-center md:justify-between md:py-14">
        <div className="flex max-w-[460px] flex-col gap-2">
          <h2 id="keyboard-title" className="flex items-center gap-2 text-xl font-semibold">
            <Command className="size-4 text-rail-foreground" aria-hidden="true" />
            Built for the keyboard
          </h2>
          <p className="text-base text-muted-foreground">
            Create, search and move around without reaching for the mouse. Press ? anywhere to see every shortcut.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
          {SHORTCUTS.map(({ keys, label }) => (
            <li key={label} className="flex items-center gap-2 text-sm">
              <span className="flex gap-1">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
              <span className="text-muted-foreground">{label}</span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function SelfHosting() {
  return (
    <section id="self-hosting" aria-labelledby="self-hosting-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid gap-8 py-12 md:grid-cols-2 md:gap-12 md:py-16">
        <SectionHeading id="self-hosting-title" eyebrow="Self-hosting" title="Your data stays on your server.">
          Nothing here depends on a third-party service: it is PostgreSQL, S3-compatible file storage and your own mail server.
        </SectionHeading>
        <ul className="flex flex-col gap-3">
          {SELF_HOSTING.map((line) => (
            <li key={line} className="flex gap-3 text-sm">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Access() {
  return (
    <section id="access" aria-labelledby="access-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="access-title" eyebrow="Access" title="Invitation only, on purpose.">
          There is no public signup. People join when a workspace owner invites them, which keeps the app safe on a public server.
        </SectionHeading>
        <ol className="grid gap-4 md:grid-cols-3">
          {ACCESS_STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary-subtle font-mono text-xs font-medium text-primary-strong">
                {i + 1}
              </span>
              <h3 className="text-base font-semibold">{step.title}</h3>
              <p className="text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" />
            Email codes, optional two-factor authentication and per-account session control.
          </span>
        </div>
      </Container>
    </section>
  );
}

function SiteFooter() {
  return (
    <footer>
      <Container className="flex flex-wrap items-center justify-between gap-3 py-6 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <Image src="/logo.svg" alt="" aria-hidden="true" width={16} height={16} className="size-4" />
          {APP_NAME} · Access is by invitation only
        </span>
        <Link
          href="/login"
          className="rounded-md font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 outline-none"
        >
          Sign in
        </Link>
      </Container>
    </footer>
  );
}

/** Public marketing page for logged-out visitors at `/`. Invitation only: sign in is the only call to action, never signup. */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Hero />
        <Features />
        <Keyboard />
        <SelfHosting />
        <Access />
      </main>
      <SiteFooter />
    </div>
  );
}
