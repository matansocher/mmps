import { env } from 'node:process';

const { sdkStart, sdkShutdown } = vi.hoisted(() => ({ sdkStart: vi.fn(), sdkShutdown: vi.fn() }));

vi.mock('@opentelemetry/sdk-node', () => ({
  NodeSDK: vi.fn(function () {
    return { start: sdkStart, shutdown: sdkShutdown };
  }),
}));
vi.mock('@opentelemetry/auto-instrumentations-node', () => ({ getNodeAutoInstrumentations: vi.fn(() => []) }));

describe('stopTelemetry()', () => {
  const originalEndpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT;

  const loadStarted = async () => {
    vi.resetModules();
    env.OTEL_EXPORTER_OTLP_ENDPOINT = 'http://localhost:4318';
    const otel = await import('./otel');
    otel.startTelemetry();
    return otel;
  };

  beforeEach(() => {
    sdkStart.mockReset();
    sdkShutdown.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalEndpoint === undefined) delete env.OTEL_EXPORTER_OTLP_ENDPOINT;
    else env.OTEL_EXPORTER_OTLP_ENDPOINT = originalEndpoint;
  });

  it('should do nothing when telemetry was never started', async () => {
    vi.resetModules();
    delete env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const { startTelemetry, stopTelemetry } = await import('./otel');
    startTelemetry();

    await stopTelemetry();

    expect(sdkShutdown).not.toHaveBeenCalled();
  });

  it('should shut the SDK down once, flushing pending exports', async () => {
    const { stopTelemetry } = await loadStarted();

    await stopTelemetry();
    await stopTelemetry();

    expect(sdkShutdown).toHaveBeenCalledTimes(1);
  });

  it('should give up after the timeout when the collector hangs', async () => {
    vi.useFakeTimers();
    sdkShutdown.mockReturnValue(new Promise(() => {}));
    const { stopTelemetry } = await loadStarted();

    const stopped = stopTelemetry(3_000);
    await vi.advanceTimersByTimeAsync(3_000);

    await expect(stopped).resolves.toBeUndefined();
  });

  it('should not throw when the final export fails', async () => {
    sdkShutdown.mockRejectedValue(new Error('collector unreachable'));
    const { stopTelemetry } = await loadStarted();

    await expect(stopTelemetry()).resolves.toBeUndefined();
  });
});
