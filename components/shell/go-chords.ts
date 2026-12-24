import type { GoChord } from "@/lib/shortcuts";

/**
 * Runs the destination of one `G` chord. Extracted from CommandCenter's key
 * handler so that component stays under the size ratchet; `goProject` receives
 * a project subpath ("" for the project root) and `go` a workspace path.
 */
export function runGoChord(
  chord: GoChord,
  { base, go, goProject }: { base: string; go: (path: string) => void; goProject: (suffix: string) => void },
): void {
  switch (chord) {
    case "overview":
      goProject("");
      break;
    case "board":
      goProject("board");
      break;
    case "tickets":
      goProject("tickets");
      break;
    case "epics":
      goProject("epics");
      break;
    case "sprints":
      goProject("sprints");
      break;
    case "roadmap":
      goProject("roadmap");
      break;
    case "wiki":
      go(`${base}/wiki`);
      break;
    case "home":
      go(base);
      break;
    case "dashboard":
      // The dashboard was folded into Home; G D stays as an alias.
      go(base);
      break;
    case "notifications":
      go(`${base}/notifications`);
      break;
  }
}
