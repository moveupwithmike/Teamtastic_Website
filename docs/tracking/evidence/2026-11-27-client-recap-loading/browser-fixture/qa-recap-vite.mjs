import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({plugins:[react(),{name:'qa-only-client-route',configureServer(server){server.middlewares.use((request,_response,next)=>{if(request.url.startsWith('/ClientPortal')) request.url='/qa-recap.html'+(request.url.includes('?')?'?'+request.url.split('?')[1]:'');next();});}}],resolve:{alias:[{find:'@/pages/GameRecap',replacement:path.resolve('qa-recap-page.jsx')},{find:'@/repositories/clientPortal',replacement:path.resolve('qa-recap-repository.js')},{find:'@',replacement:path.resolve('src')}]},server:{host:'127.0.0.1',port:5187,strictPort:true}});
