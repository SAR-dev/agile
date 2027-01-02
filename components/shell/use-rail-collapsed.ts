"use client";

import * as React from "react";

const KEY = "layout:rail-collapsed";

/** The person's own rail choice, remembered in this browser; folded until they open it. */
export function useRailCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = React.useState(true);
  React.useLayoutEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(KEY) !== "0");
    } catch {
      // Storage can be blocked; the rail then stays folded.
    }
  }, []);
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      window.localStorage.setItem(KEY, collapsed ? "0" : "1");
    } catch {
      // The choice still holds until the shell remounts.
    }
  };
  return [collapsed, toggle];
}
