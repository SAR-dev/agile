"use client";

/**
 * Last-resort boundary for failures in the root layout itself (where
 * app/error.tsx cannot render). It replaces the root layout, so it must
 * render its own <html>/<body> and cannot rely on providers, translations
 * or generated CSS — hence the inline styles and plain text. Keep it
 * self-contained; do not import app components here.
 */
export default function GlobalError({ error, retry, reset }: { error: unknown; retry: () => void; reset?: () => void }) {
  const referenceId = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
  return (
    <html lang="en">
      <head>
        <style>{`@media (prefers-color-scheme: dark){body{background:rgb(27 25 22)!important;color:rgb(236 231 222)!important}p{color:rgb(168 158 145)!important}button{border-color:rgb(79 195 181)!important;background:rgb(79 195 181)!important;color:rgb(12 32 29)!important}}`}</style>
      </head>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#FBFAF7",
          color: "#2B2622",
          fontFamily: "system-ui, sans-serif",
          padding: "20px",
          boxSizing: "border-box",
        }}
      >
        <main style={{ maxWidth: "28rem", textAlign: "center" }}>
          <p style={{ fontFamily: "monospace", fontSize: "12px", color: "#6F655B", margin: "0 0 4px" }}>500</p>
          <h1 style={{ fontSize: "22px", fontWeight: 600, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ fontSize: "13px", color: "#6F655B", margin: "0 0 16px" }}>
            The page could not be loaded. Please try again{referenceId ? ` (reference ${referenceId})` : ""}.
          </p>
          <button
            type="button"
            onClick={() => (reset ?? retry)()}
            style={{
              height: "32px",
              padding: "0 16px",
              borderRadius: "8px",
              border: "1px solid #0F766E",
              background: "#0F766E",
              color: "#FFFFFF",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
