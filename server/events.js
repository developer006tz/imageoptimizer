// server/events.js — pushes every state change to all open browser tabs
// (Server-Sent Events). The UI never polls: it renders what the server announces.
//
// Event types:
//   media.upsert     { media }                 created / analyzed / changed (includes variants)
//   media.delete     { id }
//   variant.upsert   { variant }               queued / started / done / failed / requeued
//   variant.progress { id, mediaId, progress } frequent, lightweight
//   variant.delete   { id, mediaId }
//   stats.changed    {}                        storage totals changed; client refetches

const clients = new Set();

function subscribe(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // disable proxy buffering (nginx) in production
  });
  res.write('retry: 2000\n\n');
  res.write(`event: hello\ndata: {}\n\n`);

  const client = { res };
  clients.add(client);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(client);
  });
}

function emit(type, payload = {}) {
  const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) client.res.write(frame);
}

module.exports = { subscribe, emit };
