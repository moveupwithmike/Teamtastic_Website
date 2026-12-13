import { act } from "react";
import { createRoot } from "react-dom/client";
import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import GamesCatalog from "./GamesCatalog";

it("groups the supplied game lineup and finds a game by its alternate name", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const user = userEvent.setup();
  try {
    await act(async () => root.render(<GamesCatalog />));
    const puzzles = screen.getByRole("button", { name: /Word, logic & memory/ });
    await act(async () => user.click(puzzles));
    expect(puzzles).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Escape Room – Five Challenges" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Buzz Showdown" })).toBeNull();

    await act(async () => user.click(screen.getByRole("button", { name: /All games/ })));
    const search = screen.getByRole("textbox", { name: "Search games" });
    await act(async () => user.type(search, "Buzz In"));
    expect(screen.getByRole("heading", { name: "Buzz Showdown" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Escape Room – Five Challenges" })).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  }
});
