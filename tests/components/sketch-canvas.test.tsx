// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SketchCanvas from "@/components/tickets/sketch-canvas";

const mocks = vi.hoisted(() => ({ loadFromBlob: vi.fn(), exportToSvg: vi.fn(), getSceneVersion: vi.fn(), excalidraw: vi.fn() }));

vi.mock("@excalidraw/excalidraw/index.css", () => ({}));
vi.mock("@excalidraw/excalidraw", () => ({
  loadFromBlob: (...args: unknown[]) => mocks.loadFromBlob(...args),
  exportToSvg: (...args: unknown[]) => mocks.exportToSvg(...args),
  getSceneVersion: (...args: unknown[]) => mocks.getSceneVersion(...args),
  Excalidraw: (props: { excalidrawAPI: (api: unknown) => void; onChange: (elements: unknown[]) => void; langCode: string }) => (
    <div data-testid="excalidraw" data-lang={props.langCode}>
      <button
        type="button"
        onClick={() =>
          props.excalidrawAPI({
            getSceneElements: () => [{ id: "e1" }],
            getAppState: () => ({ theme: "light" }),
            getFiles: () => ({}),
          })
        }
      >
        mount-api
      </button>
      <button type="button" onClick={() => props.onChange([{ id: "e1", isDeleted: false }])}>
        add-element
      </button>
      <button type="button" onClick={() => props.onChange([{ id: "e1", isDeleted: true }])}>
        delete-element
      </button>
      <button type="button" onClick={() => props.onChange([])}>
        empty
      </button>
    </div>
  ),
}));
vi.mock("@/lib/theme/use-resolved-theme", () => ({ useResolvedTheme: () => "light" }));

const svg = "<svg xmlns='http://www.w3.org/2000/svg'><metadata>scene</metadata></svg>";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loadFromBlob.mockResolvedValue({ elements: [{ id: "e1" }], appState: {}, files: {} });
  mocks.exportToSvg.mockResolvedValue(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  mocks.getSceneVersion.mockImplementation((elements: unknown[]) => elements.length);
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof SketchCanvas>> = {}) =>
  render(<SketchCanvas initialSvg={null} langCode="en" onReady={vi.fn()} onStateChange={vi.fn()} onLoadError={vi.fn()} {...props} />);

describe("SketchCanvas", () => {
  it("sets the local Excalidraw asset path at module load", () => {
    expect((window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH).toBe("/excalidraw-assets/");
  });

  it("renders a blank canvas and reports empty state changes", async () => {
    const onStateChange = vi.fn();
    ui({ onStateChange });
    expect(await screen.findByTestId("excalidraw")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "add-element" }));
    });
    expect(onStateChange).toHaveBeenCalledWith({ empty: false, dirty: false });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "delete-element" }));
    });
    expect(onStateChange).toHaveBeenCalledWith({ empty: true, dirty: false });
  });

  it("exports the scene as a sketch SVG File", async () => {
    let handle: Parameters<React.ComponentProps<typeof SketchCanvas>["onReady"]>[0] | null = null;
    const onReady = vi.fn((ready) => {
      handle = ready;
    });
    ui({ onReady });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "mount-api" }));
    });
    expect(onReady).toHaveBeenCalledTimes(1);
    const file = await handle!.exportFile();
    expect(file.name).toMatch(/\.svg$/);
    expect(file.type).toBe("image/svg+xml");
    expect(mocks.exportToSvg).toHaveBeenCalledWith(
      expect.objectContaining({ appState: expect.objectContaining({ exportEmbedScene: true, exportWithDarkMode: false }) }),
    );
  });

  it("loads a stored sketch and clears the loading state", async () => {
    ui({ initialSvg: svg });
    await waitFor(() => expect(mocks.loadFromBlob).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId("excalidraw")).toBeTruthy();
  });

  it("reports a load error for an unreadable stored sketch", async () => {
    const onLoadError = vi.fn();
    mocks.loadFromBlob.mockResolvedValueOnce({ elements: [], appState: {}, files: {} });
    ui({ initialSvg: svg, onLoadError });
    await waitFor(() => expect(onLoadError).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("excalidraw")).toBeNull();
  });
});
