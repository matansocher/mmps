import { env } from 'node:process';

let started = false;

// Continuous heap profiling to Grafana Cloud Profiles (Pyroscope), to see which code holds memory.
// Heap only: wall/CPU profiling would cost CPU we don't need for this.
// Imported lazily so a missing native binary can't crash boot (pprof is a native module).
export async function startProfiling(): Promise<void> {
  if (started) return;
  const { PYROSCOPE_SERVER_ADDRESS, PYROSCOPE_BASIC_AUTH_USER, PYROSCOPE_BASIC_AUTH_PASSWORD } = env;
  if (!PYROSCOPE_SERVER_ADDRESS) return; // not configured: local dev, or profiling turned off
  started = true;

  try {
    const { default: Pyroscope } = await import('@pyroscope/nodejs');
    Pyroscope.init({
      serverAddress: PYROSCOPE_SERVER_ADDRESS,
      appName: env.OTEL_SERVICE_NAME || 'mmps',
      basicAuthUser: PYROSCOPE_BASIC_AUTH_USER,
      basicAuthPassword: PYROSCOPE_BASIC_AUTH_PASSWORD,
    });
    Pyroscope.startHeapProfiling();
  } catch (err) {
    // Runs before the app's Logger exists; profiling is optional, so report and carry on.
    console.warn(`Heap profiling disabled: ${err instanceof Error ? err.message : String(err)}`);
  }
}
