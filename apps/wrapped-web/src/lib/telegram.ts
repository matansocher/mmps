type TgWebApp = {
  readonly initData: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  disableVerticalSwipes(): void;
  requestFullscreen(): void;
  readonly HapticFeedback: { impactOccurred(style: 'light' | 'medium' | 'heavy'): void };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

const COVER_COLOR = '#15110e';

// The SDK also loads in a plain browser, where initData is empty and most calls throw.
function getWebApp(version: string): TgWebApp | null {
  const app = window.Telegram?.WebApp;
  return app?.initData && app.isVersionAtLeast(version) ? app : null;
}

export function getInitData(): string {
  return window.Telegram?.WebApp?.initData ?? '';
}

export function initTelegram(): void {
  const app = getWebApp('6.1');
  app?.ready();
  app?.expand();
  app?.setHeaderColor(COVER_COLOR);
  app?.setBackgroundColor(COVER_COLOR);
  getWebApp('7.7')?.disableVerticalSwipes();
}

export function enterFullscreen(): void {
  getWebApp('8.0')?.requestFullscreen();
}

export function haptic(style: 'light' | 'medium' | 'heavy'): void {
  getWebApp('6.1')?.HapticFeedback.impactOccurred(style);
}
