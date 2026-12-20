import { useResource } from '../hooks/useResource';
import { api } from '../lib/api';
import { messages } from '../lib/i18n';
import { navigate } from '../lib/router';
import type { TopPlayer } from '../types';
import { PlayerPhoto } from './PlayerPhoto';
import { TeamLogo } from './TeamLogo';
import { Card, ErrorState, Loading, Section } from './ui';

function TopPlayerRow({ player, highlighted }: { readonly player: TopPlayer; readonly highlighted: boolean }) {
  return (
    <button
      onClick={() => navigate({ name: 'player', id: player.athleteId })}
      className={`flex w-full items-center gap-3 px-3 py-2 text-start transition hover:bg-row-hover ${highlighted ? 'bg-accent-brand/20' : ''}`}
    >
      <span className={`score-font w-5 shrink-0 text-center text-xs ${highlighted ? 'text-text-primary' : 'text-text-secondary'}`}>{player.rank}</span>
      <PlayerPhoto athleteId={player.athleteId} name={player.name} size={36} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={`truncate text-sm ${highlighted ? 'font-bold' : 'font-medium'}`}>{player.name}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary">
          {player.teamName && (
            <>
              <TeamLogo teamId={player.teamId} name={player.teamName} size={14} />
              <span className="truncate">{player.teamName}</span>
            </>
          )}
          {!!player.penalties && <span className="shrink-0">· {messages().league.penalties(player.penalties)}</span>}
        </span>
      </span>
      <span className="score-font shrink-0 text-base">{player.value}</span>
    </button>
  );
}

function TopPlayersCard({ title, players, favoriteIds }: { readonly title: string; readonly players: readonly TopPlayer[]; readonly favoriteIds: readonly number[] }) {
  if (!players.length) return null;
  return (
    <Section title={title}>
      <Card className="divide-y divide-border-subtle">
        {players.map((p) => (
          <TopPlayerRow key={p.athleteId} player={p} highlighted={favoriteIds.includes(p.teamId)} />
        ))}
      </Card>
    </Section>
  );
}

// Mount only while the players tab is active, so the stats are fetched on demand.
export function TopPlayersView({ competitionId, favoriteIds }: { readonly competitionId: number; readonly favoriteIds: readonly number[] }) {
  const resource = useResource(() => api.competitionTopPlayers(competitionId), `competition-top-players:${competitionId}`);
  if (resource.errorStatus !== null && !resource.data) return <ErrorState status={resource.errorStatus} onRetry={resource.reload} />;
  if (!resource.data) return <Loading />;
  const { goals, assists } = resource.data;
  if (!goals.length && !assists.length) return <Card className="px-4 py-6 text-center text-sm text-text-secondary">{messages().league.noPlayerStats}</Card>;
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <TopPlayersCard title={messages().league.topScorers} players={goals} favoriteIds={favoriteIds} />
      <TopPlayersCard title={messages().league.topAssists} players={assists} favoriteIds={favoriteIds} />
    </div>
  );
}
