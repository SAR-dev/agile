"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Bell, ChevronDown, Info, Mail, Star } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { AvatarGroup } from "@/components/ui/avatar-group";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { BarChartCard, CHART_COLORS, LineChartCard } from "@/components/ui/chart";
import { Combobox } from "@/components/ui/combobox";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { DatePicker } from "@/components/ui/date-picker";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { MultiSelect } from "@/components/ui/multi-select";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { StatTile } from "@/components/ui/stat-tile";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Section } from "./section";

const OPTIONS = [
  { value: "ana", label: "Ana Novak" },
  { value: "kenji", label: "Kenji Tanaka" },
  { value: "rafi", label: "Rafi Sayed" },
];

const ROWS = Array.from({ length: 12 }, (_, i) => `Row ${i + 1}`);

const CHART_DATA = [
  { name: "Mon", actual: 12, ideal: 14 },
  { name: "Tue", actual: 11, ideal: 12 },
  { name: "Wed", actual: 9, ideal: 10 },
  { name: "Thu", actual: 9, ideal: 8 },
  { name: "Fri", actual: 6, ideal: 6 },
];

const formSchema = z.object({ email: z.string().email("Enter a valid email") });
type FormValues = z.infer<typeof formSchema>;

export default function GenericShowcase() {
  const [combobox, setCombobox] = useState("ana");
  const [tags, setTags] = useState(["ana"]);
  const [date, setDate] = useState<Date | undefined>();
  const [switchOn, setSwitchOn] = useState(true);
  const [view, setView] = useState("list");
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { email: "" } });

  return (
    <>
      <Section title="Form + validation">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(() => toast.success("Form submitted"))} className="grid max-w-sm gap-3">
            <FormField<FormValues>
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="you@example.com" />
                  </FormControl>
                  <FormDescription>We never share your email.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="justify-self-end">
              Save
            </Button>
          </form>
        </Form>
      </Section>

      <Section title="Alerts + confirm">
        <div className="grid max-w-xl gap-2">
          <Alert>
            <Info />
            <AlertTitle>Heads up</AlertTitle>
            <AlertDescription>Archived pages are read-only.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <Mail />
            <AlertTitle>Delivery failed</AlertTitle>
            <AlertDescription>The invite email could not be sent.</AlertDescription>
          </Alert>
          <div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">Remove member</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove this member?</AlertDialogTitle>
                  <AlertDialogDescription>They will lose access to this workspace.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction>Remove</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </Section>

      <Section title="Combobox, multi-select, date">
        <div className="grid max-w-sm gap-3">
          <Combobox options={OPTIONS} value={combobox} onValueChange={setCombobox} placeholder="Pick an assignee" />
          <MultiSelect options={OPTIONS} values={tags} onValuesChange={setTags} placeholder="Add watchers" />
          <DatePicker value={date} onChange={setDate} />
          <Calendar selected={date} onSelect={setDate} />
        </div>
      </Section>

      <Section title="Switches, toggles, progress, spinner">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2 text-sm">
            <Switch aria-label="Notifications" checked={switchOn} onCheckedChange={setSwitchOn} /> Notifications
          </span>
          <ToggleGroup type="single" value={view} onValueChange={setView}>
            <ToggleGroupItem value="list">List</ToggleGroupItem>
            <ToggleGroupItem value="board">Board</ToggleGroupItem>
          </ToggleGroup>
          <div className="w-32">
            <Progress value={65} />
          </div>
          <Spinner />
        </div>
      </Section>

      <Section title="Breadcrumb, kbd, avatar group, stat tile">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="#">Workspace</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbEllipsis />
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>ENG-42</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Kbd>⌘K</Kbd>
          <Kbd>G B</Kbd>
          <AvatarGroup
            users={[
              { id: "1", name: "Ana Novak" },
              { id: "2", name: "Kenji Tanaka" },
              { id: "3", name: "Rafi Sayed" },
              { id: "4", name: "Jo Lee" },
            ]}
          />
          <StatTile label="Points done" value="34" hint="of 50 in sprint" icon={<Star />} />
        </div>
      </Section>

      <Section title="Scroll area + context menu">
        <div className="flex flex-wrap gap-3">
          <ScrollArea className="h-24 w-64 rounded-lg border border-border p-2 text-sm">
            {ROWS.map((row) => (
              <div key={row} className="h-7">
                {row}
              </div>
            ))}
          </ScrollArea>
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <Button variant="secondary" className="h-24">
                Right-click me
              </Button>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuLabel>Issue actions</ContextMenuLabel>
              <ContextMenuItem>Copy link</ContextMenuItem>
              <ContextMenuCheckboxItem checked>Watch</ContextMenuCheckboxItem>
              <ContextMenuSeparator />
              <ContextMenuItem variant="destructive">Delete</ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        </div>
      </Section>

      <Section title="Charts">
        <div className="grid gap-4 md:grid-cols-2">
          <LineChartCard
            data={CHART_DATA}
            series={[
              { key: "actual", label: "Actual", color: CHART_COLORS.primary },
              { key: "ideal", label: "Ideal", color: CHART_COLORS.todo },
            ]}
          />
          <BarChartCard data={CHART_DATA} series={[{ key: "actual", label: "Points", color: CHART_COLORS.progress }]} />
        </div>
      </Section>

      <Section title="Collapsible">
        <details className="rounded-lg border border-border bg-card p-3 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-medium">
            Show details <ChevronDown className="size-4" />
          </summary>
          <p className="mt-2 text-muted-foreground">Native disclosure for simple content.</p>
        </details>
        <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <Bell className="size-4" /> The Collapsible primitive is available from @/components/ui/collapsible.
        </p>
      </Section>
    </>
  );
}
