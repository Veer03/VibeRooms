import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

test.use({
  launchOptions: {
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

type Guest = {
  context: BrowserContext;
  page: Page;
  id: string;
  nickname: string;
};

let guestCounter = 0;

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

async function openGuest(browser: Browser, nickname: string): Promise<Guest> {
  guestCounter += 1;
  const id = `e2e-${slug(nickname)}-${Date.now()}-${guestCounter}`;
  const context = await browser.newContext({ permissions: ['microphone', 'camera'] });
  await context.addInitScript(
    ({ id: guestId, nickname: initialNickname }) => {
      if (!localStorage.getItem('viberooms.guest')) {
        localStorage.setItem(
          'viberooms.guest',
          JSON.stringify({ id: guestId, nickname: initialNickname }),
        );
      }
    },
    { id, nickname },
  );
  const page = await context.newPage();
  return { context, page, id, nickname };
}

async function createPrivateWatchRoom(page: Page, name: string): Promise<string> {
  await page.goto('/rooms');
  await page.getByRole('button', { name: 'Create a room' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Watch', { exact: true }).click();
  await dialog.getByPlaceholder('Friday movie night').fill(name);
  await dialog.getByLabel(/Public room/).uncheck();
  await dialog.getByRole('button', { name: 'Create and open room' }).click();
  await expect(page).toHaveURL(/\/room\/[^/]+$/);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  return page.url().split('/room/')[1]!;
}

async function joinRoom(page: Page, roomId: string) {
  await page.goto(`/room/${roomId}`);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
}

async function stubYouTube(page: Page) {
  await page.addInitScript(() => {
    const PlayerState = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
    type FakePlayerOptions = {
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
      };
    };
    class FakePlayer {
      frame: HTMLIFrameElement;
      options: FakePlayerOptions;

      constructor(element: HTMLElement | string, options: FakePlayerOptions) {
        this.options = options;
        const host = typeof element === 'string' ? document.getElementById(element) : element;
        this.frame = document.createElement('iframe');
        this.frame.title = 'E2E YouTube player';
        this.frame.style.width = '100%';
        this.frame.style.height = '100%';
        this.frame.style.border = '0';
        if (host) host.appendChild(this.frame);
        window.setTimeout(() => options.events?.onReady?.(), 0);
      }

      playVideo() {
        this.options.events?.onStateChange?.({ data: PlayerState.PLAYING });
      }
      pauseVideo() {
        this.options.events?.onStateChange?.({ data: PlayerState.PAUSED });
      }
      seekTo() {}
      loadVideoById() {}
      getCurrentTime() {
        return 0;
      }
      getDuration() {
        return 180;
      }
      getPlayerState() {
        return PlayerState.PLAYING;
      }
      destroy() {
        this.frame.remove();
      }
    }
    (window as unknown as { YT: unknown }).YT = { Player: FakePlayer, PlayerState };
  });
}

async function addVideo(page: Page, link: string) {
  await page.getByRole('button', { name: 'Add to queue', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Paste link', exact: true }).click();
  const form = dialog.locator('form').filter({ hasText: 'Paste a link' });
  await form.locator('input').fill(link);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function openHostTools(page: Page) {
  await page.getByRole('button', { name: 'Host tools', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function closeDialog(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** True once the remote audio sink for a member is playing a live track. */
async function sinkPlaying(page: Page, userId: string) {
  return page.evaluate((id) => {
    const element = document.querySelector<HTMLAudioElement>(`audio[data-media-sink="voice:${id}"]`);
    if (!element || !element.srcObject) return false;
    const stream = element.srcObject as MediaStream;
    const live = stream.getAudioTracks().some((track) => track.readyState === 'live');
    return live && !element.paused;
  }, userId);
}

async function expectSinkPlaying(page: Page, userId: string) {
  const alert = page.getByRole('button', { name: 'Enable room audio' });
  await expect(page.locator(`audio[data-media-sink="voice:${userId}"]`)).toHaveCount(1);
  // A fresh guest may need one gesture before the browser allows remote audio.
  if (await alert.isVisible().catch(() => false)) await alert.click();
  await expect.poll(() => sinkPlaying(page, userId)).toBe(true);
}

test('host-only voice works, mics stay in sync, and cameras dock beside the stage', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const guest = await openGuest(browser, 'Bela Guest');
  await stubYouTube(host.page);
  await stubYouTube(guest.page);

  const roomId = await createPrivateWatchRoom(
    host.page,
    `Media Room ${Date.now().toString(36)}`,
  );
  await joinRoom(guest.page, roomId);
  await addVideo(guest.page, 'https://www.youtube.com/watch?v=e2e00000009');
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Movie Night Trailer', exact: true }),
  ).toBeVisible();
  await expect(host.page.locator('iframe[title="E2E YouTube player"]')).toBeVisible();

  // Desktop folds the media controls into the stage header, and the watch-room
  // queue starts collapsed so the video gets the height.
  await expect(host.page.locator('.media-bar')).toHaveCount(0);
  await expect(host.page.getByRole('button', { name: 'Expand queue' })).toBeVisible();
  const stageFrame = host.page.locator('.stage-frame');
  const beforeCameraBox = await stageFrame.boundingBox();
  expect(beforeCameraBox?.width ?? 0).toBeGreaterThan(200);
  expect(beforeCameraBox?.height ?? 0).toBeGreaterThan(200);

  // Host enables host-only voice and cameras for the private room.
  await openHostTools(host.page);
  const settingsDialog = host.page.getByRole('dialog');
  await settingsDialog.getByLabel('Voice chat').selectOption('host');
  await settingsDialog.getByLabel('Cameras').selectOption('everyone');
  await closeDialog(host.page);

  // Host-only voice: host can talk, guest gets no dead mic control.
  await expect(
    guest.page.getByRole('button', { name: /Turn your microphone|Voice is off/i }),
  ).toHaveCount(0);
  await host.page.getByRole('button', { name: 'Turn your microphone on' }).click();
  await expect(
    host.page.getByRole('button', { name: 'Turn your microphone off' }),
  ).toHaveAttribute('aria-pressed', 'true');

  // Guest sees the host on mic and hears a live remote audio track.
  await expect(guest.page.getByTitle('Aman Host is on mic')).toBeVisible();
  await expectSinkPlaying(guest.page, host.id);
  await expect(
    guest.page.getByRole('button', { name: /Turn your microphone|Voice is off/i }),
  ).toHaveCount(0);

  // Switching to Everyone lets the guest talk, and both sides hear each other.
  await openHostTools(host.page);
  await host.page.getByRole('dialog').getByLabel('Voice chat').selectOption('everyone');
  await closeDialog(host.page);
  await guest.page.getByRole('button', { name: 'Turn your microphone on' }).click();
  await expect(
    guest.page.getByRole('button', { name: 'Turn your microphone off' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(host.page.getByTitle('Bela Guest is on mic')).toBeVisible();
  await expectSinkPlaying(host.page, guest.id);

  // Host mute-all clears both mics without changing the voice policy.
  await host.page.getByRole('button', { name: 'Mute all', exact: true }).click();
  await expect(host.page.getByRole('button', { name: 'Turn your microphone on' })).toBeVisible();
  await expect(guest.page.getByRole('button', { name: 'Turn your microphone on' })).toBeVisible();
  await expect(
    host.page.getByRole('region', { name: 'People on camera and mic' }),
  ).toHaveCount(0);
  await expect(guest.page.locator('audio[data-media-sink^="voice:"]')).toHaveCount(0);

  // Camera feeds live in the side-rail dock, never over the stage.
  await host.page.getByRole('button', { name: 'Turn your camera on' }).click();
  await expect(
    host.page.getByRole('button', { name: 'Turn your camera off' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(host.page.getByTitle('You are on camera')).toBeVisible();
  await expect(guest.page.getByTitle('Aman Host is on camera')).toBeVisible();
  await expect(host.page.locator('.stage-viewport .presence-dock')).toHaveCount(0);
  await expect(guest.page.locator('.stage-viewport .presence-bubble')).toHaveCount(0);

  // Turning a camera on must not shrink or shift the video frame.
  const afterCameraBox = await stageFrame.boundingBox();
  expect(Math.abs((afterCameraBox?.width ?? 0) - (beforeCameraBox?.width ?? 0))).toBeLessThan(1);
  expect(Math.abs((afterCameraBox?.height ?? 0) - (beforeCameraBox?.height ?? 0))).toBeLessThan(1);

  // The dock can be hidden and brought back, and the choice is remembered.
  await guest.page.getByRole('button', { name: 'Hide cameras and mics' }).click();
  await expect(guest.page.getByTitle('Aman Host is on camera')).toHaveCount(0);
  await guest.page.getByRole('button', { name: 'Show cameras and mics' }).click();
  await expect(guest.page.getByTitle('Aman Host is on camera')).toBeVisible();
  await guest.page.getByRole('button', { name: 'Hide cameras and mics' }).click();
  await guest.page.reload();
  await expect(guest.page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(guest.page.getByRole('button', { name: 'Show cameras and mics' })).toBeVisible();

  // Expanding the queue tray shows the queued item.
  await host.page.getByRole('button', { name: 'Expand queue' }).click();
  await expect(host.page.getByRole('button', { name: 'Collapse queue' })).toBeVisible();
  await expect(
    host.page.locator('section').filter({ has: host.page.getByRole('heading', { name: /^Up next/ }) }),
  ).toContainText('Nothing queued yet.');

  await guest.context.close();
  await host.context.close();
});
