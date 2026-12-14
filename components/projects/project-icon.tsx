"use client";

import {
  BookOpen,
  Bug,
  ChartColumn,
  Cloud,
  Code,
  Compass,
  Database,
  Flame,
  FlaskConical,
  Globe,
  Heart,
  Leaf,
  Lock,
  type LucideIcon,
  Megaphone,
  Package,
  Palette,
  Rocket,
  Server,
  Shield,
  Smartphone,
  Star,
  Terminal,
  Wrench,
  Zap,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage, avatarTint } from "@/components/ui/avatar";
import { type ProjectIconData, type ProjectIconPreset, presetOf, uploadedIconSrc } from "@/lib/projects/icons";
import { cn } from "@/lib/utils";

export const PRESET_ICONS: Record<ProjectIconPreset, LucideIcon> = {
  rocket: Rocket,
  star: Star,
  zap: Zap,
  flame: Flame,
  bug: Bug,
  code: Code,
  terminal: Terminal,
  database: Database,
  server: Server,
  cloud: Cloud,
  globe: Globe,
  smartphone: Smartphone,
  shield: Shield,
  lock: Lock,
  wrench: Wrench,
  package: Package,
  "book-open": BookOpen,
  megaphone: Megaphone,
  "chart-column": ChartColumn,
  palette: Palette,
  "flask-conical": FlaskConical,
  heart: Heart,
  leaf: Leaf,
  compass: Compass,
};

/** A project's tile: uploaded image, preset glyph, or initials from its key. Decorative: show the name or key beside it. */
export function ProjectIcon({ projectId, projectKey, iconKey, className }: ProjectIconData & { className?: string }) {
  const src = uploadedIconSrc(projectId, iconKey);
  const preset = presetOf(iconKey);
  const Glyph = preset ? PRESET_ICONS[preset] : null;
  return (
    <Avatar aria-hidden="true" className={cn("size-5 rounded-md", className)}>
      {src ? <AvatarImage key={src} src={src} alt="" className="object-cover" /> : null}
      <AvatarFallback className={cn("rounded-[inherit] text-[9px]", avatarTint(projectId))}>
        {Glyph ? <Glyph className="size-3/5" /> : projectKey.slice(0, 2)}
      </AvatarFallback>
    </Avatar>
  );
}
