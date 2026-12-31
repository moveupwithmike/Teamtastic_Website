import { afterEach, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { screen, fireEvent } from "@testing-library/dom";
import HostedReview from "./hosted-review";

afterEach(() => vi.unstubAllGlobals());

it("filters locally, resets pagination and keeps holds visible", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const host=document.createElement("div");
  document.body.append(host);
  const root=createRoot(host);
  const rows=Array.from({length:387},(_,i)=>({
    id:i, person:"Person "+i, company:"Example", group:1, held:i===362,
    tier:[10,18,22].includes(i)?2:i===362?4:3, date:"2025-06-02", activity:"Game show",
    partner:"Provider", match:"email", reason:"Sample"
  }));
  const click=el=>act(()=>{fireEvent.click(el);});
  try {
    act(()=>root.render(<HostedReview rows={rows} />));
    click(screen.getByLabelText("Next page"));
    expect(screen.getByRole("status")).toHaveTextContent("21–40");
    click(screen.getByRole("button",{name:/Repeat organizers/}));
    expect(screen.getByRole("status")).toHaveTextContent("1–3 of 3");
    act(()=>{fireEvent.change(screen.getByLabelText("Search contacts"),{target:{value:"Person 18"}});});
    expect(screen.getByRole("status")).toHaveTextContent("1–1 of 1");
    click(screen.getByText("Reset"));
    click(screen.getByLabelText("On hold only"));
    expect(screen.getByText("Person 362")).toBeInTheDocument();
    expect(host.querySelectorAll("details")).toHaveLength(1);
  } finally {
    act(()=>root.unmount());
    host.remove();
  }
});
