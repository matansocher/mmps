import type { CanvasRenderingContext2D, Image } from 'canvas';
import { COLORS, createScaledCanvas, drawText, font, roundRect } from '@shared/image-card';
import type { ImageLanguage } from '@shared/image-card';
import { NBA_TEAMS } from '@shared/nba';
import type { NbaConference, NbaStandings, NbaStandingsRow, NbaTeamCode } from '@shared/nba';
import { loadLogos } from '@shared/sports';
import { drawCentered, drawLogo, truncate } from './league-table-image';

export type NbaStandingsImageInput = {
  readonly standings: Partial<NbaStandings>;
  readonly highlightedTeam?: NbaTeamCode;
  readonly language: ImageLanguage;
};

type Column = {
  readonly key: 'wins' | 'losses' | 'pct' | 'gamesBehind' | 'last10' | 'streak';
  readonly center: number; // Distance from the end edge (right edge in LTR)
};

type Labels = {
  readonly title: string;
  readonly conferences: Record<NbaConference, string>;
  readonly columns: Record<Column['key'], string>;
  readonly zones: Readonly<Record<string, string>>;
};

type DrawContext = {
  readonly ctx: CanvasRenderingContext2D;
  readonly logos: ReadonlyMap<number, Image>;
  readonly language: ImageLanguage;
  readonly highlightedTeam?: NbaTeamCode;
};

const WIDTH = 520;
const PADDING = 16;
const TITLE_HEIGHT = 44;
const SECTION_HEADER_HEIGHT = 34;
const SECTION_GAP = 12;
const ROW_HEIGHT = 30;
const LEGEND_HEIGHT = 32;
const ZONE_STRIP_WIDTH = 4;
const POSITION_CENTER = PADDING + 22;
const LOGO_CENTER = PADDING + 51;
const TEAM_START = PADDING + 68;
const TEAM_END_MARGIN = 256;

const CONFERENCES: readonly NbaConference[] = ['East', 'West'];

const COLUMNS: readonly Column[] = [
  { key: 'wins', center: 236 },
  { key: 'losses', center: 204 },
  { key: 'pct', center: 165 },
  { key: 'gamesBehind', center: 122 },
  { key: 'last10', center: 80 },
  { key: 'streak', center: 38 },
];

const LABELS: Record<ImageLanguage, Labels> = {
  he: {
    title: 'NBA טבלאות',
    conferences: { East: 'מזרח', West: 'מערב' },
    columns: { wins: 'נ׳', losses: 'ה׳', pct: 'אחוז', gamesBehind: 'פער', last10: '10 אחר׳', streak: 'רצף' },
    zones: { Playoffs: 'פלייאוף', 'Play-In': 'פליי-אין', 'Eliminated From Playoffs Contention': 'מחוץ לפלייאוף' },
  },
  en: {
    title: 'NBA Standings',
    conferences: { East: 'Eastern Conference', West: 'Western Conference' },
    columns: { wins: 'W', losses: 'L', pct: 'PCT', gamesBehind: 'GB', last10: 'L10', streak: 'STRK' },
    zones: { 'Eliminated From Playoffs Contention': 'Eliminated' },
  },
};

