
const http = require('node:http');

const backends = [
  { hostname: '127.0.0.1', port: 3001 },
  { hostname: '127.0.0.1', port: 3002 }
];

let next = 0;

const server = http.createServer((req, res) => {
  const backend = backends[next];

  next = (next + 1) % backends.length;

  const proxy = http.request({
    hostname: backend.hostname,
    port: backend.port,
    path: req.url,
    method: req.method,
    headers: {
      ...req.headers,
      host: `${backend.hostname}:${backend.port}`
    }
  }, (upstream) => {
    res.writeHead(
      upstream.statusCode || 502,
      upstream.headers
    );

    upstream.pipe(res);
  });

  proxy.setTimeout(30000, () => {
    proxy.destroy(new Error('Backend timeout'));
  });

  proxy.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, {
        'Content-Type': 'application/json'
      });

      res.end(JSON.stringify({
        error: 'Backend unavailable'
      }));
    } else {
      res.destroy();
    }
  });

  req.pipe(proxy);
});

server.listen(3005, '127.0.0.1', () => {
  console.log('Local load balancer: http://localhost:3005');
  console.log('Backend 1: http://localhost:3001');
  console.log('Backend 2: http://localhost:3002');
  console.log('Strategy: Round-robin');
});
