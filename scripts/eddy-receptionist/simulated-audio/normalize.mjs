// Deliberately small English vocabulary for fictional event rehearsals.
export function normalizeSpeech(value, pendingDay="") {
  const small="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const tens="zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const ord="zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ");
  const months="january february march april may june july august september october november december".split(" ");
  let text=value.trim().toLowerCase().replaceAll("’","'").replace(/\s+/g," ")
    .replace(/\bnon[ -]competitive\b/g,"noncompetitive")
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?=[a-z])/g,"$1 ")
    .replace(/\b([ap])\.?\s+m\.?(?=\W|$)/g,"$1m")
    .replace(/\b([ap])\.m\./g,"$1m");
  const numbers=new Map();
  for (let n=0;n<100;n++) {
    const unit=n%10;
    numbers.set(small[n] || tens[Math.floor(n/10)]+(unit?" "+small[unit]:""),String(n));
    if (n<=31) numbers.set(ord[n] || (n===30?"thirtieth":tens[Math.floor(n/10)]+" "+ord[unit]),String(n));
  }
  const keys=[...numbers.keys()].sort((a,b)=>b.length-a.length).join("|");
  text=text.replace(new RegExp("\\b(?:twenty|two thousand(?: and)?) ("+keys+")\\b","g"),
    (match,num)=>Number(numbers.get(num))>=20 ? "20"+numbers.get(num) : match);
  text=text.replace(new RegExp("\\b(?:"+keys+")\\b","g"),match=>numbers.get(match))
    .replace(/\b(?:a|([1-9])) hundred(?: (?:and )?(\d{1,2}))?\b/g,(_,h,u)=>String(Number(h||1)*100+Number(u||0)))
    .replace(/\b(\d{1,2}) (\d{2}) (am|pm)\b/g,"$1:$2 $3")
    .replace(/\bnoon\b/g,"12 pm").replace(/\bmidnight\b/g,"12 am")
    .replace(/^actually,? (\d{1,3})(?=\s*(?:guests|people|[.!]|$))/,"make it $1");
  if (pendingDay && /^20\d\d[.!]?$/.test(text)) text=pendingDay+" "+text.slice(0,4);
  const day=text.match(/\b([a-z]+) (\d{1,2})(?:st|nd|rd|th)?\b/);
  const incomplete=day && months.includes(day[1]) && !/\b20\d\d\b/.test(text);
  if (/\b(?:london|gmt|bst|cet|ist|aest|tokyo|sydney|paris)\b/.test(text)) {
    return {ask:"Please repeat the time with a supported US time zone or UTC."};
  }
  if (/\b\d+ (?:or|to) \d+\b/.test(text) || /\b(?:maybe|not sure|could be|thousand)\b.*\d/.test(text) || /\bthousand\b/.test(text)) {
    return {ask:"I’m unsure which number you meant. Please repeat one value."};
  }
  if (/\b(?:at|around) \d{1,2}(?::\d\d)?\b(?!:|\s*(?:am|pm)\b)/.test(text)) {
    return {ask:"Please say the local time with AM or PM and a time zone."};
  }
  return {text,day:incomplete ? day[1]+" "+day[2] : ""};
}
