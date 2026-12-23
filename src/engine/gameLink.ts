/** Build Your Bot game: opened by the G hotkey, invited to on the last intro-deck slide. */
export const GAME_URL = 'https://build-your-bot.fly.dev/';

export function openGame(open: typeof window.open = window.open.bind(window)): void {
  open(GAME_URL, '_blank', 'noopener,noreferrer');
}
