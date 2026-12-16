import { startTelemetry } from './otel';
import { startProfiling } from './profiling';

startTelemetry();
await startProfiling();
