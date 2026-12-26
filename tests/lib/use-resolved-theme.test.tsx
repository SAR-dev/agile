// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useResolvedTheme } from "@/lib/theme/use-resolved-theme";

describe("useResolvedTheme", () => {
  let matchMediaMock: { matches: boolean; addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    matchMediaMock = {
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(window, "matchMedia", { writable: true, value: vi.fn(() => matchMediaMock) });
    document.documentElement.dataset.theme = "light";
  });

  afterEach(() => {
    delete document.documentElement.dataset.theme;
  });

  it("resolves to light for a light preference", () => {
    document.documentElement.dataset.theme = "light";
    const { result } = renderHook(() => useResolvedTheme());
    expect(result.current).toBe("light");
  });

  it("resolves to dark for a dark preference", () => {
    document.documentElement.dataset.theme = "dark";
    const { result } = renderHook(() => useResolvedTheme());
    expect(result.current).toBe("dark");
  });

  it("resolves system preference via matchMedia", () => {
    document.documentElement.dataset.theme = "system";
    matchMediaMock.matches = true;
    const { result } = renderHook(() => useResolvedTheme());
    expect(result.current).toBe("dark");
  });

  it("tracks OS changes for system preference", () => {
    document.documentElement.dataset.theme = "system";
    matchMediaMock.matches = false;
    const { result } = renderHook(() => useResolvedTheme());
    expect(result.current).toBe("light");
    const changeHandler = matchMediaMock.addEventListener.mock.calls[0][1] as () => void;
    matchMediaMock.matches = true;
    act(() => changeHandler());
    expect(result.current).toBe("dark");
  });
});
