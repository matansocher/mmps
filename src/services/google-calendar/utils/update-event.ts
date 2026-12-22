import { getMyEmail } from '@core/config';
import { provideCalendar } from '../provide-calendar';
import { CalendarEvent } from '../types';

export async function updateEvent(eventId: string, eventDetails: Partial<CalendarEvent>, calendarId = getMyEmail()): Promise<CalendarEvent> {
  const calendar = provideCalendar();
  const response = await calendar.events.patch({ calendarId, eventId, requestBody: eventDetails, sendUpdates: 'all' });
  return response.data as CalendarEvent;
}
