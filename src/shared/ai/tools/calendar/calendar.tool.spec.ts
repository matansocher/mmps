import { calendarTool } from './calendar.tool';

const { createEvent } = vi.hoisted(() => ({ createEvent: vi.fn() }));

vi.mock('@services/google-calendar', () => ({
  createEvent,
  deleteEvent: vi.fn(),
  formatEvent: vi.fn((event) => event),
  getEvent: vi.fn(),
  getUpcomingEvents: vi.fn(),
  listEvents: vi.fn(),
  updateEvent: vi.fn(),
}));

describe('calendarTool create', () => {
  beforeEach(() => {
    createEvent.mockReset();
    createEvent.mockImplementation(async (event) => ({ id: 'e1', ...event }));
  });

  test.each([
    { startDateTime: '2026-12-07T17:00:00', expected: '2026-12-07T18:00:00' },
    { startDateTime: '2026-12-07T23:30:00', expected: '2026-12-08T00:30:00' },
    { startDateTime: '2026-12-07T15:00:00Z', expected: '2026-12-07T16:00:00.000Z' },
  ])('should default the end to one hour after $startDateTime', async ({ startDateTime, expected }) => {
    await calendarTool.invoke({ action: 'create', title: 'Meeting', startDateTime });
    expect(createEvent.mock.calls[0][0].end.dateTime).toEqual(expected);
  });

  it('should keep an explicit end time', async () => {
    await calendarTool.invoke({ action: 'create', title: 'Meeting', startDateTime: '2026-12-07T17:00:00', endDateTime: '2026-12-07T17:30:00' });
    expect(createEvent.mock.calls[0][0].end.dateTime).toEqual('2026-12-07T17:30:00');
  });

  it('should still require a title', async () => {
    await expect(calendarTool.invoke({ action: 'create', startDateTime: '2026-12-07T17:00:00' })).rejects.toThrow(/Title and start time/);
    expect(createEvent).not.toHaveBeenCalled();
  });
});
