import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Toaster} from 'sonner';
import ClientDayOfEventView from '/private/tmp/eddy-client-recap-main/src/components/client/ClientDayOfEventView.jsx';
import {findDayOfEvents} from '/private/tmp/eddy-client-recap-main/src/components/client/dayOfEvent.js';
import '/private/tmp/eddy-client-recap-main/src/index.css';
const now=new Date('2030-12-17T02:00:00Z');
const base={id:'synthetic-client-page-only',title:'EDDY QA — Client event day',status:'scheduled',code:'QA PLAYER',event_timezone:'America/New_York',scheduled_start_time:'2030-12-17T01:00:00Z'};
function App(){const [scenario,setScenario]=useState('scheduled');const [full,setFull]=useState(false);
const fixtures=scenario==='draft'?[{...base,status:'draft'}]:scenario==='open'?[{...base,id:'waiting',scheduled_start_time:'2030-12-16T15:00:00Z'},{...base,status:'active'}]:[{...base,status:scenario==='missing'?'lobby':'scheduled',code:scenario==='missing'?'  ':base.code}];
const selected=findDayOfEvents(fixtures,'UTC',now)[0];
return <><nav style={{padding:12,background:'#111827',color:'white'}}>Client-only QA preview · synthetic data · no network writes {['draft','scheduled','open','missing'].map(key=><button style={{margin:8}} key={key} onClick={()=>{setScenario(key);setFull(false)}}>{key}</button>)}<button onClick={()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('QA blocked'))}})}>Simulate blocked clipboard</button></nav>{selected&&!full?<ClientDayOfEventView event={selected} client={{name:'EDDY QA Client'}} timeZone="UTC" onViewFullPortal={()=>setFull(true)}><p>Simulated payment status retained · no checkout</p></ClientDayOfEventView>:<h1>Full client portal remains available</h1>}<Toaster/></>}
createRoot(document.getElementById('root')).render(<App/>);
