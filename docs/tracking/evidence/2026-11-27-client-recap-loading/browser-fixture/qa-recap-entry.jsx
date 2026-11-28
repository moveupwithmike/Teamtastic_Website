import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,useSearchParams} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import ClientResultsDashboard from './src/components/client/ClientResultsDashboard';
import ClientRecapView from './src/components/client/ClientRecapView';
import './src/index.css';
const events=[{id:'qa-event',title:'EDDY QA — client recap test',status:'completed',mode:'individual',scheduled_start_time:'2026-11-25T22:00:00Z',event_timezone:'America/Los_Angeles'}];
function Fixture(){const [params]=useSearchParams();return params.get('view')==='recap'?<ClientRecapView/>:<main className="min-h-screen bg-slate-900 p-8 text-white"><h1 className="mb-6 text-2xl">QA client results — simulated data</h1><ClientResultsDashboard events={events}/></main>;}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><BrowserRouter><Fixture/></BrowserRouter></QueryClientProvider>);
