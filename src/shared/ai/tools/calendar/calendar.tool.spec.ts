import type { CalendarContact } from '@shared/calendar-contacts';
import { calendarTool } from './calendar.tool';

const { createEvent, contacts, upsertCalendarContact, deleteCalendarContactByEmail } = vi.hoisted(() => ({
  createEvent: vi.fn(),
  contacts: [] as CalendarContact[],
  upsertCalendarContact: vi.fn(),
  deleteCalendarContactByEmail: vi.fn(),
}));

vi.mock('@services/google-calendar', () => ({
  createEvent,
  deleteEvent: vi.fn(),
  formatEvent: vi.fn((event) => event),
  getEvent: vi.fn(),
  getUpcomingEvents: vi.fn(),
  listEvents: vi.fn(),
  updateEvent: vi.fn(),
}));

vi.mock('@shared/calendar-contacts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shared/calendar-contacts')>();
  return {
    ...actual,
    getAllCalendarContacts: async () => contacts,
    findCalendarContactsByNames: async (names: string[]) => contacts.filter((contact) => names.some((name) => contact.names.includes(actual.normalizeContactValue(name)))),
    upsertCalendarContact,
    deleteCalendarContactByEmail,
  };
});

const RAN: CalendarContact = { names: ['ran', 'רן'], email: 'ran@example.com', createdAt: new Date() };
const LIRAN: CalendarContact = { names: ['liran', 'לירן'], email: 'liran@example.com', createdAt: new Date() };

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

describe('calendarTool attendees', () => {
  beforeEach(() => {
    createEvent.mockReset();
    createEvent.mockImplementation(async (event) => ({ id: 'e1', ...event }));
    contacts.splice(0, contacts.length, RAN, LIRAN);
  });

  const invite = (attendees: string[]) => calendarTool.invoke({ action: 'create', title: 'Dinner', startDateTime: '2026-12-07T19:00:00', attendees });

  test.each([
    { attendees: ['Liran'], expected: ['liran@example.com'] },
    { attendees: ['רן'], expected: ['ran@example.com'] },
    { attendees: ['liran', 'ran'], expected: ['liran@example.com', 'ran@example.com'] },
    { attendees: ['someone@example.com', 'liran', 'לירן'], expected: ['someone@example.com', 'liran@example.com'] },
  ])('should invite $expected for $attendees', async ({ attendees, expected }) => {
    await invite(attendees);
    const invited = createEvent.mock.calls[0][0].attendees.map(({ email }: { readonly email: string }) => email);
    expect(invited.sort()).toEqual([...expected].sort());
  });

  it('should fail on a name with no saved contact, without creating the event', async () => {
    await expect(invite(['liran', 'dagey'])).rejects.toThrow(/No saved contact named "dagey"/);
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('should not match part of a name', async () => {
    contacts.splice(0, contacts.length, LIRAN);
    await expect(invite(['ran'])).rejects.toThrow(/No saved contact named "ran"/);
  });
});

describe('calendarTool contacts', () => {
  beforeEach(() => {
    upsertCalendarContact.mockReset();
    deleteCalendarContactByEmail.mockReset();
    contacts.splice(0, contacts.length, RAN);
  });

  it('should save trimmed, lowercase names', async () => {
    await calendarTool.invoke({ action: 'add_contact', contactEmail: 'Liran@Example.com', contactNames: [' Liran ', 'לירן', ''] });
    expect(upsertCalendarContact).toHaveBeenCalledWith('Liran@Example.com', ['liran', 'לירן']);
  });

  it('should add names to the same contact', async () => {
    await calendarTool.invoke({ action: 'add_contact', contactEmail: 'RAN@example.com', contactNames: ['ran', 'ranny'] });
    expect(upsertCalendarContact).toHaveBeenCalledWith('RAN@example.com', ['ran', 'ranny']);
  });

  it('should refuse a name that belongs to another contact', async () => {
    await expect(calendarTool.invoke({ action: 'add_contact', contactEmail: 'other@example.com', contactNames: ['Ran'] })).rejects.toThrow(
      /already belong to another contact: ran \(ran@example.com\)/,
    );
    expect(upsertCalendarContact).not.toHaveBeenCalled();
  });

  it('should require at least one name', async () => {
    await expect(calendarTool.invoke({ action: 'add_contact', contactEmail: 'other@example.com', contactNames: [' '] })).rejects.toThrow(/at least one name/);
  });

  it('should list the saved contacts', async () => {
    expect(await calendarTool.invoke({ action: 'list_contacts' })).toEqual({ contacts: [{ names: ['ran', 'רן'], email: 'ran@example.com' }] });
  });

  it('should fail to remove an unknown email', async () => {
    deleteCalendarContactByEmail.mockResolvedValue(false);
    await expect(calendarTool.invoke({ action: 'remove_contact', contactEmail: 'nobody@example.com' })).rejects.toThrow(/No saved contact with the email/);
  });
});
