import { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { expect, it, vi } from "vitest";
import ArticleEditor from "./article-editor";

it("edits and resets one channel entirely in memory without changing its tracked URL",async()=>{
  const container=document.body.appendChild(document.createElement("div"));
  const root=createRoot(container);
  const channels=["LinkedIn","Partner"].map(label=>({label,text:"Draft for "+label,url:"https://example.invalid/"+label}));
  const fetchMock=vi.fn();
  const storage=vi.spyOn(Storage.prototype,"setItem");
  vi.stubGlobal("fetch",fetchMock);
  try {
    await act(async()=>root.render(<ArticleEditor channels={channels}/>));
    const field=screen.getByLabelText("LinkedIn preview");
    await act(async()=>fireEvent.change(field,{target:{value:"Local edit"}}));
    expect(field).toHaveValue("Local edit");
    expect(screen.getByLabelText("Partner preview")).toHaveValue("Draft for Partner");
    expect(screen.getByText(channels[0].url)).toBeVisible();
    await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Reset LinkedIn copy"})));
    expect(field).toHaveValue("Draft for LinkedIn");
    expect(container.querySelector("form,a,input")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();
  } finally {
    await act(async()=>root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
