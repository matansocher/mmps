import { getCardRequirement } from './card-requirement';
import type { TabitBookingConfig } from './types';

// 2027-01-07 is a Thursday
const REQUEST = { date: '2027-01-07', time: '20:00', partySize: 2 };

function withDeposit(minPartySize: number | null, enabled = true): TabitBookingConfig {
  return { future_reservation: { deposit_request: { enabled, min_group_size: minPartySize }, advanced_payment_request: { enabled: false, min_group_size: null } } };
}

function evening(minPartySize: number, from = '18:00', to = '23:59') {
  return [['evening', { from, to, deposit_request: { min_group_size: minPartySize } }]] as const;
}

function specialDay(minPartySize: number): TabitBookingConfig['occasions'] {
  return [
    {
      reservation_details: { reserved_from: '2027-01-07T03:00:00.000Z', reserved_until: '2027-01-08T03:00:00.000Z' },
      occasion_details: { config: { online_booking: { booking_windows: [['default', evening(minPartySize)]] } } },
    },
  ];
}

describe('getCardRequirement()', () => {
  test.each([
    { case: 'everyone needs a card', config: withDeposit(1), expected: 'required' },
    { case: 'the party is exactly the minimum', config: withDeposit(2), expected: 'required' },
    { case: 'the party is below the minimum', config: withDeposit(6), expected: 'not_required' },
    { case: 'the setting is off', config: withDeposit(1, false), expected: 'not_required' },
    { case: 'the setting is on without a party size', config: withDeposit(null), expected: 'unknown' },
    { case: 'there are no settings', config: {}, expected: 'unknown' },
    { case: 'only a prepayment is asked for', config: { future_reservation: { advanced_payment_request: { enabled: true, min_group_size: 1 } } }, expected: 'required' },
    { case: 'the hour has a lower minimum', config: { ...withDeposit(6), booking_windows: [['default', evening(1)]] }, expected: 'required' },
    { case: 'the hour has a higher minimum', config: { ...withDeposit(1), booking_windows: [['default', evening(5)]] }, expected: 'not_required' },
    { case: 'the special minimum is for other hours', config: { ...withDeposit(6), booking_windows: [['default', evening(1, '12:00', '19:59')]] }, expected: 'not_required' },
    {
      case: 'the day has its own hours',
      config: {
        ...withDeposit(6),
        booking_windows: [
          ['default', evening(6)],
          ['thu', evening(1)],
        ],
      },
      expected: 'required',
    },
    { case: 'a special day has a lower minimum', config: { ...withDeposit(6), occasions: specialDay(1) }, expected: 'required' },
    { case: 'only a special day asks for a card', config: { ...withDeposit(null, false), occasions: specialDay(1) }, expected: 'unknown' },
  ] satisfies { case: string; config: TabitBookingConfig; expected: string }[])('should return $expected when $case', ({ config, expected }) => {
    expect(getCardRequirement(config, REQUEST)).toEqual(expected);
  });

  it('should count a time after midnight as the evening before', () => {
    const config: TabitBookingConfig = { ...withDeposit(6), booking_windows: [['thu', evening(1, '18:00', '01:30')]] };

    expect(getCardRequirement(config, { ...REQUEST, date: '2027-01-08', time: '00:30' })).toEqual('required');
    expect(getCardRequirement(config, { ...REQUEST, date: '2027-01-07', time: '00:30' })).toEqual('not_required');
  });

  it('should ignore a special day that is over', () => {
    expect(getCardRequirement({ ...withDeposit(6), occasions: specialDay(1) }, { ...REQUEST, date: '2027-01-08' })).toEqual('not_required');
  });
});
