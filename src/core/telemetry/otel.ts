import { diag, DiagConsoleLogger, DiagLogLevel, metrics } from '@opentelemetry/api';
import type { Meter } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { env, memoryUsage } from 'node:process';

let sdk: NodeSDK | null = null;
const SHUTDOWN_TIMEOUT_MS = 3_000;

export function buildAuthHeaders(): Record<string, string> | undefined {
  const { GRAFANA_OTLP_INSTANCE_ID, GRAFANA_OTLP_TOKEN } = env;
  if (!GRAFANA_OTLP_INSTANCE_ID || !GRAFANA_OTLP_TOKEN) return undefined;
  const credentials = Buffer.from(`${GRAFANA_OTLP_INSTANCE_ID}:${GRAFANA_OTLP_TOKEN}`).toString('base64');
  return { Authorization: `Basic ${credentials}` }; // built in code to avoid fragile OTEL_EXPORTER_OTLP_HEADERS parsing
}

// Total process memory (RSS): what Heroku compares against the dyno quota. The runtime metrics only cover the V8 heap.
export function registerProcessMemoryGauge(meter: Meter): void {
  meter.createObservableGauge('process.memory.usage', { unit: 'By', description: 'Resident set size of the process' }).addCallback((result) => result.observe(memoryUsage.rss()));
}

export function startTelemetry(): void {
  if (sdk) return;
  if (!env.OTEL_EXPORTER_OTLP_ENDPOINT) return; // not configured — stay silent (local dev / no observability)

  if (env.OTEL_DEBUG === 'true') {
    diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.DEBUG); // surfaces OTLP export attempts/errors in logs
  }

  const headers = buildAuthHeaders();

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: env.OTEL_SERVICE_NAME || 'mmps',
    [ATTR_SERVICE_VERSION]: env.npm_package_version || '1.0.0',
  });

  sdk = new NodeSDK({
    resource,
    traceExporter: new OTLPTraceExporter({ headers }),
    metricReader: new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ headers }),
      exportIntervalMillis: 60_000,
    }),
    logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter({ headers }) })],
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false }, // too noisy for this workload
      }),
    ],
  });

  sdk.start();
  registerProcessMemoryGauge(metrics.getMeter('mmps'));
}

// Sends any batched logs, traces and metrics. Waits at most `timeoutMs`, so a slow collector can't block exiting.
export async function stopTelemetry(timeoutMs = SHUTDOWN_TIMEOUT_MS): Promise<void> {
  const current = sdk;
  if (!current) return;
  sdk = null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  try {
    await Promise.race([current.shutdown(), timeout]);
  } catch {
    // ignore export errors — the process is exiting anyway
  } finally {
    clearTimeout(timer);
  }
}
