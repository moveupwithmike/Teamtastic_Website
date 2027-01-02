// @vitest-environment node
import { vi, expect, it, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { loadClosingReview } from "@/lib/server/office/closing-review";
import Page from "./page";

const {auth,rpc}=vi.hoisted(()=>({auth:vi.fn(),rpc:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/office-auth",()=>({getOfficeDb:auth}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("hidden");}}));

const user={id:"test-owner",email:"owner@example.invalid"};
const asOf="2027-01-12T15:00:00Z";
const id=n=>"11111111-2222-4444-8888-"+String(n).padStart(12,"0");
const revision="2027-01-10T15:00:00Z";
function fixture(overrides={},n=1) {
  const start="2027-02-15T19:00:00Z";
  const base={
    classification:"production",deal:id(n),prospect:id(100),lead:id(200+n),status:"open",
    first:"Alex",company:"Sample Studio",expectedRevision:revision,history:[],payments:[],
    openReply:false,deliveryUncertain:false,identityConflict:false,ambiguous:false,paymentConflict:false,
    event:{id:id(300+n),start,duration:60,zone:"America/New_York"},
    hold:{event:id(300+n),start,duration:60,until:"2027-01-16T15:00:00Z",status:"tentative"},
    offer:{id:id(400+n),revision,versions:1,state:"sent",deal:id(n),expires:"2027-01-20",
      decision:"2027-01-18",packageName:"Sample team game",priceApproved:true,approver:user.email,
      requestValid:true,currency:"usd",totalCents:120000,kind:"deposit",dueCents:30000},
  };
  const row={...base,...overrides};
  for (const key of ["event","hold","offer"]) {
    if(overrides[key]) row[key]={...base[key],...overrides[key]};
  }
  return row;
}
const snapshot=(...items)=>({version:1,asOf,mailboxCurrent:true,expected:items.length,items});
const read=async data=>{
  rpc.mockResolvedValueOnce({data});
  return loadClosingReview({db:{rpc},user});
};
beforeEach(()=>{
  vi.spyOn(Date,"now").mockReturnValue(Date.parse(asOf));
  vi.stubGlobal("fetch",vi.fn(()=>{throw Error("No external calls");}));
  vi.stubEnv("EDDY_CLOSING_ENABLED","true");
  vi.stubEnv("EDDY_CLOSING_OWNER_ID",user.id);
  vi.stubEnv("EDDY_CLOSING_PREVIEWS_ENABLED","true");
  vi.stubEnv("EDDY_CLOSING_PREVIEW_TEMPLATE","teamtastic-review-v1");
  auth.mockResolvedValue({db:{rpc},user});
});
afterEach(()=>{
  expect(fetch).not.toHaveBeenCalled();
  for (const call of rpc.mock.calls) expect(call).toEqual(["get_eddy_closing_review",{},{get:true}]);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rpc.mockReset();
  auth.mockReset();
});

it.each([
  ["decision due later",{},"awaiting_decision","preview"],
  ["expires today",{"offer":{"expires":"2027-01-12"}},"expires_today","preview"],
  ["expired",{"offer":{"expires":"2027-01-11"}},"expired","hold"],
  ["unconfirmed delivery",{"deliveryUncertain":true},"reconcile_delivery","hold"],
  ["open response",{"openReply":true},"review_reply","hold"],
  ["expired hold",{"hold":{"until":"2027-01-12T15:00:00Z"}},"verify_capacity","hold"],
  ["different event",{"hold":{"event":"event-B"}},"verify_capacity","hold"],
  ["different time",{"hold":{"start":"2027-02-15T20:00:00Z"}},"verify_capacity","hold"],
  ["different duration",{"hold":{"duration":30}},"verify_capacity","hold"],
  ["QA exclusion",{"classification":"test_qa"},"excluded","none"],
  ["previous inquiry",{"classification":"previous_inquiry"},"excluded","none"],
  ["previously hosted",{"classification":"historical_contact"},"excluded","none"],
  ["unrelated deal",{"offer":{"deal":"deal-B"}},"identity_conflict","hold"],
  ["unapproved price",{"offer":{"priceApproved":false}},"verify_price","hold"],
  ["deposit wording with full amount",{"offer":{"dueCents":120000}},"verify_amount","hold"],
  ["full quote",{"offer":{"kind":"full_payment","dueCents":120000}},"awaiting_decision","full_quote"],
  ["paid deposit repeated",{"payments":[{"receipt":"11111111-2222-4444-8888-000000000501","amountCents":30000,"state":"paid","kind":"deposit","currency":"usd"},{"receipt":"11111111-2222-4444-8888-000000000501","amountCents":30000,"state":"paid","kind":"deposit","currency":"usd"}]},"deposit_received","hold"],
  ["full payment",{"offer":{"kind":"full_payment","dueCents":120000},"payments":[{"receipt":"11111111-2222-4444-8888-000000000502","amountCents":120000,"state":"paid","kind":"full_payment","currency":"usd"}]},"paid","none"],
  ["refund under review",{"payments":[{"receipt":"11111111-2222-4444-8888-000000000503","amountCents":30000,"state":"refund_pending","kind":"deposit","currency":"usd"}]},"reconcile_payment","hold"],
  ["conflicting receipts",{"payments":[{"receipt":"11111111-2222-4444-8888-000000000504","amountCents":30000,"state":"paid","kind":"deposit","currency":"usd"},{"receipt":"11111111-2222-4444-8888-000000000504","amountCents":50000,"state":"paid","kind":"deposit","currency":"usd"}]},"reconcile_payment","hold"],
  ["cancelled",{"status":"cancelled"},"excluded","none"],
  ["past decision",{"offer":{"decision":"2027-01-10"}},"decision_overdue","hold"],
  ["outdated preview revision",{"expectedRevision":"2027-01-09T15:00:00Z"},"refresh_revision","hold"],
  ["decision today",{offer:{decision:"2027-01-12"}},"decision_today","preview"],
  ["unsent",{offer:{state:"approved"}},"approved","preview"],
  ["no quote",{offer:null},"prepare_quote","hold"],
  ["suspicious amount",{offer:{dueCents:30.5}},"verify_amount","hold"],
  ["wrong currency",{offer:{currency:"eur"}},"verify_amount","hold"],
  ["request mismatch",{offer:{requestValid:false}},"verify_amount","hold"],
  ["different approver",{offer:{approver:"staff@example.invalid"}},"verify_price","hold"],
  ["missing lead",{lead:null},"verify_capacity","hold"],
  ["missing hold",{hold:null},"verify_capacity","hold"],
  ["invalid zone",{event:{zone:"Unknown/Zone"}},"verify_capacity","hold"],
  ["overlapping quotes",{ambiguous:true},"refresh_revision","hold"],
  ["unverified payment",{paymentConflict:true},"reconcile_payment","hold"],
  ["won without payment",{status:"won"},"reconcile_payment","hold"],
  ["unsafe name",{first:"https://example.invalid"},"verify_price","hold"],
])("%s",async(_,override,queue,mode)=>{
  const result=await read(snapshot(fixture(override)));
  expect(result.ready).toBe(true);
  if(queue==="excluded") return expect(result.cards).toEqual([]);
  const [card]=result.cards;
  expect(card.queue).toBe(queue);
  if(mode==="preview") {
    expect(card.preview).toContain("$1,200.00");
    expect(card.preview).toContain("$300.00");
    expect(card.preview).toContain("$900.00");
    expect(card.preview).toContain("tentative through");
  } else if(mode==="full_quote") {
    expect(card.preview).toContain("$1,200.00, payable in full");
    expect(card.preview).not.toMatch(/deposit/i);
  } else expect(card.preview).toBeNull();
});

it("denies direct access before reading data",async()=>{
  for(const account of [null,{...user,is_anonymous:true},{...user,id:"other-admin"}]) {
    auth.mockResolvedValueOnce({db:{rpc},user:account});
    await expect(Page()).rejects.toThrow("hidden");
  }
  vi.stubEnv("EDDY_CLOSING_ENABLED",undefined);
  await expect(Page()).rejects.toThrow("hidden");
  expect(rpc).not.toHaveBeenCalled();
});
it.each(["EDDY_CLOSING_PREVIEWS_ENABLED","EDDY_CLOSING_PREVIEW_TEMPLATE"])("requires %s independently",async key=>{
  vi.stubEnv(key,undefined);
  const result=await read(snapshot(fixture()));
  expect(result.cards[0]).toMatchObject({queue:"awaiting_decision",preview:null});
});
it("never treats partial, stale, duplicated or malformed data as empty",async()=>{
  const row=fixture();
  for(const data of [null,{...snapshot(),expected:1},{...snapshot(),asOf:revision},snapshot(row,row),
    snapshot(row,fixture({offer:{id:row.offer.id}},2)),snapshot(fixture({paymentConflict:null})),
    snapshot(fixture({offer:{expires:"2027-02-29"}})),snapshot(fixture({history:[{state:"sent",at:revision}]}))]) {
    expect(await read(data)).toEqual({ready:false});
  }
  rpc.mockResolvedValueOnce({error:{message:"secret details"},data:snapshot()});
  const unavailable=renderToStaticMarkup(await Page());
  expect(unavailable).toContain("Closing review unavailable");
  expect(unavailable).not.toMatch(/secret details|No eligible/);
  rpc.mockResolvedValueOnce({data:snapshot()});
  expect(renderToStaticMarkup(await Page())).toContain("No eligible deals");
});
it("keeps two deals and their quote histories separate and sorts the earlier deadline first",async()=>{
  const first=fixture({offer:{versions:2},history:[{state:"expired",at:revision}]});
  const second=fixture({offer:{packageName:"Another game",expires:"2027-01-14"}},2);
  const {cards}=await read(snapshot(first,second));
  expect(cards.map(c=>[c.scope,c.history.length])).toEqual([["Another game",0],["Sample team game",1]]);
  expect(cards[1].preview).not.toContain("Another game");
});
it("blocks previews for stale Gmail and checks reply priority",async()=>{
  const {cards}=await read({...snapshot(fixture(),fixture({openReply:true},2)),mailboxCurrent:false});
  expect(cards.map(c=>c.queue)).toEqual(["review_reply","verify_inbox"]);
  expect(cards.every(c=>!c.preview)).toBe(true);
});
it("renders local event time across daylight saving time",async()=>{
  const start="2027-03-14T07:30:00Z";
  const result=await read(snapshot(fixture({event:{start},hold:{start}})));
  expect(result.cards[0].preview).toContain("3:30 AM (America/New_York)");
});
it("exposes only display fields and no action controls",async()=>{
  const row=fixture({notes:"secret",token:"secret",checkout:"https://example.invalid",company:"person@example.invalid",
    history:[{state:"expired",at:revision,body:"secret"}],offer:{versions:2,body:"secret"}});
  rpc.mockResolvedValueOnce({data:snapshot(row)});
  const html=renderToStaticMarkup(await Page());
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(html).toContain("Internal proposal preview");
  expect(html).toContain("Previous quotes");
  expect(html).not.toMatch(/secret|example.invalid|11111111-|<(button|form|a|input|textarea)\b/);
  expect(JSON.stringify(await read(snapshot(row)))).not.toMatch(/secret|example.invalid|11111111-/);
});

const receipt=(index,kind,amountCents)=>({receipt:id(700+index),kind,amountCents,state:"paid",currency:"usd"});
const deposit=receipt(1,"deposit",30000),balance=receipt(2,"balance",90000);
it.each([
  [[deposit,deposit],"deposit_received","$900.00"],
  [[deposit,balance,deposit],"paid","$0.00"],
  [[balance],"reconcile_payment",undefined],
  [[deposit,receipt(2,"deposit",90000)],"reconcile_payment",undefined],
  [[receipt(3,"full_payment",120000)],"reconcile_payment",undefined],
  [[deposit,receipt(2,"balance",90001)],"reconcile_payment",undefined],
])("reconciles repeated receipts and flags contradictions %j",async(payments,queue,remaining)=>{
  const result=await read(snapshot(fixture({payments})));
  expect(result.cards[0].queue).toBe(queue);
  expect(result.cards[0].remaining).toBe(remaining);
  expect(result.cards[0].preview).toBeNull();
});

const template={approvedBy:user.id,approvedAt:"2027-01-01T00:00:00.000Z",version:"demo-v1",clauses:["secret A","secret B"]};
it.each([
  [template.clauses,"demo-v1",revision,"All sections match"],
  [["secret A","different"],"demo-v1",revision,"Changed sections · 2"],
  [["secret A"],"demo-v1",revision,"Missing sections · 2"],
  [[...template.clauses,"extra"],"demo-v1",revision,"Additional sections · 1"],
  [template.clauses,"other",revision,"Template version differs"],
  [template.clauses,"demo-v1",asOf,"Agreement evidence unavailable"],
])("checks only an approved agreement for this revision %j",async(clauses,version,updated_at,expected)=>{
  vi.stubEnv("EDDY_CLOSING_AGREEMENTS_ENABLED","true");
  vi.stubEnv("EDDY_AGREEMENT_TEMPLATE_JSON",JSON.stringify(template));
  const row=fixture({payments:[deposit]});
  const query={select:vi.fn(()=>query),in:vi.fn(async()=>({data:[
    {id:row.offer.id,deal_id:row.deal,updated_at,agreement:{version,clauses}},
  ]}))};
  auth.mockResolvedValueOnce({db:{rpc,from:vi.fn(()=>query)},user});
  rpc.mockResolvedValueOnce({data:snapshot(row)});
  const html=renderToStaticMarkup(await Page());
  expect(html).toContain(expected);
  expect(html).toContain("$900.00 USD remaining");
  expect(html).toContain("Owner review required");
  expect(html).not.toMatch(/secret A|secret B|11111111-|<(button|form|a|input)\b/);
});
it("performs no agreement read without a valid owner template",async()=>{
  vi.stubEnv("EDDY_CLOSING_AGREEMENTS_ENABLED","true");
  vi.stubEnv("EDDY_AGREEMENT_TEMPLATE_JSON",JSON.stringify({...template,approvedBy:"another"}));
  const from=vi.fn();
  auth.mockResolvedValueOnce({db:{rpc,from},user});
  rpc.mockResolvedValueOnce({data:snapshot(fixture())});
  expect(renderToStaticMarkup(await Page())).toContain("No owner-approved template");
  expect(from).not.toHaveBeenCalled();
});

it("will not preview a quote across its UTC expiration boundary",async()=>{
  const data={...snapshot(fixture({offer:{expires:"2027-01-12"}})),asOf:"2027-01-12T23:59:59Z"};
  vi.mocked(Date.now).mockReturnValue(Date.parse("2027-01-13T00:00:00Z"));
  expect((await read(data)).cards[0]).toMatchObject({queue:"expired",preview:null});
});

it("withholds a previously valid deposit after a refund conflict",async()=>{
  const row=fixture({payments:[{receipt:id(500),amountCents:30000,state:"paid",kind:"deposit",currency:"usd"}]});
  expect((await read(snapshot(row))).cards[0].queue).toBe("deposit_received");
  const card=(await read(snapshot({...row,paymentConflict:true}))).cards[0];
  expect(card).toMatchObject({queue:"reconcile_payment",preview:null});
  expect(card.remaining).toBeUndefined();
});

it.each([1000,60000])("checks freshness after a %i ms agreement query",async delay=>{
  vi.stubEnv("EDDY_CLOSING_AGREEMENTS_ENABLED","true");
  vi.stubEnv("EDDY_AGREEMENT_TEMPLATE_JSON",JSON.stringify(template));
  const query={select:()=>query,in:async()=>{
    vi.mocked(Date.now).mockReturnValue(Date.parse(asOf)+delay);
    return {data:[]};
  }};
  const row=fixture(delay===1000 ? {hold:{until:"2027-01-12T15:00:01Z"}} : {});
  rpc.mockResolvedValueOnce({data:snapshot(row)});
  const db={rpc,from:()=>query};
  expect(await loadClosingReview({db,user})).toEqual({ready:false});
});

it("keeps previews, agreements and checkout policy from enabling a disabled reader",async()=>{
  vi.stubEnv("EDDY_CLOSING_ENABLED","false");
  vi.stubEnv("EDDY_CLOSING_AGREEMENTS_ENABLED","true");
  vi.stubEnv("EDDY_CLOSING_GUARDS_ENABLED","true");
  expect(await loadClosingReview({db:{rpc},user})).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
});
