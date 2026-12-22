import { getMyEmail } from '@core/config';
import { provideCalendar } from '../provide-calendar';
import { CalendarEvent } from '../types';

export async function createEvent(eventDetails: CalendarEvent, calendarId = getMyEmail()): Promise<CalendarEvent> {
  const calendar = provideCalendar();
  const response = await calendar.events.insert({ calendarId, requestBody: eventDetails, sendUpdates: 'all' });
  return response.data as CalendarEvent;
}
