/** Public headlines are research evidence, never confirmed purchasing intent. */
export function eventSignal(title: string, companyName: string) {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const company = normalize(companyName);
  if (company.length < 3 || !(` ${normalize(title)} `).includes(` ${company} `)) return null;
  const patterns: Array<[string, RegExp]> = [
    ["offsite", /\b(offsite|off-site|team retreat)\b/i],
    ["onboarding", /\b(onboarding|intern program|new hire orientation)\b/i],
    ["employee_appreciation", /\b(employee appreciation|employee recognition|staff appreciation)\b/i],
    ["holiday", /\b(holiday party|holiday event|year-end celebration)\b/i],
    ["team_event", /\b(team building|team-building|team social|corporate game show)\b/i],
  ];
  const match = patterns.find(([, pattern]) => pattern.test(title));
  if (!match) return null;
  return { event_type: match[0], intent_kind: "company_activity", signal_type: `event_${match[0]}` };
}
