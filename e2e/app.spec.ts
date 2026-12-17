import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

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
  const context = await browser.newContext();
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

type CreateRoomOptions = {
  name: string;
  genre?: string;
  language?: string;
  isPublic?: boolean;
};

async function createRoom(page: Page, options: CreateRoomOptions): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create a room' }).click();
  await page.getByPlaceholder('Friday Punjabi night').fill(options.name);
  if (options.genre) await page.getByPlaceholder('Punjabi', { exact: true }).fill(options.genre);
  if (options.language) await page.getByPlaceholder('Hindi', { exact: true }).fill(options.language);
  if (options.isPublic === false) {
    await page.getByLabel(/Public room/).uncheck();
  }
  await page.getByRole('button', { name: 'Create and open room' }).click();
  await expect(page).toHaveURL(/\/room\/[^/]+$/);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  return page.url().split('/room/')[1]!;
}

async function joinRoom(page: Page, roomId: string) {
  await page.goto(`/room/${roomId}`);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
}

function listenersPanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: /^Listeners/ }),
  });
}

function memberRow(page: Page, nickname: string) {
  return listenersPanel(page).locator('li').filter({ hasText: nickname });
}

function queuePanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: /^Up next/ }),
  });
}

function libraryPanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Your library' }),
  });
}

function reportsPanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('button', { name: /Reports \(/ }),
  });
}

function bannedPanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: /^Banned \(/ }),
  });
}

function addSongForm(page: Page) {
  return page.locator('form').filter({ hasText: 'Add a song by link' });
}

function searchSection(page: Page) {
  return page.locator('section').filter({
    has: page.getByText('Search songs', { exact: true }),
  });
}

async function sendChat(page: Page, body: string) {
  await page.getByPlaceholder('Message the room…').fill(body);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

async function addLink(page: Page, link: string) {
  const form = addSongForm(page);
  await form.locator('input').fill(link);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
}

test('lobby create, search/filter/sort, private rooms, random join, and creator host', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const suffix = Date.now().toString(36);
  const roomName = `Sunset Lounge ${suffix}`;
  const genre = `TestGenre${suffix}`;

  const roomId = await createRoom(host.page, {
    name: roomName,
    genre,
    language: 'Hindi',
  });

  await expect(listenersPanel(host.page)).toContainText('Listeners (1)');
  await expect(memberRow(host.page, 'Aman Host')).toContainText('(you)');
  await expect(memberRow(host.page, 'Aman Host')).toContainText('host');
  await expect(host.page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: 'Banned (0)' })).toBeVisible();
  await expect(host.page.getByRole('button', { name: 'Copy room link' })).toBeVisible();

  await host.page.getByRole('link', { name: /Back to lobby/ }).click();
  await expect(host.page).toHaveURL('/');
  const card = host.page.getByRole('button', { name: new RegExp(roomName) });
  await expect(card).toBeVisible();
  await expect(card).toContainText(`${genre} · Hindi`);

  await host.page.getByLabel('Search rooms').fill(roomName);
  await expect(card).toBeVisible();
  await host.page.getByLabel('Search rooms').fill('no-such-room-zzz');
  await expect(host.page.getByText('No rooms match those filters.')).toBeVisible();
  await host.page.getByRole('button', { name: 'Clear filters' }).click();

  await host.page.getByLabel('Filter rooms by tag').selectOption({ label: genre });
  await expect(card).toBeVisible();
  await host.page.getByLabel('Sort rooms').selectOption('name');
  await expect(card).toBeVisible();

  // Private rooms can be opened by link but do not show up in the public lobby.
  const privateName = `Secret Room ${suffix}`;
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await host.page.getByPlaceholder('Friday Punjabi night').fill(privateName);
  await host.page.getByLabel(/Public room/).uncheck();
  await host.page.getByRole('button', { name: 'Create and open room' }).click();
  await expect(host.page).toHaveURL(/\/room\/[^/]+$/);
  await expect(host.page.getByText('Connected', { exact: true })).toBeVisible();

  await host.page.getByRole('link', { name: /Back to lobby/ }).click();
  await expect(host.page).toHaveURL('/');
  await expect(host.page.getByRole('heading', { name: /Public rooms/ })).toBeVisible();
  await expect(host.page.getByRole('button', { name: new RegExp(roomName) })).toBeVisible();
  await expect(host.page.getByText(privateName)).toHaveCount(0);

  await host.page.getByRole('button', { name: 'Join a random room' }).click();
  await expect(host.page).toHaveURL(/\/room\/[^/]+$/);
  await expect(host.page.getByText('Connected', { exact: true })).toBeVisible();

  await host.context.close();
});

