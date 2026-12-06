"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ErrorBoundaryProps = {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  onReset?: () => void;
  onError?: (error: Error, info: React.ErrorInfo) => void;
  className?: string;
};

type ErrorBoundaryState = {
  hasError: boolean;
  referenceId: string;
};

/** Stable-looking reference id for the prototype (no random values during render). */
function referenceIdFor(error: Error) {
  let hash = 0;
  for (const char of `${error.name}:${error.message}`) {
    hash = (hash * 31 + char.charCodeAt(0)) % 100000;
  }
  return `err_${hash.toString(16).padStart(5, "0")}`;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, referenceId: "err_00000" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, referenceId: referenceIdFor(error) };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Host apps pass a logger here; no console logging from UI code.
    this.props.onError?.(error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false, referenceId: "err_00000" });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div
        data-slot="error-boundary"
        className={cn(
          "flex flex-col items-start gap-3 rounded-lg border border-dashed border-border-strong bg-card p-5 text-left",
          this.props.className,
        )}
      >
        <div className="flex items-center gap-2">
          <TriangleAlert className="size-4 text-destructive" aria-hidden="true" />
          <h2 className="text-base font-semibold">Something went wrong</h2>
        </div>
        <p className="text-sm text-muted-foreground">This section couldn't be displayed. Try loading it again.</p>
        <p className="text-xs text-muted-foreground">
          Reference: <span className="font-mono text-foreground">{this.state.referenceId}</span>
        </p>
        <Button size="sm" onClick={this.handleRetry}>
          <RotateCcw className="size-4" aria-hidden="true" />
          Retry
        </Button>
      </div>
    );
  }
}

export { ErrorBoundary };
