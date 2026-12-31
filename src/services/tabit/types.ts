export type TabitTimeSlot = {
  readonly timestamp: string; // ISO 8601 in UTC
  readonly standby?: boolean;
  readonly pending?: boolean;
};

export type TabitOrganization = {
  readonly _id: string;
  readonly name: string;
  readonly address?: string;
  readonly city?: string;
  readonly phone?: string;
  readonly reservation?: { readonly method?: string };
  readonly time_slots?: readonly TabitTimeSlot[];
};

export type TabitSearchResponse = {
  readonly organizations?: readonly TabitOrganization[];
};

export type TableRequest = {
  readonly date: string; // Format: "YYYY-MM-DD", the real calendar date also after midnight
  readonly time: string; // Format: "HH:mm", Israel time
  readonly partySize: number;
};

export type TableStatus = 'available' | 'waitlist' | 'needs_approval';

export type CardRequirement = 'required' | 'not_required' | 'unknown';

export type CardRequest = {
  readonly enabled?: boolean;
  readonly min_group_size?: number | null; // smallest party that needs a card
};

type CardRequests = {
  readonly deposit_request?: CardRequest;
  readonly advanced_payment_request?: CardRequest;
  readonly deposit_payment_request?: CardRequest;
};

export type BookingWindow = CardRequests & {
  readonly from?: string; // Format: "HH:mm"
  readonly to?: string; // Format: "HH:mm", inclusive
};

// Pairs of a day ("sun".."sat" or "default") and its named windows.
export type BookingWindows = readonly (readonly [string, readonly (readonly [string, BookingWindow])[]])[];

export type TabitBookingConfig = {
  readonly future_reservation?: CardRequests;
  readonly booking_windows?: BookingWindows;
  readonly occasions?: readonly {
    readonly reservation_details?: { readonly reserved_from: string; readonly reserved_until: string };
    readonly occasion_details?: { readonly config?: { readonly online_booking?: { readonly booking_windows?: BookingWindows } } };
  }[];
};

export type TabitTable = {
  readonly time: string; // Format: "HH:mm", Israel time
  readonly status: TableStatus;
};

export type TabitRestaurant = {
  readonly id: string;
  readonly name: string;
  readonly address?: string;
  readonly city?: string;
  readonly phone?: string;
  readonly onlineBooking: boolean;
  readonly tables: readonly TabitTable[]; // around the requested time, empty when nothing is free
  readonly creditCard: CardRequirement; // for the requested time and party size
};