test('two guests chat live, refresh keeps history, reactions show, and reconnect rejoins', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const guest = await openGuest(browser, 'Bela Guest');
  const roomId = await createRoom(host.page, { name: `Chat Room ${Date.now().toString(36)}` });
  await joinRoom(guest.page, roomId);

  await expect(listenersPanel(host.page)).toContainText('Listeners (2)');
  await expect(listenersPanel(guest.page)).toContainText('Listeners (2)');

  await sendChat(guest.page, 'hello from Bela');
  await expect(host.page.getByText('hello from Bela')).toBeVisible();
  await expect(host.page.getByText('Bela Guest').first()).toBeVisible();

  await sendChat(host.page, 'hi back from Aman');
  await expect(guest.page.getByText('hi back from Aman')).toBeVisible();

  await guest.page.reload();
  await expect(guest.page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(guest.page.getByText('hello from Bela')).toBeVisible();
  await expect(guest.page.getByText('hi back from Aman')).toBeVisible();

  await host.page.getByRole('button', { name: 'React 🔥' }).click();
  await expect(
    guest.page.locator('span.rounded-full').filter({ hasText: '🔥' }).filter({ hasText: 'Aman Host' }),
  ).toBeVisible();

  // Dropping sockets should show the reconnect banner and re-authenticate both guests.
  const drop = await guest.page.request.post('http://localhost:4100/e2e/drop-sockets');
  expect(drop.ok()).toBe(true);
  await expect(guest.page.getByText(/Reconnecting…/)).toBeVisible();
  await expect(guest.page.getByText(/Reconnecting…/)).toHaveCount(0);
  await expect(listenersPanel(host.page)).toContainText('Listeners (2)');

  await sendChat(guest.page, 'back after reconnect');
  await expect(host.page.getByText('back after reconnect')).toBeVisible();

  await guest.context.close();
  await expect(listenersPanel(host.page)).toContainText('Listeners (1)');
  await host.context.close();
});

test('queue, search, votes, skip vote, favorites, history, and library work end to end', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const guest = await openGuest(browser, 'Bela Guest');
  const roomId = await createRoom(host.page, {
    name: `Music Room ${Date.now().toString(36)}`,
    genre: 'Punjabi',
    language: 'Punjabi',
  });
  await joinRoom(guest.page, roomId);

  // Add the first genre suggestion; it starts playing immediately.
  const suggestionSection = host.page.locator('section').filter({
    has: host.page.getByRole('heading', { name: 'Suggested for this room' }),
  });
  await expect(suggestionSection).toBeVisible();
  const firstSuggestion = suggestionSection.locator('li').first();
  const suggestionTitle = (await firstSuggestion.locator('p').first().innerText()).trim();
  await firstSuggestion.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    host.page.getByRole('heading', { level: 2, name: suggestionTitle, exact: true }),
  ).toBeVisible();
  await expect(guest.page.getByText('Audius audio')).toBeVisible();

  // Search -> add -> queue.
  const search = searchSection(host.page);
  await host.page.getByPlaceholder('Punjabi, Arijit Singh, lo-fi…').fill('Electric');
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  const resultRow = search.locator('li').filter({ hasText: 'Electric Sunrise' });
  await expect(resultRow).toBeVisible();
  await resultRow.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(host.page.getByRole('heading', { name: 'Up next (1)' })).toBeVisible();
  await expect(queuePanel(host.page)).toContainText('Electric Sunrise');

  // Add by pasted link.
  await addLink(host.page, 'https://www.youtube.com/watch?v=e2e00000003');
  await expect(host.page.getByRole('heading', { name: 'Up next (2)' })).toBeVisible();
  await expect(queuePanel(host.page)).toContainText('Neon Nights');

  // Votes update live for everyone and toggle/replace.
  const neonRow = queuePanel(guest.page).locator('li').filter({ hasText: 'Neon Nights' });
  await neonRow.getByLabel('Upvote').click();
  await expect(neonRow.locator('span.w-6')).toHaveText('1');
  const hostNeonRow = queuePanel(host.page).locator('li').filter({ hasText: 'Neon Nights' });
  await expect(hostNeonRow.locator('span.w-6')).toHaveText('1');
  await neonRow.getByLabel('Downvote').click();
  await expect(neonRow.locator('span.w-6')).toHaveText('-1');
  await expect(hostNeonRow.locator('span.w-6')).toHaveText('-1');

  // Regular listeners cannot remove someone else's song; the host can.
  await expect(neonRow.getByLabel('Remove from queue')).toHaveCount(0);
  await hostNeonRow.getByLabel('Remove from queue').click();
  await expect(host.page.getByRole('heading', { name: 'Up next (1)' })).toBeVisible();
  await expect(queuePanel(host.page)).not.toContainText('Neon Nights');
  await expect(host.page.getByText('Neon Nights')).toHaveCount(0);

  // Skip vote needs both listeners; skipping advances to the queued song.
  await guest.page.getByRole('button', { name: /^Skip \(/ }).click();
  await expect(host.page.getByRole('button', { name: 'Skip (1/2)' })).toBeVisible();
  await host.page.getByRole('button', { name: 'Skip (1/2)' }).click();
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Electric Sunrise', exact: true }),
  ).toBeVisible();
  await expect(guest.page.getByRole('heading', { level: 2, name: 'Electric Sunrise', exact: true })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: 'Up next (0)' })).toBeVisible();

  // Favorite + history + library add + reload persistence.
  await host.page.getByRole('button', { name: 'Save current song to favorites' }).click();
  await expect(host.page.getByRole('button', { name: 'Remove current song from favorites' })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await expect(libraryPanel(host.page).getByRole('button', { name: /^Favorites \(1\)/ })).toBeVisible();
  await expect(libraryPanel(host.page)).toContainText('Electric Sunrise');
  await libraryPanel(host.page).getByRole('button', { name: 'Add Electric Sunrise to the queue' }).click();
  await expect(host.page.getByRole('heading', { name: 'Up next (1)' })).toBeVisible();

  await host.page.reload();
  await expect(host.page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(host.page.getByRole('button', { name: 'Remove current song from favorites' })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: /Your library/ })).toBeVisible();
  await expect(libraryPanel(host.page)).toContainText('Electric Sunrise');

  await guest.context.close();
  await host.context.close();
});

