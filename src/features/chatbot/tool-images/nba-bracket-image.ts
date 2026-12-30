import type { CanvasRenderingContext2D, Image } from 'canvas';
import { COLORS, createScaledCanvas, font, roundRect } from '@shared/image-card';
import type { ImageLanguage } from '@shared/image-card';
import { NBA_TEAMS } from '@shared/nba';
import type { NbaBracket, NbaBracketTeam, NbaConferenceBracket, NbaSeries, NbaTeamCode } from '@shared/nba';
import { loadLogos } from '@shared/sports';

export type NbaBracketImageInput = {
  readonly bracket: NbaBracket;
  readonly highlightedTeam?: NbaTeamCode;
  readonly language: ImageLanguage;
};

type DrawContext = {
  readonly ctx: CanvasRenderingContext2D;
  readonly logos: ReadonlyMap<number, Image>;
  readonly highlightedTeam?: NbaTeamCode;
};

type Labels = {
  readonly title: (season: string) => string;
  readonly west: string;
  readonly east: string;
  readonly rounds: readonly [string, string, string];
  readonly finals: string;
  readonly champion: string;
  readonly undecided: string;
};

const PADDING = 14;
const BOX_WIDTH = 124;
const ROW_HEIGHT = 36;
const BOX_HEIGHT = ROW_HEIGHT * 2;
const COLUMN_GAP = 18;
const SERIES_GAP = 22;
const COLUMN_COUNT = 7;
const FINALS_COLUMN = 3;
const WIDTH = PADDING * 2 + COLUMN_COUNT * BOX_WIDTH + (COLUMN_COUNT - 1) * COLUMN_GAP;
const HEADER_HEIGHT = 60;
const ROUND_LABEL_HEIGHT = 30;
const TREE_TOP = HEADER_HEIGHT + ROUND_LABEL_HEIGHT;
const TREE_HEIGHT = 4 * BOX_HEIGHT + 3 * SERIES_GAP;
const HEIGHT = TREE_TOP + TREE_HEIGHT + PADDING * 2;
const LOGO_SIZE = 26;
const CHAMPION_LOGO_SIZE = 56;
const ELIMINATED_OPACITY = 0.35;

// The Hebrew title is written in visual order, because canvas lays out mixed Hebrew and English text left to right.
const LABELS: Record<ImageLanguage, Labels> = {
  he: { title: (season) => `${season} NBA פלייאוף`, west: 'מערב', east: 'מזרח', rounds: ['סיבוב ראשון', 'חצי גמר אזורי', 'גמר אזורי'], finals: 'הגמר', champion: 'אלופה', undecided: 'טרם נקבע' },
  en: { title: (season) => `NBA Playoffs ${season}`, west: 'WEST', east: 'EAST', rounds: ['First round', 'Conf. semis', 'Conf. final'], finals: 'NBA Finals', champion: 'Champions', undecided: 'TBD' },
};