function drawRow({ ctx, logos, language, highlightedTeam }: DrawContext, row: NbaStandingsRow, index: number, top: number): void {
  const rtl = language === 'he';
  const fromStart = (offset: number) => (rtl ? WIDTH - offset : offset);
  const fromEnd = (offset: number) => (rtl ? offset : WIDTH - offset);
  const centerY = top + ROW_HEIGHT / 2;
  const highlighted = row.code === highlightedTeam;

  if (highlighted) {
    ctx.fillStyle = COLORS.infoBg;
    roundRect(ctx, PADDING, top + 1, WIDTH - PADDING * 2, ROW_HEIGHT - 2, 6);
    ctx.fill();
  } else if (index % 2 === 1) {
    ctx.fillStyle = COLORS.card;
    ctx.fillRect(PADDING, top, WIDTH - PADDING * 2, ROW_HEIGHT);
  }
  if (row.zoneColor) {
    ctx.fillStyle = row.zoneColor;
    roundRect(ctx, rtl ? WIDTH - PADDING - ZONE_STRIP_WIDTH : PADDING, top + 4, ZONE_STRIP_WIDTH, ROW_HEIGHT - 8, 2);
    ctx.fill();
  }

  const textColor = highlighted ? COLORS.infoText : COLORS.text;
  const mutedColor = highlighted ? COLORS.infoText : COLORS.muted;
  drawCentered(ctx, `${row.position}`, fromStart(POSITION_CENTER), centerY, 13, mutedColor);
  const { id, name, hebrewName } = NBA_TEAMS[row.code];
  const logo = logos.get(id);
  if (logo) {
    drawLogo(ctx, logo, fromStart(LOGO_CENTER), centerY);
  }
  ctx.font = font(14);
  drawText(ctx, truncate(ctx, rtl ? hebrewName : name, WIDTH - TEAM_START - TEAM_END_MARGIN), fromStart(TEAM_START), centerY, 14, textColor, rtl ? 'right' : 'left');
  COLUMNS.forEach(({ key, center }) => {
    const isRecord = key === 'wins' || key === 'losses';
    drawCentered(ctx, `${row[key] ?? '-'}`, fromEnd(center), centerY, isRecord ? 14 : 13, isRecord ? textColor : mutedColor);
  });
}

function drawLegend(ctx: CanvasRenderingContext2D, zones: ReadonlyMap<string, string>, language: ImageLanguage, centerY: number): void {
  const rtl = language === 'he';
  let offset = PADDING;
  for (const [zone, color] of zones) {
    const label = LABELS[language].zones[zone] ?? zone;
    ctx.fillStyle = color;
    roundRect(ctx, rtl ? WIDTH - offset - 12 : offset, centerY - 5, 12, 10, 3);
    ctx.fill();
    drawText(ctx, label, rtl ? WIDTH - offset - 18 : offset + 18, centerY, 12, COLORS.muted, rtl ? 'right' : 'left');
    offset += 18 + ctx.measureText(label).width + 18;
  }
}

export async function generateNbaStandingsImage({ standings, highlightedTeam, language }: NbaStandingsImageInput): Promise<Buffer> {
  const sections = CONFERENCES.flatMap((conference) => {
    const rows = standings[conference];
    return rows?.length ? [{ conference, rows }] : [];
  });
  const allRows = sections.flatMap(({ rows }) => rows);
  const zones = new Map(allRows.flatMap(({ zone, zoneColor }) => (zone && zoneColor ? [[zone, zoneColor] as const] : [])));
  const logos = await loadLogos(
    'team',
    allRows.map(({ code }) => NBA_TEAMS[code].id),
  );
  const labels = LABELS[language];
  const rtl = language === 'he';
  const startX = rtl ? WIDTH - PADDING : PADDING;
  const sectionsHeight = sections.reduce((sum, { rows }) => sum + SECTION_HEADER_HEIGHT + rows.length * ROW_HEIGHT, 0) + (sections.length - 1) * SECTION_GAP;
  const height = TITLE_HEIGHT + sectionsHeight + (zones.size ? LEGEND_HEIGHT : PADDING);

  const { canvas, ctx } = createScaledCanvas(WIDTH, height);
  const context: DrawContext = { ctx, logos, language, highlightedTeam };
  drawText(ctx, labels.title, startX, 26, 20, COLORS.text, rtl ? 'right' : 'left');

  let top = TITLE_HEIGHT;
  for (const { conference, rows } of sections) {
    const headerY = top + SECTION_HEADER_HEIGHT / 2;
    drawText(ctx, labels.conferences[conference], startX, headerY, 15, conference === 'East' ? COLORS.dangerText : COLORS.infoText, rtl ? 'right' : 'left');
    COLUMNS.forEach(({ key, center }) => drawCentered(ctx, labels.columns[key], rtl ? center : WIDTH - center, headerY, 12, COLORS.muted));
    top += SECTION_HEADER_HEIGHT;
    ctx.fillStyle = COLORS.cardBorder;
    ctx.fillRect(PADDING, top - 1, WIDTH - PADDING * 2, 1);
    rows.forEach((row, index) => drawRow(context, row, index, top + index * ROW_HEIGHT));
    top += rows.length * ROW_HEIGHT + SECTION_GAP;
  }
  drawLegend(ctx, zones, language, height - LEGEND_HEIGHT / 2);

  return canvas.toBuffer('image/png');
}
