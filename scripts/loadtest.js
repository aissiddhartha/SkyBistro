require('dotenv').config();

const { performance } = require('node:perf_hooks');

const base = (
  process.argv[2] || 'http://localhost:3001'
).replace(/\/$/, '');

const total = Number(process.argv[3] || 200);
const concurrency = Number(process.argv[4] || 10);
const mode = process.argv[5] || 'health';
const ms = Number(process.argv[6] || 100);

const token = process.env.LOAD_TEST_TOKEN || '';

if (
  !Number.isInteger(total) ||
  total < 1 ||
  total > 10000 ||
  !Number.isInteger(concurrency) ||
  concurrency < 1 ||
  concurrency > 100 ||
  !['health', 'menu', 'cpu'].includes(mode) ||
  !Number.isInteger(ms) ||
  ms < 10 ||
  ms > 500
) {
  console.error(
    'Usage: node scripts/loadtest.js <url> ' +
    '[requests=200] [concurrency=10] ' +
    '[health|menu|cpu] [cpu-ms=100]'
  );

  process.exit(1);
}

if (mode === 'cpu' && !token) {
  console.error('LOAD_TEST_TOKEN is required for CPU testing.');
  process.exit(1);
}

const endpoint =
  mode === 'cpu'
    ? `/api/load?ms=${ms}`
    : mode === 'menu'
      ? '/api/menu'
      : '/api/health';

let sent = 0;
let completed = 0;
let failed = 0;

const instances = new Map();
const errors = new Map();
const latencies = [];

function percentile(values, p) {
  if (!values.length) return null;

  const sorted = [...values].sort((a, b) => a - b);

  const index = Math.max(
    0,
    Math.ceil((p / 100) * sorted.length) - 1
  );

  return sorted[index];
}

function format(value) {
  return value === null ? 'N/A' : value.toFixed(2);
}

async function worker() {
  while (sent < total) {
    sent += 1;

    const requestStarted = performance.now();

    try {
      const options = {
        method: mode === 'cpu' ? 'POST' : 'GET',
        signal: AbortSignal.timeout(30000)
      };

      if (mode === 'cpu') {
        options.headers = {
          'X-Load-Test-Token': token
        };
      }

      const response = await fetch(
        `${base}${endpoint}`,
        options
      );

      await response.text();

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const elapsed = performance.now() - requestStarted;
      latencies.push(elapsed);

      const instance =
        response.headers.get('X-Instance-ID') || 'unknown';

      instances.set(
        instance,
        (instances.get(instance) || 0) + 1
      );

    } catch (err) {
      failed += 1;

      errors.set(
        err.message,
        (errors.get(err.message) || 0) + 1
      );
    }

    completed += 1;

    if (completed % 50 === 0 || completed === total) {
      console.log(
        `${completed}/${total} completed | ` +
        `${failed} failed | ` +
        `${instances.size} instance(s)`
      );
    }
  }
}

async function main() {
  console.log('\n=== SkyBistro Performance Test ===');
  console.log(`Target: ${base}${endpoint}`);
  console.log(`Test mode: ${mode}`);
  console.log(`Total requests: ${total}`);
  console.log(`Concurrency: ${concurrency}`);
  console.log(`Timestamp: ${new Date().toISOString()}`);

  const started = performance.now();

  await Promise.all(
    Array.from(
      { length: Math.min(concurrency, total) },
      worker
    )
  );

  const seconds = (performance.now() - started) / 1000;
  const successful = total - failed;

  const average = latencies.length
    ? latencies.reduce((sum, value) => sum + value, 0) /
      latencies.length
    : null;

  console.log('\n=== Performance Results ===');

  console.table({
    'Total requests': total,
    'Successful requests': successful,
    'Failed requests': failed,
    'Success rate (%)': ((successful / total) * 100).toFixed(2),
    'Duration (seconds)': seconds.toFixed(2),
    'Throughput (successful req/s)': (successful / seconds).toFixed(2),
    'Average latency (ms)': format(average),
    'P50 latency (ms)': format(percentile(latencies, 50)),
    'P95 latency (ms)': format(percentile(latencies, 95)),
    'P99 latency (ms)': format(percentile(latencies, 99)),
    'Instances detected': instances.size
  });

  console.log('\n=== Requests Per Instance ===');

  console.table(
    Array.from(instances, ([instance, requests]) => ({
      instance,
      requests
    }))
  );

  if (errors.size) {
    console.log('\n=== Errors ===');

    console.table(
      Array.from(errors, ([error, count]) => ({
        error,
        count
      }))
    );
  }

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