function drawCentered(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  ctx.font = font(size);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function drawLogo(ctx: CanvasRenderingContext2D, logo: Image, centerX: number, centerY: number, size: number): void {
  const scale = Math.min(size / logo.width, size / logo.height);
  const width = logo.width * scale;
  const height = logo.height * scale;
  ctx.drawImage(logo, centerX - width / 2, centerY - height / 2, width, height);
}

function getColumnX(column: number): number {
  return PADDING + column * (BOX_WIDTH + COLUMN_GAP);
}

function drawTeam({ ctx, logos, highlightedTeam }: DrawContext, team: NbaBracketTeam | null, series: NbaSeries, x: number, top: number, undecided: string): void {
  const centerY = top + ROW_HEIGHT / 2;
  if (!team) {
    drawCentered(ctx, undecided, x + BOX_WIDTH / 2, centerY, 13, COLORS.muted);
    return;
  }
  const isHighlighted = team.code === highlightedTeam;
  if (isHighlighted) {
    ctx.fillStyle = COLORS.infoBg;
    roundRect(ctx, x + 3, top + 3, BOX_WIDTH - 6, ROW_HEIGHT - 6, 6);
    ctx.fill();
  }
  ctx.save();
  if (series.winner && series.winner !== team.code) {
    ctx.globalAlpha = ELIMINATED_OPACITY;
  }
  const color = isHighlighted ? COLORS.infoText : COLORS.text;
  drawCentered(ctx, `${team.seed}`, x + 13, centerY, 12, COLORS.muted);
  const logo = logos.get(NBA_TEAMS[team.code].id);
  if (logo) {
    drawLogo(ctx, logo, x + 36, centerY, LOGO_SIZE);
  }
  drawCentered(ctx, team.code, x + 74, centerY, 18, color);
  // Wins stay hidden until both teams are known.
  if (series.top && series.bottom) {
    drawCentered(ctx, `${team.wins}`, x + BOX_WIDTH - 14, centerY, 19, color);
  }
  ctx.restore();
}

function drawSeries(context: DrawContext, series: NbaSeries, column: number, centerY: number, undecided: string): void {
  const { ctx, highlightedTeam } = context;
  const x = getColumnX(column);
  const top = centerY - BOX_HEIGHT / 2;
  const isHighlighted = !!highlightedTeam && [series.top?.code, series.bottom?.code].includes(highlightedTeam);
  ctx.fillStyle = COLORS.card;
  ctx.strokeStyle = isHighlighted ? COLORS.primary : COLORS.cardBorder;
  ctx.lineWidth = isHighlighted ? 2 : 1;
  roundRect(ctx, x, top, BOX_WIDTH, BOX_HEIGHT, 8);
  ctx.fill();
  ctx.stroke();
  drawTeam(context, series.top, series, x, top, undecided);
  drawTeam(context, series.bottom, series, x, top + ROW_HEIGHT, undecided);
}

// Elbow line from a series to the one its winner plays next. `direction` is 1 when the tree grows to the right.
function drawConnector(ctx: CanvasRenderingContext2D, column: number, fromY: number, toY: number, direction: 1 | -1): void {
  const startX = direction === 1 ? getColumnX(column) + BOX_WIDTH : getColumnX(column);
  const middleX = startX + (direction * COLUMN_GAP) / 2;
  ctx.strokeStyle = COLORS.muted;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(startX, fromY);
  ctx.lineTo(middleX, fromY);
  ctx.lineTo(middleX, toY);
  ctx.lineTo(startX + direction * COLUMN_GAP, toY);
  ctx.stroke();
}

function drawConference(context: DrawContext, conference: NbaConferenceBracket, direction: 1 | -1, labels: Labels): void {
  const { ctx } = context;
  const rounds = [conference.firstRound, conference.semifinals, [conference.final]];
  const firstRoundCenters = conference.firstRound.map((_, index) => TREE_TOP + BOX_HEIGHT / 2 + index * (BOX_HEIGHT + SERIES_GAP));
  let centers = firstRoundCenters;
  rounds.forEach((round, roundIndex) => {
    const column = direction === 1 ? roundIndex : COLUMN_COUNT - 1 - roundIndex;
    drawCentered(ctx, labels.rounds[roundIndex], getColumnX(column) + BOX_WIDTH / 2, HEADER_HEIGHT + ROUND_LABEL_HEIGHT / 2 - 4, 13, COLORS.muted);
    const nextCenters = centers.length > 1 ? centers.filter((_, index) => index % 2 === 0).map((center, index) => (center + centers[index * 2 + 1]) / 2) : centers;
    round.forEach((series, index) => {
      drawConnector(ctx, column, centers[index], nextCenters[Math.floor(index / 2)], direction);
      drawSeries(context, series, column, centers[index], labels.undecided);
    });
    centers = nextCenters;
  });
}

function getTeamIds({ west, east }: NbaBracket): number[] {
  return [...west.firstRound, ...east.firstRound].flatMap(({ top, bottom }) => [top, bottom]).flatMap((team) => (team ? [NBA_TEAMS[team.code].id] : []));
}

// West is on the left in both languages, as in every NBA bracket.
export async function generateNbaBracketImage({ bracket, highlightedTeam, language }: NbaBracketImageInput): Promise<Buffer> {
  const logos = await loadLogos('team', getTeamIds(bracket));
  const labels = LABELS[language];
  const { canvas, ctx } = createScaledCanvas(WIDTH, HEIGHT);
  const context: DrawContext = { ctx, logos, highlightedTeam };

  drawCentered(ctx, labels.title(bracket.season), WIDTH / 2, 32, 24, COLORS.text);
  drawCentered(ctx, labels.west, getColumnX(0) + BOX_WIDTH / 2, 34, 18, COLORS.infoText);
  drawCentered(ctx, labels.east, getColumnX(COLUMN_COUNT - 1) + BOX_WIDTH / 2, 34, 18, COLORS.dangerText);

  drawConference(context, bracket.west, 1, labels);
  drawConference(context, bracket.east, -1, labels);

  const finalsX = getColumnX(FINALS_COLUMN) + BOX_WIDTH / 2;
  const finalsY = TREE_TOP + TREE_HEIGHT / 2;
  drawCentered(ctx, labels.finals, finalsX, finalsY - BOX_HEIGHT / 2 - 16, 16, COLORS.text);
  drawSeries(context, bracket.finals, FINALS_COLUMN, finalsY, labels.undecided);

  if (bracket.champion) {
    const championY = finalsY + BOX_HEIGHT / 2 + 48;
    const logo = logos.get(NBA_TEAMS[bracket.champion].id);
    if (logo) {
      drawLogo(ctx, logo, finalsX, championY, CHAMPION_LOGO_SIZE);
    }
    drawCentered(ctx, labels.champion, finalsX, championY + CHAMPION_LOGO_SIZE / 2 + 16, 15, COLORS.accent);
  }

  return canvas.toBuffer('image/png');
}
