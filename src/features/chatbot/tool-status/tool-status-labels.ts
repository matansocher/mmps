import { FINAL_REPLY_TOOL_NAME } from '../agent/structured-response';

export type ToolStatus = {
  readonly title: string; // names the step once it is finished
  readonly running: readonly string[]; // one is picked at random while the tool runs
};

export const WRITING_STATUS_LABEL = '✍️ Writing the answer';
export const DEFAULT_TOOL_STATUS: ToolStatus = { title: 'Extra step', running: ['⚙️ Working on it', '⚙️ Turning some gears', '⚙️ Pressing the right buttons'] };

// Internal tools that should never surface as a status line
const HIDDEN_STATUS_TOOLS: ReadonlySet<string> = new Set([FINAL_REPLY_TOOL_NAME]);

// Earthquakes stay plain on purpose: no jokes about an alert.
export const TOOL_STATUSES: Readonly<Record<string, ToolStatus>> = {
  browse_url: { title: 'Web page', running: ['🌐 Reading the page', '🌐 Reading the page so you don’t have to', '🌐 Scrolling past the cookie banner'] },
  calendar: { title: 'Calendar', running: ['📅 Checking your calendar', '📅 Asking your calendar nicely', '📅 Looking for you in the calendar'] },
  competition_matches: { title: 'Matches', running: ['⚽ Checking matches', '⚽ Walking out to the pitch', '⚽ Reading the match programme'] },
  competition_table: { title: 'Standings', running: ['🏆 Checking the standings', '🏆 Counting points twice', '🏆 Seeing who is on top'] },
  competition_top_players: { title: 'Top players', running: ['⚽ Checking the top players', '⚽ Counting goals', '⚽ Asking the scouts'] },
  competitions_list: { title: 'Competitions', running: ['🏆 Looking up competitions', '🏆 Opening the trophy cabinet'] },
  contacts: { title: 'Contacts', running: ['👥 Looking up contacts', '👥 Flipping through the address book'] },
  earthquake_monitor: { title: 'Earthquakes', running: ['🌍 Checking earthquakes'] },
  exercise_analytics: { title: 'Workout stats', running: ['📊 Crunching your workouts', '📊 Doing the maths, not the push-ups'] },
  exercise_tracker: { title: 'Workouts', running: ['🏋️ Checking your workouts', '🏋️ Chalking up my hands', '🏋️ Asking the gym about you'] },
  football_follows: { title: 'Football updates', running: ['⚽ Checking your football update settings', '⚽ Checking whose side you’re on'] },
  football_transfers: { title: 'Transfer news', running: ['⚽ Checking transfer news', '⚽ Calling the agents', '⚽ Waiting for “here we go”'] },
  game_price_watcher: { title: 'Game prices', running: ['🎮 Checking game prices', '🎮 Hunting for a discount'] },
  game_releases: { title: 'Game releases', running: ['🎮 Checking game releases', '🎮 Checking what got delayed this time'] },
  game_scores: { title: 'Game scores', running: ['🎮 Checking game scores', '🎮 Asking the critics'] },
  github: { title: 'GitHub', running: ['🐙 Checking GitHub', '🐙 Waving at the octocat'] },
  gmail: { title: 'Email', running: ['📧 Checking your email', '📧 Digging through the inbox', '📧 Stepping over the newsletters'] },
  google_maps_place: { title: 'Place', running: ['🗺️ Looking up the place', '🗺️ Unfolding the map'] },
  google_place_details: { title: 'Place details', running: ['🗺️ Getting place details', '🗺️ Peeking through the window'] },
  google_places: { title: 'Places', running: ['🗺️ Searching places', '🗺️ Unfolding the map', '🗺️ Asking a local'] },
  hotel_watcher: { title: 'Hotels', running: ['🏨 Checking hotels', '🏨 Ringing the bell at reception'] },
  israel_rail: { title: 'Trains', running: ['🚆 Checking trains', '🚆 Squinting at the departures board', '🚆 Looking for a seat by the window'] },
  light_rail: { title: 'Light rail', running: ['🚊 Checking the light rail', '🚊 Waiting on the platform'] },
  makavdia: { title: 'Deni Avdija', running: ['🏀 Checking Deni Avdija stats', '🏀 Watching Deni’s highlights'] },
  match_prediction_data: { title: 'Match analysis', running: ['🔮 Analyzing the match', '🔮 Polishing the crystal ball'] },
  match_summary: { title: 'Match summary', running: ['⚽ Getting the match summary', '⚽ Rewinding the tape'] },
  meetups: { title: 'Meetups', running: ['🤝 Checking your meetups', '🤝 Checking who you owe a coffee'] },
  memory: { title: 'Memory', running: ['🧠 Checking my memory', '🧠 It’s on the tip of my tongue', '🧠 Looking through my notes'] },
  navigation: { title: 'Navigation', running: ['🧭 Finding the way', '🧭 Recalculating the route', '🧭 Turning the map the right way up'] },
  nba: { title: 'NBA', running: ['🏀 Checking the NBA', '🏀 Asking the referee', '🏀 Watching the buzzer beaters'] },
  polymarket: { title: 'Polymarket', running: ['📈 Checking Polymarket', '📈 Seeing where the money is'] },
  recipes: { title: 'Recipes', running: ['🍳 Looking up recipes', '🍳 Asking an imaginary nonna', '🍳 Looking for something with too much garlic'] },
  restaurant_booking: { title: 'Restaurants', running: ['🍽️ Looking for a table', '🍽️ Sweet-talking the hostess', '🍽️ Checking who has room'] },
  smart_reminders: { title: 'Reminders', running: ['⏰ Handling reminders', '⏰ Tying a string around my finger'] },
  social: { title: 'Social feeds', running: ['📱 Checking social feeds', '📱 Scrolling so you don’t have to'] },
  spotify: { title: 'Spotify', running: ['🎵 Checking Spotify', '🎵 Digging through the records'] },
  spotify_podcast: { title: 'Podcasts', running: ['🎙️ Checking podcasts', '🎙️ Skipping the ads'] },
  summarize_video: { title: 'Video', running: ['🎬 Starting the video summary', '🎬 Making popcorn'] },
  top_matches_for_prediction: { title: 'Top matches', running: ['⚽ Picking matches', '⚽ Picking the good ones'] },
  weather: { title: 'Weather', running: ['🌤️ Checking the weather', '🌤️ Sticking a hand out of the window', '🌤️ Asking the clouds'] },
  web_search: { title: 'Web search', running: ['🔎 Searching the web', '🔎 Going down a rabbit hole', '🔎 Checking page two of the results'] },
  whatsapp: { title: 'WhatsApp', running: ['💬 Checking WhatsApp', '💬 Finding the right chat'] },
  wolt_summary: { title: 'Wolt', running: ['🛵 Checking Wolt', '🛵 Counting your deliveries'] },
  worldly_summary: { title: 'Worldly', running: ['🌎 Checking Worldly stats', '🌎 Spinning the globe'] },
};

// Returns undefined for tools that should stay invisible
export function getToolStatus(toolName: string): ToolStatus | undefined {
  if (HIDDEN_STATUS_TOOLS.has(toolName)) return undefined;
  return TOOL_STATUSES[toolName] ?? DEFAULT_TOOL_STATUS;
}

export function pickRunningLabel({ running }: ToolStatus): string {
  return running[Math.floor(Math.random() * running.length)];
}