test('search source tabs, quota note, and the animated audio stage work', async ({ browser }) => {
  const host = await openGuest(browser, 'Aman Host');
  await createRoom(host.page, { name: `Tabs Room ${Date.now().toString(36)}` });

  const search = searchSection(host.page);
  await expect(search.getByRole('button', { name: 'All', exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: 'YouTube', exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: 'Audius', exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: 'Jamendo', exact: true })).toBeVisible();
  await expect(search.getByText(/YouTube searches left today:/)).toBeVisible();

  await search.getByRole('button', { name: 'Audius', exact: true }).click();
  await host.page.getByPlaceholder('Punjabi, Arijit Singh, lo-fi…').fill('Quiet');
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  const audiusRow = search.locator('li').filter({ hasText: 'Quiet Rain' });
  await expect(audiusRow).toContainText('Audius');

  await search.getByRole('button', { name: 'Jamendo', exact: true }).click();
  await host.page.getByPlaceholder('Punjabi, Arijit Singh, lo-fi…').fill('Neon');
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  const jamendoRow = search.locator('li').filter({ hasText: 'Neon Nights' });
  await expect(jamendoRow).toContainText('Jamendo');

  await jamendoRow.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Neon Nights', exact: true }),
  ).toBeVisible();
  await expect(host.page.getByText('Jamendo audio')).toBeVisible();

  await host.context.close();
});

