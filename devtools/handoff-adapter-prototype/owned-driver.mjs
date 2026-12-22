// Prototype transport only: real PostgreSQL protocol over an owned Docker pipe.
// No hosted endpoint, connection string, environment credential or provider socket.
import { spawn } from 'node:child_process';
import { Duplex } from 'node:stream';
import postgres from 'postgres';
import { safeEnv } from '../qa-owned-postgres/owned-cluster.mjs';

export async function ownedDriver(owned, { username, password, max = 1 } = {}) {
  await owned.verify();
  const losses = new Set(), sockets = new Set(), children = new Set();
  const pool = postgres({
    host: '127.0.0.1', port: owned.cluster.port, database: owned.database,
    username: username || 'eddy_p2a_installer', password: password || owned.cluster.installerPassword,
    max, max_pipeline: 1, prepare: false, fetch_types: false,
    connect_timeout: 5, queue_timeout: 5, query_timeout: 8, cancel_timeout: 1,
    ssl: false, onnotice: () => {},
    onclose: () => { for (const listener of losses) listener(); },
    socket: async () => {
      await owned.verify();
      const child = spawn('docker', ['--context', 'desktop-linux', 'exec', '-i', owned.cluster.container,
        'bash', '-c', 'exec 3<>/dev/tcp/127.0.0.1/"$1"; cat <&3 & relay=$!; cat >&3; kill "$relay" 2>/dev/null; wait',
        'eddy-owned-protocol', String(owned.cluster.port)], { env: safeEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
      children.add(child);
      const socket = Duplex.from({ readable: child.stdout, writable: child.stdin });
      sockets.add(socket);
      child.stderr.resume();
      child.on('error', () => socket.destroy());
      child.on('close', () => { children.delete(child); socket.destroy(); });
      socket.on('error', () => {});
      socket.on('close', () => { sockets.delete(socket); child.kill('SIGTERM'); });
      return socket;
    },
  });
  return {
    pool, verify: () => owned.verify(), database: owned.database, cluster: owned.cluster.name,
    expectedUser: username || 'eddy_p2a_installer',
    onLoss(fn) { losses.add(fn); return () => losses.delete(fn); },
    breakConnections() { for (const socket of sockets) socket.destroy(); },
    async close() {
      await pool.end({ timeout: 1 });
      for (const socket of sockets) socket.destroy();
      for (const child of children) child.kill('SIGTERM');
    },
  };
}
