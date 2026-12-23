"use client";

/**
 * Lets any entry point ask for the first-use confirmation where the person is.
 * The dialog lives in the workspace layout, because the menus that ask for it
 * unmount as soon as they close.
 */
type Ask = () => Promise<boolean>;

let host: Ask | null = null;

export function registerNoticeHost(ask: Ask): () => void {
  host = ask;
  return () => {
    if (host === ask) host = null;
  };
}

/** Resolves true once confirmed, false when declined (or when nothing can show the dialog). */
export function requestNotice(): Promise<boolean> {
  return host ? host() : Promise.resolve(false);
}
