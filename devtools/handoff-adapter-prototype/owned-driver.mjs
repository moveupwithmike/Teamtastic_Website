// Prototype transport only: real PostgreSQL protocol over an owned Docker pipe.
// No hosted endpoint, connection string, environment credential or provider socket.
import { spawn } from 'node:child_process';
import { Duplex } from 'node:stream';
import postgres from 'postgres';
import { safeEnv } from '../qa-owned-postgres/owned-cluster.mjs';

export async function ownedDriver(owned, { username, password, max = 1, observe = () => {} } = {}) {
  const emit = (phase, detail = {}) => observe({ phase, at_ms: Math.round(performance.now()), ...detail });
  emit('driver_identity_start');
  await owned.verify();
  emit('driver_identity_verified');
  const losses = new Set(), sockets = new Set(), children = new Set();
  let closed = false;
  async function ownedPipe() {
    if (closed) throw Error('Owned driver closed');
    emit('socket_identity_start');
    await owned.verify();
    if (closed) { emit('late_socket_refused'); throw Error('Owned driver closed'); }
    emit('socket_identity_verified');
    const child = spawn('docker', ['--context', 'desktop-linux', 'exec', '-i', owned.cluster.container,
      'bash', '-c', 'exec 3<>/dev/tcp/127.0.0.1/"$1"; cat <&3 & relay=$!; cat >&3; kill "$relay" 2>/dev/null; wait',
      'eddy-owned-protocol', String(owned.cluster.port)], { env: safeEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    emit('docker_pipe_created');
    children.add(child);
    child.on('spawn', () => emit('docker_pipe_spawned'));
    const socket = Duplex.from({ readable: child.stdout, writable: child.stdin });
    sockets.add(socket);
    child.stderr.resume();
    child.on('error', error => { emit('docker_pipe_error', { code: error.code }); socket.destroy(); });
    child.on('close', (code, signal) => { emit('docker_pipe_closed', { code, signal }); children.delete(child); socket.destroy(); });
    socket.on('error', () => {});
    socket.on('close', () => { emit('socket_closed'); sockets.delete(socket); child.kill('SIGTERM'); });
    return socket;
  }
  // Own/verify the first local pipe before constructing the lazy pool. Docker
  // ownership subprocesses are setup, not waiting for an available DB lease.
  // Reconnects still verify ownership afresh and fail within existing limits.
  let initial = await ownedPipe();
  const pool = postgres({
    host: '127.0.0.1', port: owned.cluster.port, database: owned.database,
    username: username || 'eddy_p2a_installer', password: password || owned.cluster.installerPassword,
    max, max_pipeline: 1, prepare: false, fetch_types: false,
    connect_timeout: 5, queue_timeout: 5, query_timeout: 8, cancel_timeout: 1,
    ssl: false, onnotice: () => {},
    onclose: () => { for (const listener of losses) listener(); },
    socket: async () => {
      if (closed) throw Error('Owned driver closed');
      if (initial) { const socket = initial; initial = null; return socket; }
      return ownedPipe();
    },
  });
  return {
    pool, verify: () => owned.verify(), database: owned.database, cluster: owned.cluster.name,
    expectedUser: username || 'eddy_p2a_installer',
    onLoss(fn) { losses.add(fn); return () => losses.delete(fn); },
    breakConnections() { for (const socket of sockets) socket.destroy(); },
    async close() {
      if (closed) return;
      closed = true;
      emit('driver_close_start');
      try { await pool.end({ timeout: 1 }); }
      finally {
        initial = null;
        for (const socket of sockets) socket.destroy();
        for (const child of children) child.kill('SIGTERM');
        emit('driver_close_finished');
      }
    },
  };
}
