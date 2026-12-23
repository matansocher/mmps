import { getMyEmail } from '@core/config';
import { provideCalendar } from '../provide-calendar';

export async function deleteEvent(eventId: string, calendarId = getMyEmail()): Promise<void> {
  const calendar = provideCalendar();
  await calendar.events.delete({ calendarId, eventId, sendUpdates: 'all' });
}
