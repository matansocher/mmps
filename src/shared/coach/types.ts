import type { ObjectId } from 'mongodb';
import type { Competitor } from '@services/scores-365';

export type Subscription = {
  readonly _id: ObjectId;
  readonly chatId: number;
  readonly isActive: boolean;
  readonly customLeagues?: number[];
  readonly customTeams?: Competitor[];
  readonly hideResults?: boolean;
  readonly createdAt: Date;
};

export type SubscriptionFollows = Pick<Subscription, 'customLeagues' | 'customTeams'>;

export type SubscriptionPreferences = SubscriptionFollows & Pick<Subscription, 'hideResults'>;

export type DashboardEventType = 'goal' | 'redCard' | 'yellowCard' | 'missedPenalty' | 'var' | 'woodwork' | 'substitution';

export type DashboardLanguage = 'he' | 'en';

export type DashboardFavoriteTeam = {
  readonly id: number;
  readonly name: string;
};

export type DashboardPreferences = {
  readonly _id?: ObjectId;
  readonly telegramUserId: number;
  readonly competitionIds: number[];
  readonly favoriteTeams: DashboardFavoriteTeam[];
  readonly eventTypes: DashboardEventType[];
  readonly language?: DashboardLanguage;
  readonly accessToken?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type DashboardPreferencesUpdate = Pick<DashboardPreferences, 'competitionIds' | 'favoriteTeams' | 'eventTypes' | 'language'>;
