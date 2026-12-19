import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { createAgentService } from '@features/chatbot/agent';
import { recordModelUsage } from '@shared/ai';
import { ChilliService } from './chilli.service';

const OWNER_ID = 1;
const FALLBACK = 'מיאו... משהו השתבש. נסו שוב.';

vi.mock('@core/config/main.config', async (importOriginal) => ({ ...(await importOriginal<typeof import('@core/config/main.config')>()), isProd: false, MY_USER_ID: 1 }));
vi.mock('@langchain/openai', () => ({ ChatOpenAI: vi.fn() }));
vi.mock('@features/chatbot/agent', () => ({ createAgentService: vi.fn() }));
vi.mock('@shared/ai', () => ({ recordModelUsage: vi.fn(), UsageCallbackHandler: vi.fn() }));

describe('ChilliService.processMessage()', () => {
  const invoke = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: new Date('2026-08-10T21:30:00.000Z') });
    vi.mocked(createAgentService).mockReturnValue({ invoke } as never);
    invoke.mockResolvedValue({ messages: [new HumanMessage('hi'), new AIMessage('miau')] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return the final assistant reply', async () => {
    expect(await new ChilliService().processMessage('hi', OWNER_ID)).toEqual('miau');
  });

  test.each([
    { case: 'the model call fails', setup: () => invoke.mockRejectedValue(new Error('timeout')) },
    { case: 'the agent stops on a tool call', setup: () => invoke.mockResolvedValue({ messages: [new AIMessage({ content: '', tool_calls: [{ id: '1', name: 'tool', args: {} }] })] }) },
    { case: 'the last message is not from the assistant', setup: () => invoke.mockResolvedValue({ messages: [new HumanMessage('hi')] }) },
  ])('should answer with the in-character fallback when $case', async ({ setup }) => {
    setup();

    expect(await new ChilliService().processMessage('hi', OWNER_ID)).toEqual(FALLBACK);
  });

  it('should record usage even when the model call fails', async () => {
    invoke.mockRejectedValue(new Error('timeout'));
    await new ChilliService().processMessage('hi', OWNER_ID);
    expect(recordModelUsage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ source: 'chilli', chatId: OWNER_ID }));
  });

  it('should give the model the Jerusalem time and a different persona per user, on separate dev threads', async () => {
    const service = new ChilliService();
    await service.processMessage('hi', OWNER_ID);
    await service.processMessage('hi', 2);

    const [owner, other] = invoke.mock.calls.map(([, options]) => options);
    expect(owner.system).toContain('2026-08-11T00:30:00 (Asia/Jerusalem)');
    expect(owner.system).not.toEqual(other.system);
    expect([owner.threadId, other.threadId]).toEqual(['dev-1', 'dev-2']);
  });
});
