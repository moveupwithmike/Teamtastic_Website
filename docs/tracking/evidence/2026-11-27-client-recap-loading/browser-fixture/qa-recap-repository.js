let failedOnce=false;
export async function listClientResultPlayers(){if(location.search.includes('resultsError=1')&&!failedOnce){failedOnce=true;throw Error('QA simulated load failure')}return []}
export async function listClientResultTeams(){return []}
export async function getClientEventRecap(){return {event_id:'qa-event',title:'EDDY QA — client recap test',participant_count:0,participation_percentage:null,accuracy_percentage:null,badge_count:null,standings:null}}
