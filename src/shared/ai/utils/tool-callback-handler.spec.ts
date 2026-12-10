import type { Serialized } from '@langchain/core/load/serializable';
import { ToolCallbackHandler } from './tool-callback-handler';

describe('ToolCallbackHandler', () => {
  const serializedTool: Serialized = { lc: 1, type: 'not_implemented', id: ['tool'] };

  it('should report the started tool name on error instead of the first tag', async () => {
    const onToolError = vi.fn();
    const handler = new ToolCallbackHandler({ enableLogging: false, onToolError });

    await handler.handleToolStart(serializedTool, '{}', 'r1', undefined, ['chatbot'], undefined, 'calendar');
    await handler.handleToolError(new Error('boom'), 'r1', undefined, ['chatbot']);

    expect(onToolError.mock.calls[0][0]).toEqual('calendar');
  });

  it('should report the started tool name on end', async () => {
    const onToolEnd = vi.fn();
    const handler = new ToolCallbackHandler({ enableLogging: false, onToolEnd });

    await handler.handleToolStart(serializedTool, '{}', 'r1', undefined, ['chatbot'], undefined, 'weather');
    await handler.handleToolEnd('ok', 'r1', undefined, ['chatbot']);

    expect(onToolEnd.mock.calls[0][0]).toEqual('weather');
  });
});