test('host settings, mods, reports, message deletion, kick, ban/unban, and host transfer', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const mod = await openGuest(browser, 'Bela Mod');
  const guest = await openGuest(browser, 'Chitra Guest');
  const roomId = await createRoom(host.page, {
    name: `Mod Room ${Date.now().toString(36)}`,
    genre: 'Bollywood',
    language: 'Hindi',
  });
  await joinRoom(mod.page, roomId);
  await joinRoom(guest.page, roomId);

  await expect(listenersPanel(host.page)).toContainText('Listeners (3)');
  await expect(host.page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await expect(mod.page.getByRole('heading', { name: 'Room settings' })).toHaveCount(0);
  await expect(guest.page.getByRole('heading', { name: 'Room settings' })).toHaveCount(0);

  // Host-only settings: slow mode and mature filter.
  await host.page.getByLabel('Slow mode (seconds)').fill('3');
  await host.page.waitForTimeout(150);
  await sendChat(guest.page, 'slow one');
  await expect(host.page.getByText('slow one')).toBeVisible();
  await sendChat(guest.page, 'slow two');
  await expect(guest.page.getByText(/Slow mode: wait/)).toBeVisible();
  await host.page.getByLabel('Slow mode (seconds)').fill('0');
  await host.page.waitForTimeout(150);

  await host.page.getByLabel('Mature filter').click();
  await expect(host.page.getByLabel('Mature filter')).toBeChecked();
  await addLink(guest.page, 'https://www.youtube.com/watch?v=e2e00000008');
  await expect(addSongForm(guest.page).getByText('The mature filter blocked that song')).toBeVisible();

  // Start playback, promote Bela to moderator, and verify mod pause/resume.
  await addLink(host.page, 'https://www.youtube.com/watch?v=e2e00000001');
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Electric Sunrise', exact: true }),
  ).toBeVisible();
  await expect(guest.page.getByRole('button', { name: 'Pause' })).toHaveCount(0);

  await memberRow(host.page, 'Bela Mod').getByRole('button', { name: 'Mod', exact: true }).click();
  await expect(mod.page.getByRole('button', { name: 'Reports (0)' })).toBeVisible();
  await expect(memberRow(host.page, 'Bela Mod')).toContainText('mod');
  await expect(memberRow(mod.page, 'Chitra Guest').getByRole('button', { name: 'Ban' })).toHaveCount(0);

  await mod.page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(host.page.getByText('Paused', { exact: true })).toBeVisible();
  await expect(mod.page.getByText('Paused', { exact: true })).toBeVisible();
  await expect(guest.page.getByText('Paused', { exact: true })).toBeVisible();
  await mod.page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(host.page.getByText('Now playing', { exact: true })).toBeVisible();

  // Report a message and dismiss it from the report inbox.
  await sendChat(mod.page, 'B report target');
  const reportedLine = host.page.locator('p.group').filter({ hasText: 'B report target' });
  await expect(reportedLine).toBeVisible();
  await reportedLine.hover();
  host.page.once('dialog', (dialog) => void dialog.accept('spam test'));
  await reportedLine.getByLabel('Report this message').click();
  await expect(host.page.getByText('Report sent to the host')).toBeVisible();
  await expect(reportsPanel(host.page).getByText('spam test')).toBeVisible();
  await expect(reportsPanel(mod.page).getByText('spam test')).toBeVisible();
  await reportsPanel(mod.page).getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(reportsPanel(mod.page).getByText('No open reports.')).toBeVisible();
  await expect(reportsPanel(host.page).getByText('No open reports.')).toBeVisible();

  // Moderator deletes a chat message.
  await sendChat(guest.page, 'delete me please');
  const lineToDelete = mod.page.locator('p.group').filter({ hasText: 'delete me please' });
  await expect(lineToDelete).toBeVisible();
  await lineToDelete.hover();
  await lineToDelete.getByLabel('Delete this message').click();
  await expect(host.page.getByText('delete me please')).toHaveCount(0);
  await expect(mod.page.getByText('delete me please')).toHaveCount(0);
  await expect(guest.page.getByText('delete me please')).toHaveCount(0);

  // Moderator kicks a regular member; the member can rejoin.
  await memberRow(mod.page, 'Chitra Guest').getByRole('button', { name: 'Kick', exact: true }).click();
  await expect(guest.page).toHaveURL(/\/$/);
  await expect(listenersPanel(host.page)).toContainText('Listeners (2)');
  await joinRoom(guest.page, roomId);
  await expect(listenersPanel(host.page)).toContainText('Listeners (3)');

  // Host bans, sees the ban list, banned guest cannot rejoin, host unbans.
  await memberRow(host.page, 'Chitra Guest').getByRole('button', { name: 'Ban', exact: true }).click();
  await expect(guest.page).toHaveURL(/\/$/);
  await expect(bannedPanel(host.page)).toContainText('Banned (1)');
  await expect(bannedPanel(host.page)).toContainText('Chitra Guest');
  await guest.page.goto(`/room/${roomId}`);
  await expect(guest.page.getByText('You are banned from this room')).toBeVisible();
  await bannedPanel(host.page).getByRole('button', { name: 'Unban', exact: true }).click();
  await expect(bannedPanel(host.page)).toContainText('Banned (0)');
  await joinRoom(guest.page, roomId);
  await expect(listenersPanel(host.page)).toContainText('Listeners (3)');

  // Transfer host: Bela becomes host and Aman becomes a moderator.
  host.page.once('dialog', (dialog) => void dialog.accept());
  await memberRow(host.page, 'Bela Mod').getByRole('button', { name: 'Host', exact: true }).click();
  await expect(mod.page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await expect(mod.page.getByRole('heading', { name: 'Banned (0)' })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: 'Room settings' })).toHaveCount(0);
  await expect(host.page.getByRole('button', { name: 'Reports (0)' })).toBeVisible();
  await expect(memberRow(mod.page, 'Aman Host')).toContainText('mod');

  await guest.context.close();
  await mod.context.close();
  await host.context.close();
});
