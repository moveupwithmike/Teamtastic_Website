import "server-only";

// Rank research work only. Company grouping is for display and never establishes
// an individual match. The caller has already reconciled the full snapshot.
function classify(person, group) {
  if (person.stage === "no_match") return { bucket: "noMatch" };
  if (person.stage === "discovery") return { bucket: "identity" };
  if (person.stage !== "enriched") throw Error("Unknown research stage");
  if (person.review === "completed") return { bucket: "completed" };
  if (!group.match || !["open", "in_progress"].includes(person.review)) {
    return { bucket: "hold", reason: "ambiguous" };
  }
  const { state, items } = group.evidence;
  if (!["current", "none", "stale"].includes(state)) return { bucket: "hold", reason: state };
  if (!["events", "people"].includes(person.fit)) return { bucket: "role", reason: state };
  if (state !== "current") return { bucket: "timing", reason: state };

  // One priority per person, even if several announcements were reviewed.
  const [event] = [...items].sort((a, b) => a.event.localeCompare(b.event)
    || Date.parse(b.published) - Date.parse(a.published) || a.url.localeCompare(b.url));
  return { bucket: "dated", event };
}

function compare(a, b) {
  if (a.event && b.event) {
    const timing = a.event.event.localeCompare(b.event.event)
      || Date.parse(b.event.published) - Date.parse(a.event.published);
    if (timing) return timing;
  }
  return a.company.localeCompare(b.company, "en") || a.first.localeCompare(b.first, "en")
    || (a.role || "").localeCompare(b.role || "", "en") || a.searchDate.localeCompare(b.searchDate);
}

export function researchPriorities(companies) {
  const groups = { dated: [], timing: [], role: [], identity: [], hold: [], noMatch: [], completed: [] };
  for (const group of companies) {
    for (const person of group.people) {
      const { bucket, ...evidence } = classify(person, group);
      groups[bucket].push({ company: group.company, ...person, ...evidence });
    }
  }
  for (const rows of Object.values(groups)) rows.sort(compare);
  return groups;
}
