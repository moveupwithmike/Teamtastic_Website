import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/dom";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

import MorningSalesBrief from "./morning-sales-brief";

let root;
function render(element) {
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  flushSync(() => root.render(element));
  return {container};
}
const sample = {
  version:1, asOf:"2026-12-31T20:00:00Z", mailboxCurrent:true,
  sections:{
    inquiries:{total:1,cards:[{name:"Sample organizer",company:"Example team",interest:"Trivia",
      eventDate:"2027-01-01",score:87,evidenceAt:"2026-12-31T19:00:00Z",reason:"qualified",
      communication:"draft"}]},
    proposals:{total:1,cards:[{name:"Planner",reason:"decision",deadline:"2027-01-02",
      dueAt:"2026-12-30T10:00:00Z",communication:"sent"}]},
  },
};

function snapshot(data) {
  return { ready:true, ...data, sections:["customers","inquiries","followups","proposals","previous","research"]
    .map(key=>({key,total:0,cards:[],...data.sections[key]})) };
}
afterEach(() => { root?.unmount(); root = null; document.body.replaceChildren(); });
it("keeps research separate from the six categories and calendar with only a read-only link", () => {
  const brief = { ...snapshot(sample), research: { ready: true, dated: 1, timing: 2, role: 0,
    hold: 0, identity: 17, nextDate: "2027-02-02" },
    calendar: { ready: true, upcoming: [0,0,0,0], lostTotal: 0, next: [], losses: [] } };
  const { container } = render(<MorningSalesBrief brief={brief} />);
  expect(screen.getAllByRole("button")).toHaveLength(6);
  expect(screen.getByText("Opportunity Calendar")).toBeVisible();
  const panel = within(screen.getByRole("region", { name: "Prospect research" }));
  expect(panel.getByText("Feb 2, 2027")).toBeVisible();
  expect(panel.getByText(/Research only · no outreach/)).toBeVisible();
  expect(panel.getByRole("link")).toHaveAttribute("href", "/office/prospect-research");
  expect(panel.queryByRole("button")).toBeNull();
  expect(container.querySelector("form,input,textarea")).toBeNull();
});

it("distinguishes unavailable research from an empty list without hiding sales", () => {
  render(<MorningSalesBrief brief={{ ...snapshot(sample), research: { ready: false } }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Research priorities unavailable");
  expect(screen.queryByText("Dated activity")).toBeNull();
  expect(screen.getByText("Example team")).toBeVisible();
});
describe("Morning sales brief", () => {
  it("switches sections entirely in the browser", () => {
    const brief = snapshot(sample);
    const {container} = render(<MorningSalesBrief brief={brief}/>);
    expect(screen.getAllByRole("button")).toHaveLength(6);
    expect(screen.getByText("Example team")).toBeVisible();
    expect(screen.getByText(/Trivia · Jan 1, 2027/)).toBeVisible();
    expect(screen.getByText(/Score 87/)).toBeVisible();
    expect(screen.getByText(/draft on file/i)).toBeVisible();
    flushSync(() => fireEvent.click(screen.getByRole("button",{name:/Proposals/})));
    expect(screen.getByText("Planner")).toBeVisible();
    expect(screen.getByText(/Overdue/)).toBeVisible();
    expect(screen.getByText("Jan 2, 2027")).toBeVisible();
    flushSync(() => fireEvent.click(screen.getByRole("button",{name:/Previous customers/})));
    expect(screen.getByText(/No matching records/)).toBeVisible();
    expect(container.querySelector("form, input, a, textarea, [contenteditable]")).toBeNull();
  });

  it("keeps full counts separate from the preview and warns about stale mail", async () => {
    const data = {...sample, mailboxCurrent:false, sections:{research:{total:106,
      cards:Array.from({length:12},(_,i)=>({name:"Candidate "+i,reason:"research",communication:"hold"}))}}};
    const brief = snapshot(data);
    render(<MorningSalesBrief brief={brief}/>);
    expect(screen.getByText(/Showing the first 12 of 106/)).toBeInTheDocument();
    expect(screen.getByText(/Gmail sync is incomplete/)).toBeInTheDocument();
    expect(within(screen.getByRole("group",{name: /priorities/i})).getByText("106")).toBeInTheDocument();
  });

  it("does not show a false empty queue when reads fail",()=>{
    render(<MorningSalesBrief brief={{ready:false}}/>);
    expect(screen.getByRole("alert")).toHaveTextContent("unavailable");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

it("opens verified calendar details locally without changing any other priority", () => {
  const brief = snapshot(sample);
  const previous = brief.sections.find(section => section.key === "previous");
  previous.total = 1;
  previous.cards = [{ kind: "customer", company: "Sample studio", name: "Organizer", day: "2026-11-28",
    prior: "2026-08-30", reviewAt: "2026-11-28T14:00:00Z", confidence: "moderate",
    explanation: "A verified completed event supports a 90-day review only." }];
  brief.calendar = { ready: true, upcoming: [0,0,0,0], lostTotal: 0, next: [], losses: [] };
  const { container } = render(<MorningSalesBrief brief={brief} />);
  flushSync(() => fireEvent.click(screen.getByRole("button", { name: /Previous customers/ })));
  expect(screen.getByText("Sample studio")).toBeVisible();
  expect(screen.getByText(/Aug 30, 2026/)).toBeVisible();
  expect(screen.getByText(/No outreach is authorized/)).toBeVisible();
  flushSync(() => fireEvent.click(screen.getByRole("button", { name: /qualified inquiries/ })));
  expect(screen.getByText("Example team")).toBeVisible();
  expect(screen.getByText("Opportunity Calendar")).toBeVisible();
  expect(container.querySelector("form, input, textarea, [contenteditable], a[href^='mailto:']")).toBeNull();
});
