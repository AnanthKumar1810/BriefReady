// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { copyText } from "./clipboard";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("copies using the legacy command after permission denial and restores focus", async () => {
  const button = document.createElement("button");
  document.body.append(button);
  button.focus();
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
  const copy = vi.fn(() => document.querySelector("textarea")?.value === "brief");
  Object.defineProperty(document, "execCommand", { configurable: true, value: copy });
  try {
    await copyText("brief");
    expect(copy).toHaveBeenCalledWith("copy");
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  } finally {
    Reflect.deleteProperty(document, "execCommand");
    button.remove();
  }
});

it("remounts a fresh workspace after a render error", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  let broken = true;
  function TestWorkspace() {
    if (broken) throw new Error("render failure");
    return createElement("p", null, "New review");
  }
  render(createElement(ErrorBoundary, { children: createElement(TestWorkspace) }));
  broken = false;
  fireEvent.click(screen.getByRole("button", { name: "Reset Workspace" }));
  expect(screen.getByText("New review")).toBeTruthy();
});
