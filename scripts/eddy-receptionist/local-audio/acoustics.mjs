// Closed vocabulary, not dictation. Input is always mono signed 16-bit PCM.
export const rate = 16000;

export function resample(bytes) {
  if (bytes.length < 8 || bytes.length % 4) throw Error("Malformed voice buffer");
  const hz = bytes.readUInt32LE();
  const samples = bytes.length / 4 - 1;
  if (hz < rate || hz > 48000 || samples < hz / 10 || samples > hz * 20) {
    throw Error("Unsupported sample rate or duration");
  }
  const pcm = new Int16Array(Math.floor(samples * rate / hz));
  const at = i => bytes.readFloatLE(4 + 4 * Math.min(i,samples-1));
  for (let i=0; i<pcm.length; i++) {
    const pos = i * hz / rate, j = Math.floor(pos);
    const value = at(j) + (at(j+1)-at(j)) * (pos-j);
    if (!Number.isFinite(value)) throw Error("Invalid sample");
    pcm[i] = Math.round(32767 * Math.max(-1,Math.min(1,value)));
  }
  return pcm;
}

// Independently rendered trials also get a gain change, a short delay and
// deterministic low-level noise. No identifier or transcript enters this step.
export function channel(pcm) {
  const out = new Int16Array(pcm.length + 640);
  let seed=13;
  for (let i=0; i<pcm.length; i++) {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    out[640+i] = Math.round(pcm[i]*0.76 + 32*(seed/2**32-0.5));
  }
  return out;
}

// A 20 ms frame describes energy and how much energy changes at several
// time scales. Ignore quiet edges but preserve pauses inside the phrase.
function features(pcm) {
  if (!(pcm instanceof Int16Array) || pcm.length<1600 || pcm.length>rate*20) return [];
  const frames=[];
  let peak=0, clipped=0;
  for (const value of pcm) {
    peak=Math.max(peak,Math.abs(value));
    if (Math.abs(value)>=32760) clipped++;
  }
  if (peak<500 || clipped>pcm.length/200) return [];
  // Include the half-window before the first sample, even for voices
  // that start immediately. A delayed trial already has this window.
  const padded=new Int16Array(pcm.length+320);
  padded.set(pcm,160);
  pcm=padded;
  const lags=[1,2,4,8,16,32,64];
  for (let i=0; i+320<=pcm.length; i+=160) {
    let power=0;
    for (let j=i; j<i+320; j++) power+=pcm[j]**2;
    const energy=Math.sqrt(power/320)/peak;
    const frame=[Math.log1p(40*energy)];
    for (const lag of lags) {
      let diff=0;
      for(let j=i+lag; j<i+320; j++) diff+=(pcm[j]-pcm[j-lag])**2;
      // A smooth noise floor prevents near-silent frames flipping between
      // an all-zero vector and a full-strength consonant.
      frame.push(Math.sqrt(diff/(power+320*(peak*0.04)**2)));
    }
    frames.push(frame);
  }
  padded.fill(0);
  const start=frames.findIndex(f=>f[0]>0.25);
  const end=frames.findLastIndex(f=>f[0]>0.25);
  return end-start<10 ? [] : frames.slice(start,end+1);
}

// Bounded dynamic time warping permits small timing differences.
function distance(a,b) {
  if (Math.abs(a.length-b.length)>Math.max(8,a.length*0.22)) return Infinity;
  let prev=new Float64Array(b.length+1).fill(Infinity);
  let next=prev.slice();
  prev[0]=0;
  for (let i=1; i<=a.length; i++) {
    next.fill(Infinity);
    const center=Math.round(i*b.length/a.length);
    for (let j=Math.max(1,center-12); j<=Math.min(b.length,center+12); j++) {
      let d=0;
      for(let k=0; k<a[i-1].length; k++) d+=(a[i-1][k]-b[j-1][k])**2;
      // A shared prefix must not hide a different final number. Reject any
      // path that would need to align even one strongly conflicting frame.
      if (d<=0.5) next[j]=d + Math.min(prev[j-1],prev[j]+0.05,next[j-1]+0.05);
    }
    [next,prev]=[prev,next];
  }
  return Math.sqrt(prev[b.length]/(8*Math.max(a.length,b.length)));
}

export function vocabulary() {
  const bank=new Map();
  function learn(text,pcm) {
    const vector=features(pcm);
    if (!text || !vector.length || bank.has(text)) throw Error("Invalid reference");
    bank.set(text,vector);
  }
  function recognize(pcm) {
    const input=features(pcm);
    if (!input.length || bank.size<2) return null;
    const scores=Array.from(bank,([text,ref])=>({text,d:distance(input,ref)}))
      .sort((a,b)=>a.d-b.d);
    const [first,second]=scores;
    // A similarity gate for these fixtures only. Never guess the nearest word.
    if (first.d>0.04 || second.d-first.d<0.08) return null;
    return {text:first.text,confidence:1-first.d*0.8};
  }
  return {learn,recognize,clear(){bank.clear();}};
}
