import type { Workspace } from "@/lib/mock/types";

export const WORKSPACES: Workspace[] = [
  {
    id: "ws-acme",
    slug: "acme",
    name: "Acme",
    initials: "AC",
    role: "owner",
    memberCount: 12,
    description: "Product and engineering workspace",
  },
  {
    id: "ws-northwind",
    slug: "northwind",
    name: "Northwind",
    initials: "NW",
    role: "member",
    memberCount: 6,
    description: "Operations workspace",
  },
];
