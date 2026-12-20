import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { sendNotification } from '@tauri-apps/plugin-notification';
import { RESET_APP_KEY } from '@rpg/core';
import type { BlockingState } from '@rpg/api';
import { api } from '../lib/api';
import { setDistractionKeys } from './distraction-keys';
import { desktopAppKey, setStudyKeywords } from './study-keywords';

/**
 * Minimizes a distraction window when the server would charge HP for it: during
 * a study session, a digital detox, or before today's quota is done in hard mode
 * (docs/GAME_DESIGN.md ch.3).
 * A short grace lets the user close the tab or switch away by themselves.
 * After a failed day, banned keys (YouTube) go down all the next game day.
 * Reset sites are the exception: always, at once, with no grace, and the window
 * is closed rather than minimized.
 * The window title only decides the app key here; it never leaves the PC.
 */

/** Emitted by src-tauri/src/watcher as soon as the foreground window changes. */
interface ForegroundWindow {
  exe: string;
  title: string;
}

const STATE_REFRESH_MS = 60_000;
const GRACE_MS = 5_000;
const NOTIFY_EVERY_MS = 60_000;

/** Set while the blocker runs: asks the server for the blocking state now. */
let refreshNow: (() => void) | null = null;

/** Call after something this PC did changes blocking (a detox started here). */
export function refreshBlockingNow(): void {
  refreshNow?.();
}

const timeFmt = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit' });

function blockedBody(state: BlockingState | null, appKey: string): string {
  if (state?.bannedKeys.includes(appKey) && !state.block) {
    return '어제 목표를 다 채우지 못해 오늘(다음 정산까지)은 유튜브가 금지예요. 공부 영상은 볼 수 있어요.';
  }
  if (state?.detoxEndsAt) {
    return `디지털 디톡스 중(${timeFmt.format(new Date(state.detoxEndsAt))}까지)이라 딴짓 창이 5초 뒤에 내려가요.`;
  }
  return '공부 중(하드 모드면 오늘 할당량을 채우기 전까지)에는 딴짓 창이 5초 뒤에 내려가요. 다 채우면 자유 시간이에요.';
}

export function isBlocked(state: BlockingState | null, appKey: string): boolean {
  if (appKey === RESET_APP_KEY) return true;
  if (state === null) return false;
  if (state.bannedKeys.includes(appKey)) return true;
  return state.block && state.distractionKeys.includes(appKey);
}

/** `web:youtube` -> `youtube`, `win:steam.exe` -> `steam.exe` */
function appLabel(appKey: string): string {
  return appKey.slice(appKey.indexOf(':') + 1);
}

export async function startDistractionBlocker(): Promise<() => void> {
  let state: BlockingState | null = null;
  let current: ForegroundWindow | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastNotifiedAt = 0;

  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  /** Latest blocking state from the server; on failure (offline) the last known one stays. */
  const loadState = async () => {
    try {
      state = await api.activity.blockingState();
      setDistractionKeys(state.distractionKeys);
      setStudyKeywords(state.studyKeywords);
    } catch {
      // Offline or signed out for a moment: keep the last known state.
    }
  };

  const minimize = async (win: ForegroundWindow, appKey: string) => {
    timer = null;
    // Ask again right before acting: the session may have ended since the last poll,
    // and a window must never be closed on a stale "blocked" state.
    if (appKey !== RESET_APP_KEY) await loadState();
    if (current !== win || !isBlocked(state, appKey)) return;
    const command = appKey === RESET_APP_KEY ? 'close_foreground' : 'minimize_foreground';
    const done = await invoke<boolean>(command, { exe: win.exe, title: win.title }).catch(() => false);
    if (done && Date.now() - lastNotifiedAt > NOTIFY_EVERY_MS) {
      lastNotifiedAt = Date.now();
      sendNotification(
        appKey === RESET_APP_KEY
          ? { title: '리셋', body: '창을 닫았습니다. 캐릭터, 수집품, 보스, 오늘 공부 시간이 처음부터 다시 시작합니다.' }
          : {
              title: `${appLabel(appKey)} 창을 내렸어요`,
              body: blockedBody(state, appKey),
            },
      );
    }
  };

  /** (Re)arms the grace timer for whatever is in front right now. */
  const evaluate = () => {
    cancel();
    const win = current;
    if (!win) return;
    const appKey = desktopAppKey(win.exe, win.title);
    if (!isBlocked(state, appKey)) return;
    timer = setTimeout(() => void minimize(win, appKey), appKey === RESET_APP_KEY ? 0 : GRACE_MS);
  };

  const refresh = async () => {
    await loadState();
    if (!timer) evaluate(); // a distraction may already be in front when blocking starts
  };

  const unlisten = await listen<ForegroundWindow>('activity://foreground', ({ payload }) => {
    current = payload;
    evaluate();
  });
  void refresh();
  const poll = setInterval(() => void refresh(), STATE_REFRESH_MS);
  refreshNow = () => void refresh();

  return () => {
    refreshNow = null;
    clearInterval(poll);
    cancel();
    unlisten();
  };
}
