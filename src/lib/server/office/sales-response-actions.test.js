// @vitest-environment node
import {expect,it,vi,beforeEach} from "vitest";
const requireOfficeUser=vi.fn(),recover=vi.fn(),revalidatePath=vi.fn();
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:()=>requireOfficeUser()}));
vi.mock("@/lib/server/office/sales-response",()=>({reconcileSalesResponseSend:(...args)=>recover(...args)}));
vi.mock("next/cache",()=>({revalidatePath:(...args)=>revalidatePath(...args)}));
vi.mock("next/navigation",()=>({redirect:url=>{throw Error(url)}}));
import {reconcileSalesResponseSend} from "./sales-response-actions";
beforeEach(()=>{vi.clearAllMocks();requireOfficeUser.mockResolvedValue({email:"owner@example.invalid"});});
it("requires the Office owner before attempting reply recovery",async()=>{requireOfficeUser.mockRejectedValue(Error("/office/login"));await expect(reconcileSalesResponseSend(new FormData())).rejects.toThrow("/office/login");expect(recover).not.toHaveBeenCalled();});
it("passes the authenticated owner to recovery and refreshes both queues",async()=>{recover.mockResolvedValue({ok:true});const data=new FormData();data.set("id","response-qa");await expect(reconcileSalesResponseSend(data)).rejects.toThrow("response_reconciled");expect(recover).toHaveBeenCalledWith({email:"owner@example.invalid"},data);expect(revalidatePath).toHaveBeenCalledWith("/office/respond");expect(revalidatePath).toHaveBeenCalledWith("/office");});
it("leaves failed recovery as an error rather than a sent confirmation",async()=>{recover.mockResolvedValue({ok:false,errorCode:"response_reconcile_failed"});await expect(reconcileSalesResponseSend(new FormData())).rejects.toThrow("response_reconcile_failed");expect(revalidatePath).not.toHaveBeenCalled();});
