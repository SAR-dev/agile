"use client";

import * as React from "react";

const KEY = "layout:rail-collapsed";

/** The person's own rail choice, remembered in this browser. */
export function useRailCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = React.useState(false);
  React.useLayoutEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(KEY) === "1");
    } catch {
      // Storage can be blocked; the rail then starts expanded.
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
