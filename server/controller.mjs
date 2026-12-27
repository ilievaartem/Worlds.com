export function httpController(service) {
  return (request, response) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    const path = new URL(request.url, 'http://local').pathname;
    let body;
    if (request.method !== 'GET') {
      response.statusCode = 405; body = { error: 'Method not allowed' };
    } else if (path === '/api/health') body = { status: 'ok', roomCount: service.rooms.length, worldCount: service.worlds.length };
    else if (path === '/api/directory') body = service.directory();
    else if (path === '/api/rooms') body = { rooms: service.summary() };
    else if (path === '/api/worlds') body = { worlds: service.worldSummary(), catalog: service.catalog };
    else { response.statusCode = 404; body = { error: 'Not found' }; }
    response.end(JSON.stringify(body));
  };
}

export function socketController(service, socket, authorize = async input => input) {
  let session = null;
  let count = 0, windowStart = Date.now();
  let queue=Promise.resolve(),pending=0;
  socket.on('message', (raw, binary) => { if(++pending>80){socket.close(1008,'Queue limit');return;}queue=queue.then(async()=>{
    try {
      if (Date.now() - windowStart > 1000) { count = 0; windowStart = Date.now(); }
      if (++count > 40) throw new Error('Забагато запитів');
      if (binary) throw new Error('Потрібне JSON-повідомлення');
      const input = JSON.parse(raw.toString());
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Некоректне повідомлення');
      if (input.type === 'join') { const safe=await authorize(input);if(socket.readyState===1) session = service.join(socket, session, safe); }
      else if(socket.readyState===1)await service.message(session, input);
    } catch (error) {
      if (socket.readyState === 1) socket.send(JSON.stringify({ type: 'error', message: error.name==='Error'?error.message:'Не вдалося обробити запит' }));
    }
  }).finally(()=>{pending--;}); });
  socket.on('error', () => {});
  socket.on('close', () => service.leave(session));
}
