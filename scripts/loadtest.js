// Simple load generator for the scaling demo. Needs ENABLE_LOAD_TEST=true on the server.
// Usage:  node scripts/loadtest.js <base-url> [requests=300] [concurrency=20] [ms-per-request=300]
// Example: node scripts/loadtest.js https://skybistro-abc123.azurewebsites.net 3000 40 300
const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const total = parseInt(process.argv[3] || '300', 10);
const concurrency = parseInt(process.argv[4] || '20', 10);
const ms = parseInt(process.argv[5] || '300', 10);

let sent = 0;
let done = 0;
let failed = 0;
const instances = new Map();
const started = Date.now();

async function worker() {
  while (sent < total) {
    sent += 1;
    try {
      const res = await fetch(`${base}/api/load?ms=${ms}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      instances.set(data.instance, (instances.get(data.instance) || 0) + 1);
    } catch (err) {
      failed += 1;
      if (failed === 1) console.error(`First error: ${err.message} (is ENABLE_LOAD_TEST=true on the server?)`);
    }
    done += 1;
    if (done % 50 === 0) console.log(`${done}/${total} done, ${instances.size} instance(s) seen so far`);
  }
}

(async () => {
  console.log(`Load test: ${total} requests, ${concurrency} at a time, ${ms} ms CPU each -> ${base}`);
  await Promise.all(Array.from({ length: concurrency }, worker));
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Finished in ${secs}s. OK: ${total - failed}, failed: ${failed}`);
  console.log('Requests answered per instance:');
  for (const [name, count] of instances) console.log(`  ${name}: ${count}`);
})();