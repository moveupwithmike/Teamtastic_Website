import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { screen, fireEvent } from "@testing-library/dom";
import HostedReview from "./hosted-review";

afterEach(() => vi.unstubAllGlobals());

it("keeps the provider relationship and earlier booking evidence clear", () => {
  const html = renderToStaticMarkup(<HostedReview rows={[{
    id: 8, person: "Sample", company: "Example", partner: "Example Events",
    activity: "Game show", date: "2025-06-02", tier: 1, relatedDate: "2023-03-14",
    reason: "Booking role on the displayed date", match: "email",
  }]} />);
  expect(html).toContain("Events you hosted for other providers");
  expect(html).toContain("separate from Teamtastic customers, bookings, active deals");
  expect(html).toContain("You hosted for Example Events");
  expect(html).toContain("Named on provider bookings");
  expect(html).toContain("another event you hosted on Mar 14, 2023");
  expect(html).toContain("Event contacts and support");
  expect(html).toContain("Needs review");
  expect(html).toContain("Outreach disabled");
  expect(html).not.toMatch(/Booking role on the displayed date|historical contacts|Repeat organizers|mailto:|<form/i);
});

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
    expect(screen.getByText(/387 potential warm prospects/)).toBeInTheDocument();
    click(screen.getByLabelText("Next page"));
    expect(screen.getByRole("status")).toHaveTextContent("21–40");
    click(screen.getByRole("button",{name:/Multiple events/}));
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
