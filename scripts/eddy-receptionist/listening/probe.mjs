// Measure only the digital edge of a fabricated 16 kHz sample trace.
// The exercise never opens a device. Its numbers do not count as listening.
import { makeLab } from "../simulated-audio/engine.mjs";
import { normalizeSpeech } from "../simulated-audio/normalize.mjs";
import { createCall } from "../conversation.mjs";
import { corporateFaqs } from "../../../src/lib/corporate-faqs.js";

export function inspect(pcm,interrupt) {
  if (!(pcm instanceof Int16Array)) throw Error("Expected mono 16 kHz PCM");
  try {
    if (!Number.isSafeInteger(interrupt) || interrupt<1 || interrupt>pcm.length-16000 ||
        pcm.length>16000*10) throw Error("Need one second after interruption");
    const onset=pcm.findIndex(x=>Math.abs(x)>256);
    if (onset<0 || onset>=interrupt || Math.abs(pcm[interrupt-1])<=256)
      throw Error("Missing playback at intervention");
    let end=interrupt;
    while (end<pcm.length && Math.abs(pcm[end])>256) end++;
    const resumed=pcm.subarray(end).some(x=>Math.abs(x)>256);
    return {source:"marker",firstMarkerMs:onset/16,tailMs:(end-interrupt)/16,resumed};
  } finally {
    pcm.fill(0);
  }
}

export function probe(action) {
  if (!["interrupt","stop","withdraw"].includes(action)) throw Error("Unknown fixture");
  const call=makeLab(createCall,corporateFaqs,normalizeSpeech).open();
  const output=new Int16Array(16000*2);
  let id=0;
  const emit=(type,args={})=>call.emit({id:++id,session:call.session,type,...args});
  try {
    emit("opt-in");
    emit("start",{turn:1});
    const {ticket}=emit("final",{turn:1,text:"A team of 24 people",confidence:1});
    for (let ms=0;ms<2000;ms+=10) {
      if (ms===400) {
        if (action==="withdraw") {
          emit("start",{turn:2});
          emit("final",{turn:2,text:"I withdraw permission",confidence:1});
        } else emit(action);
      }
      if (ms===480) emit("playback-end",{ticket});
      const v=call.view();
      if (v.playback==="speaking") output.fill(2048,ms*16,(ms+10)*16);
      emit("tick",{ms:10});
    }
    const final=call.view();
    return {action,...inspect(output,400*16),ended:final.ended,
      cleared:!final.permission && !final.pending && !final.summary && !Object.keys(final.facts).length};
  } finally {
    output.fill(0);
    call.stop();
  }
}
if (import.meta.main) {
  console.log("Synthetic markers only. No audible timings or human judgments.");
  for (const action of ["interrupt","stop","withdraw"]) console.log(probe(action));
}
