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
  kind?: 'listen' | 'watch' | 'mix';
  genre?: string;
  language?: string;
  isPublic?: boolean;
};

const KIND_LABELS: Record<NonNullable<CreateRoomOptions['kind']>, string> = {
  listen: 'Listen',
  watch: 'Watch',
  mix: 'Both',
};

async function createRoom(page: Page, options: CreateRoomOptions): Promise<string> {
  await page.goto('/rooms');
  await page.getByRole('button', { name: 'Create a room' }).click();
  const dialog = page.getByRole('dialog');
  if (options.kind) {
    await dialog.getByText(KIND_LABELS[options.kind], { exact: true }).click();
  }
  const placeholder = options.kind === 'watch' ? 'Friday movie night' : 'Friday pop night';
  await dialog.getByPlaceholder(placeholder).fill(options.name);
  if (options.genre) await dialog.getByPlaceholder('English Pop', { exact: true }).fill(options.genre);
  if (options.language) await dialog.getByPlaceholder('English', { exact: true }).fill(options.language);
  if (options.isPublic === false) {
    await dialog.getByLabel(/Public room/).uncheck();
  }
  await dialog.getByRole('button', { name: 'Create and open room' }).click();
  await expect(page).toHaveURL(/\/room\/[^/]+$/);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  return page.url().split('/room/')[1]!;
}

async function joinRoom(page: Page, roomId: string) {
  await page.goto(`/room/${roomId}`);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
}

async function openPeople(page: Page) {
  await page.getByRole('tab', { name: /^People \(/ }).click();
}

async function openChat(page: Page) {
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
}

async function openHostTools(page: Page) {
  await page.getByRole('button', { name: 'Host tools', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function closeDialog(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function openAddSong(page: Page, tab?: 'Search' | 'Paste link' | 'Suggested' | 'Your library') {
  await page.getByRole('button', { name: 'Add to queue', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  if (tab) await dialog.getByRole('tab', { name: tab, exact: true }).click();
  return dialog;
}

function listenersPanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: /^Here \(/ }),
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
    hasText: /Reports \(/,
  });
}

function bannedPanel(page: Page) {
  return page.locator('section').filter({
    has: page.getByRole('heading', { name: /^Banned \(/ }),
  });
}

function addSongForm(page: Page) {
  return page.locator('form').filter({ hasText: 'Paste a link' });
}

function searchSection(page: Page) {
  return page.locator('section').filter({
    has: page.getByText('Search songs & videos', { exact: true }),
  });
}

async function sendChat(page: Page, body: string) {
  await page.getByPlaceholder('Message the room…').fill(body);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

async function addLink(page: Page, link: string) {
  await openAddSong(page, 'Paste link');
  const form = addSongForm(page);
  await form.locator('input').fill(link);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
}

test('landing story scrolls to live rooms and the lobby supports create, filter, private rooms, and random join', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const suffix = Date.now().toString(36);
  const roomName = `Sunset Lounge ${suffix}`;
  const genre = `TestGenre${suffix}`;

  // Landing page: hero, live rooms shelf, and nickname entry sheet.
  await host.page.goto('/');
  await expect(host.page.getByRole('heading', { level: 1 })).toContainText(/same moment/i);
  await host.page.getByRole('button', { name: 'Start a room' }).first().click();
  const nicknameDialog = host.page.getByRole('dialog');
  await expect(nicknameDialog).toBeVisible();
  await nicknameDialog.getByRole('button', { name: /Not yet/ }).click();
  await expect(nicknameDialog).toHaveCount(0);

  // The landing page surfaces VibeRooms Sync as its own feature section.
  await expect(
    host.page.getByRole('link', { name: 'VibeRooms Sync', exact: true }),
  ).toHaveAttribute('href', '#netflix');
  const netflixSection = host.page.locator('#netflix');
  await netflixSection.scrollIntoViewIfNeeded();
  await expect(
    netflixSection.getByRole('heading', { name: /Watch together/i }),
  ).toBeVisible();
  await expect(netflixSection).toContainText('Free sideload ZIP');
  await expect(netflixSection).toContainText('Works on sites you enable');
  await expect(netflixSection).toContainText('Extension v0.4.2');
  await expect(
    netflixSection.getByRole('link', { name: 'Start a watch night' }),
  ).toHaveAttribute('href', '/rooms?create=1');
  await host.page.evaluate(() => window.scrollTo(0, 0));

  await host.page.getByRole('link', { name: 'Open the lobby' }).scrollIntoViewIfNeeded();
  await host.page.getByRole('link', { name: 'Open the lobby' }).click();
  await expect(host.page).toHaveURL('/rooms');

  const roomId = await createRoom(host.page, {
    name: roomName,
    genre,
    language: 'Hindi',
  });

  await openPeople(host.page);
  await expect(listenersPanel(host.page)).toContainText('Here (1)');
  await expect(memberRow(host.page, 'Aman Host')).toContainText('(you)');
  await expect(memberRow(host.page, 'Aman Host')).toContainText('host');
  await expect(host.page.getByRole('button', { name: 'Copy room link' })).toBeVisible();
  await openHostTools(host.page);
  await expect(host.page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: 'Banned (0)' })).toBeVisible();
  await closeDialog(host.page);

  await host.page.getByRole('link', { name: /Leave room/ }).click();
  await expect(host.page).toHaveURL('/rooms');
  const card = host.page.getByRole('button', { name: new RegExp(roomName) });
  await expect(card).toBeVisible();
  await expect(card).toContainText(`${genre} · Hindi`);
  await expect(card).toContainText('Music + video');

  await host.page.getByLabel('Search rooms').fill(roomName);
  await expect(card).toBeVisible();
  await host.page.getByLabel('Search rooms').fill('no-such-room-zzz');
  await expect(host.page.getByText('No rooms match those filters.')).toBeVisible();
  await host.page.getByRole('button', { name: 'Clear filters' }).click();

  const tagGroup = host.page.getByRole('group', { name: 'Filter rooms by tag' });
  await tagGroup.getByRole('button', { name: genre, exact: true }).click();
  await expect(card).toBeVisible();
  await tagGroup.getByRole('button', { name: 'All tags', exact: true }).click();
  await host.page.getByLabel('Sort rooms').selectOption('name');
  await expect(card).toBeVisible();

  // Private rooms can be opened by link but do not show up in the public lobby.
  const privateName = `Secret Room ${suffix}`;
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await host.page.getByPlaceholder('Friday pop night').fill(privateName);
  await host.page.getByLabel(/Public room/).uncheck();
  await host.page.getByRole('button', { name: 'Create and open room' }).click();
  await expect(host.page).toHaveURL(/\/room\/[^/]+$/);
  await expect(host.page.getByText('Connected', { exact: true })).toBeVisible();

  await host.page.getByRole('link', { name: /Leave room/ }).click();
  await expect(host.page).toHaveURL('/rooms');
  await expect(host.page.getByRole('heading', { name: /Public rooms/ })).toBeVisible();
  await expect(host.page.getByRole('button', { name: new RegExp(roomName) })).toBeVisible();
  await expect(host.page.getByText(privateName)).toHaveCount(0);

  await host.page.getByRole('button', { name: 'Join a random room' }).click();
  await expect(host.page).toHaveURL(/\/room\/[^/]+$/);
  await expect(host.page.getByText('Connected', { exact: true })).toBeVisible();

  // The room top-bar mark links back to the landing page.
  await host.page.getByRole('link', { name: 'VibeRooms home' }).click();
  await expect(host.page).toHaveURL('/');

  await host.context.close();
});

test('two guests chat live, refresh keeps history, reactions show, and reconnect rejoins', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const guest = await openGuest(browser, 'Bela Guest');
  const roomId = await createRoom(host.page, { name: `Chat Room ${Date.now().toString(36)}` });
  await joinRoom(guest.page, roomId);

  await openPeople(host.page);
  await openPeople(guest.page);
  await expect(listenersPanel(host.page)).toContainText('Here (2)');
  await expect(listenersPanel(guest.page)).toContainText('Here (2)');

  await openChat(host.page);
  await openChat(guest.page);

  await sendChat(guest.page, 'hello from Bela');
  await expect(host.page.getByText('hello from Bela')).toBeVisible();
  await expect(host.page.getByText('Bela Guest').first()).toBeVisible();

  await sendChat(host.page, 'hi back from Aman');
  await expect(guest.page.getByText('hi back from Aman')).toBeVisible();

  await guest.page.reload();
  await expect(guest.page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(guest.page.getByText('hello from Bela')).toBeVisible();
  await expect(guest.page.getByText('hi back from Aman')).toBeVisible();

  // Reactions stay out of the way while the stage is empty, then reappear
  // as soon as something is playing.
  await expect(host.page.getByRole('button', { name: 'React 🔥' })).toHaveCount(0);
  await addLink(host.page, 'https://www.youtube.com/watch?v=e2e00000001');
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Electric Sunrise', exact: true }),
  ).toBeVisible();
  await expect(
    guest.page.getByRole('heading', { level: 2, name: 'Electric Sunrise', exact: true }),
  ).toBeVisible();
  await host.page.getByRole('button', { name: 'React 🔥' }).click();
  await expect(
    guest.page.locator('span.rounded-full').filter({ hasText: '🔥' }).filter({ hasText: 'Aman Host' }),
  ).toBeVisible();

  // Dropping sockets should show the reconnect banner and re-authenticate both guests.
  const drop = await guest.page.request.post('http://localhost:4100/e2e/drop-sockets');
  expect(drop.ok()).toBe(true);
  await expect(guest.page.getByText(/Reconnecting…/)).toBeVisible();
  await expect(guest.page.getByText(/Reconnecting…/)).toHaveCount(0);
  await openPeople(host.page);
  await expect(listenersPanel(host.page)).toContainText('Here (2)');

  await openChat(host.page);
  await sendChat(guest.page, 'back after reconnect');
  await expect(host.page.getByText('back after reconnect')).toBeVisible();

  await openPeople(host.page);
  await guest.context.close();
  await expect(listenersPanel(host.page)).toContainText('Here (1)');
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

  // Add the first genre suggestion from the Add-song dialog; it starts playing immediately.
  const addDialog = await openAddSong(host.page, 'Suggested');
  const suggestionSection = addDialog.locator('section').filter({
    has: host.page.getByRole('heading', { name: 'Suggested for this room' }),
  });
  await expect(suggestionSection).toBeVisible();
  const firstSuggestion = suggestionSection.locator('li').first();
  const suggestionTitle = (await firstSuggestion.locator('p').first().innerText()).trim();
  await firstSuggestion.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(addDialog).toHaveCount(0);
  await expect(
    host.page.getByRole('heading', { level: 2, name: suggestionTitle, exact: true }),
  ).toBeVisible();
  await expect(guest.page.getByText('Audius audio')).toBeVisible();

  // Search -> add -> queue.
  await openAddSong(host.page, 'Search');
  const search = searchSection(host.page);
  await host.page.getByPlaceholder('Songs, videos, artists…').fill('Electric');
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  const resultRow = search.locator('li').filter({ hasText: 'Electric Sunrise' });
  await expect(resultRow).toBeVisible();
  await resultRow.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(host.page.getByRole('dialog')).toHaveCount(0);
  await expect(host.page.getByRole('heading', { name: 'Up next (1)' })).toBeVisible();
  await expect(queuePanel(host.page)).toContainText('Electric Sunrise');

  // Add by pasted link.
  await addLink(host.page, 'https://www.youtube.com/watch?v=e2e00000003');
  await expect(host.page.getByRole('dialog')).toHaveCount(0);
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
  await host.page.getByRole('button', { name: 'Save what is playing to favorites' }).click();
  await expect(host.page.getByRole('button', { name: 'Remove what is playing from favorites' })).toBeVisible();
  const libraryDialog = await openAddSong(host.page, 'Your library');
  await expect(libraryDialog.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await expect(libraryPanel(host.page).getByRole('button', { name: /^Favorites \(1\)/ })).toBeVisible();
  await expect(libraryPanel(host.page)).toContainText('Electric Sunrise');
  await libraryPanel(host.page).getByRole('button', { name: 'Add Electric Sunrise to the queue' }).click();
  await expect(host.page.getByRole('dialog')).toHaveCount(0);
  await expect(host.page.getByRole('heading', { name: 'Up next (1)' })).toBeVisible();

  await host.page.reload();
  await expect(host.page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(host.page.getByRole('button', { name: 'Remove what is playing from favorites' })).toBeVisible();
  await openAddSong(host.page, 'Your library');
  await expect(host.page.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await expect(libraryPanel(host.page)).toContainText('Electric Sunrise');
  await closeDialog(host.page);

  await guest.context.close();
  await host.context.close();
});

test('search source tabs, quota note, and the animated audio stage work', async ({ browser }) => {
  const host = await openGuest(browser, 'Aman Host');
  await createRoom(host.page, { name: `Tabs Room ${Date.now().toString(36)}` });

  await openAddSong(host.page, 'Search');
  const search = searchSection(host.page);
  await expect(search.getByRole('button', { name: 'All', exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: 'YouTube', exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: 'Audius', exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: 'Jamendo', exact: true })).toBeVisible();
  // A healthy daily search budget stays out of the way.
  await expect(search.getByText(/YouTube searches left today:/)).toHaveCount(0);

  await search.getByRole('button', { name: 'Audius', exact: true }).click();
  await host.page.getByPlaceholder('Songs, videos, artists…').fill('Quiet');
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  const audiusRow = search.locator('li').filter({ hasText: 'Quiet Rain' });
  await expect(audiusRow).toContainText('Audius');

  await search.getByRole('button', { name: 'Jamendo', exact: true }).click();
  await host.page.getByPlaceholder('Songs, videos, artists…').fill('Neon');
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  const jamendoRow = search.locator('li').filter({ hasText: 'Neon Nights' });
  await expect(jamendoRow).toContainText('Jamendo');

  await jamendoRow.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(host.page.getByRole('dialog')).toHaveCount(0);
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

  await openPeople(host.page);
  await expect(listenersPanel(host.page)).toContainText('Here (3)');
  await expect(mod.page.getByRole('heading', { name: 'Room settings' })).toHaveCount(0);
  await expect(guest.page.getByRole('heading', { name: 'Room settings' })).toHaveCount(0);

  // Host-only settings: slow mode and mature filter.
  await openHostTools(host.page);
  await expect(host.page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await host.page.getByLabel('Slow mode (seconds)').fill('3');
  await host.page.waitForTimeout(150);
  await closeDialog(host.page);
  await openChat(host.page);
  await sendChat(guest.page, 'slow one');
  await expect(host.page.getByText('slow one')).toBeVisible();
  await sendChat(guest.page, 'slow two');
  await expect(guest.page.getByText(/Slow mode: wait/)).toBeVisible();
  await openHostTools(host.page);
  await host.page.getByLabel('Slow mode (seconds)').fill('0');
  await host.page.waitForTimeout(150);

  await host.page.getByLabel('Mature filter').click();
  await expect(host.page.getByLabel('Mature filter')).toBeChecked();
  await addLink(guest.page, 'https://www.youtube.com/watch?v=e2e00000008');
  await expect(addSongForm(guest.page).getByText('The mature filter blocked that song')).toBeVisible();
  await closeDialog(guest.page);
  await closeDialog(host.page);

  // Start playback, promote Bela to moderator, and verify mod pause/resume.
  await addLink(host.page, 'https://www.youtube.com/watch?v=e2e00000001');
  await expect(host.page.getByRole('dialog')).toHaveCount(0);
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Electric Sunrise', exact: true }),
  ).toBeVisible();
  await expect(guest.page.getByRole('button', { name: 'Pause' })).toHaveCount(0);

  await openPeople(host.page);
  await memberRow(host.page, 'Bela Mod').getByRole('button', { name: 'Mod', exact: true }).click();
  await openHostTools(mod.page);
  await expect(mod.page.getByRole('heading', { name: 'Reports (0)' })).toBeVisible();
  await expect(memberRow(host.page, 'Bela Mod')).toContainText('mod');
  await closeDialog(mod.page);
  await openPeople(mod.page);
  await expect(memberRow(mod.page, 'Chitra Guest').getByRole('button', { name: 'Ban' })).toHaveCount(0);

  await mod.page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(host.page.getByText('Paused', { exact: true }).first()).toBeVisible();
  await expect(mod.page.getByText('Paused', { exact: true }).first()).toBeVisible();
  await expect(guest.page.getByText('Paused', { exact: true }).first()).toBeVisible();
  await mod.page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(host.page.getByText('Now playing', { exact: true })).toBeVisible();

  // Report a message and dismiss it from the report inbox.
  await openChat(mod.page);
  await sendChat(mod.page, 'B report target');
  await openChat(host.page);
  const reportedLine = host.page.locator('p.group').filter({ hasText: 'B report target' });
  await expect(reportedLine).toBeVisible();
  await reportedLine.hover();
  host.page.once('dialog', (dialog) => void dialog.accept('spam test'));
  await reportedLine.getByLabel('Report this message').click();
  await expect(host.page.getByText('Report sent to the host')).toBeVisible();
  await openHostTools(host.page);
  await expect(reportsPanel(host.page).getByText('spam test')).toBeVisible();
  await openHostTools(mod.page);
  await expect(reportsPanel(mod.page).getByText('spam test')).toBeVisible();
  await reportsPanel(mod.page).getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(reportsPanel(mod.page).getByText(/No open reports\./)).toBeVisible();
  await expect(reportsPanel(host.page).getByText(/No open reports\./)).toBeVisible();
  await closeDialog(host.page);
  await closeDialog(mod.page);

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
  await openPeople(mod.page);
  await memberRow(mod.page, 'Chitra Guest').getByRole('button', { name: 'Kick', exact: true }).click();
  await expect(guest.page).toHaveURL(/\/rooms$/);
  await openPeople(host.page);
  await expect(listenersPanel(host.page)).toContainText('Here (2)');
  await joinRoom(guest.page, roomId);
  await expect(listenersPanel(host.page)).toContainText('Here (3)');

  // Host bans, sees the ban list, banned guest cannot rejoin, host unbans.
  await memberRow(host.page, 'Chitra Guest').getByRole('button', { name: 'Ban', exact: true }).click();
  await expect(guest.page).toHaveURL(/\/rooms$/);
  await openHostTools(host.page);
  await expect(bannedPanel(host.page)).toContainText('Banned (1)');
  await expect(bannedPanel(host.page)).toContainText('Chitra Guest');
  await guest.page.goto(`/room/${roomId}`);
  await expect(guest.page.getByText('You are banned from this room')).toBeVisible();
  await bannedPanel(host.page).getByRole('button', { name: 'Unban', exact: true }).click();
  await expect(bannedPanel(host.page)).toContainText('Banned (0)');
  await closeDialog(host.page);
  await joinRoom(guest.page, roomId);
  await expect(listenersPanel(host.page)).toContainText('Here (3)');

  // Transfer host: Bela becomes host and Aman becomes a moderator.
  host.page.once('dialog', (dialog) => void dialog.accept());
  await memberRow(host.page, 'Bela Mod').getByRole('button', { name: 'Host', exact: true }).click();
  await openHostTools(mod.page);
  await expect(mod.page.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await expect(mod.page.getByRole('heading', { name: 'Banned (0)' })).toBeVisible();
  await expect(host.page.getByRole('heading', { name: 'Room settings' })).toHaveCount(0);
  await openHostTools(host.page);
  await expect(host.page.getByRole('heading', { name: 'Reports (0)' })).toBeVisible();
  // The open dialogs keep the page behind them inert, so close Bela's first.
  await closeDialog(mod.page);
  await expect(memberRow(mod.page, 'Aman Host')).toContainText('mod');
  await closeDialog(host.page);

  await guest.context.close();
  await mod.context.close();
  await host.context.close();
});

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
        this.frame.dataset.playerInstance = Math.random().toString(36).slice(2);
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

test('theme lamp blooms a soft light pool while the palette swaps and skips motion when asked', async ({
  browser,
}) => {
  const guest = await openGuest(browser, 'Lamp Tester');
  await guest.page.goto('/rooms');
  const root = guest.page.locator('html');
  const lamp = guest.page.getByRole('switch', { name: 'Night lights' }).first();
  const before = await root.getAttribute('data-theme');
  const expected = before === 'dark' ? 'light' : 'dark';

  await lamp.click();
  const ripple = guest.page.locator('.theme-ripple');
  await expect(ripple).toHaveCount(1);
  await expect(ripple).toHaveAttribute('data-theme', expected);
  // The palette swaps immediately underneath the decorative bloom.
  await expect(root).toHaveAttribute('data-theme', expected);
  const box = await ripple.boundingBox();
  const viewport = guest.page.viewportSize();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual((viewport?.width ?? 0) - 1);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual((viewport?.height ?? 0) - 1);

  // The bloom is two compositor-only gradient layers: no blur, no filter, no opaque sheet.
  const bloom = await ripple.evaluate((el) => {
    const overlay = getComputedStyle(el);
    const glow = el.querySelector('.theme-ripple__glow');
    const ring = el.querySelector('.theme-ripple__ring');
    return {
      overlayBackground: overlay.backgroundColor,
      overlayPointerEvents: overlay.pointerEvents,
      layers: el.children.length,
      glowBackdrop: glow ? getComputedStyle(glow).backdropFilter : 'missing',
      ringBackdrop: ring ? getComputedStyle(ring).backdropFilter : 'missing',
      glowAnimation: glow ? getComputedStyle(glow).animationName : '',
      ringAnimation: ring ? getComputedStyle(ring).animationName : '',
    };
  });
  expect(bloom.overlayBackground).toBe('rgba(0, 0, 0, 0)');
  expect(bloom.overlayPointerEvents).toBe('none');
  expect(bloom.layers).toBe(2);
  expect(bloom.glowBackdrop).toBe('none');
  expect(bloom.ringBackdrop).toBe('none');
  expect(bloom.glowAnimation).toContain('vr-bloom-glow');
  expect(bloom.ringAnimation).toContain('vr-bloom-ring');

  // Palette tokens no longer tween on the root, and the page lighting is one
  // fixed wash over a solid body colour so a swap never repaints tall layers.
  const transitionProperty = await root.evaluate(
    (el) => getComputedStyle(el).transitionProperty,
  );
  expect(transitionProperty).not.toContain('--bg');
  const bodyStyle = await guest.page.locator('body').evaluate((el) => {
    const style = getComputedStyle(el);
    return { bgImage: style.backgroundImage, transition: style.transitionProperty };
  });
  expect(bodyStyle.bgImage).toBe('none');
  expect(bodyStyle.transition).not.toContain('background-color');
  const pageLight = guest.page.locator('.vr-page-light');
  await expect(pageLight).toHaveCount(1);
  expect(await pageLight.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
  expect(await guest.page.locator('#vr-glass-warp').count()).toBe(0);

  // The bloom finishes and cleans itself up.
  await expect(ripple).toHaveCount(0, { timeout: 4_000 });
  expect(await guest.page.evaluate(() => localStorage.getItem('vr-theme'))).toBe(expected);

  // A second click brings the bloom back in the other direction.
  const next = expected === 'dark' ? 'light' : 'dark';
  await lamp.click();
  await expect(ripple).toHaveCount(1);
  await expect(ripple).toHaveAttribute('data-theme', next);
  await expect(root).toHaveAttribute('data-theme', next);
  await expect(ripple).toHaveCount(0, { timeout: 4_000 });

  // Reduced motion swaps instantly with no overlay at all.
  await guest.page.emulateMedia({ reducedMotion: 'reduce' });
  await lamp.click();
  await expect(root).toHaveAttribute('data-theme', expected);
  await expect(guest.page.locator('.theme-ripple')).toHaveCount(0);

  await guest.context.close();
});

test('watch rooms open as video, filter by kind, and pop chat above theater', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Aman Host');
  const guest = await openGuest(browser, 'Bela Guest');
  await stubYouTube(host.page);
  await stubYouTube(guest.page);
  const suffix = Date.now().toString(36);
  const roomName = `Movie Room ${suffix}`;

  const roomId = await createRoom(host.page, { name: roomName, kind: 'watch' });
  await expect(host.page.getByText('Watch party', { exact: true })).toBeVisible();
  await openPeople(host.page);
  await expect(listenersPanel(host.page)).toContainText('Here (1)');
  await joinRoom(guest.page, roomId);
  await expect(listenersPanel(host.page)).toContainText('Here (2)');

  // Watch rooms tune the add dialog for video: YouTube tab preselected, video copy.
  const addDialog = await openAddSong(host.page, 'Search');
  await expect(addDialog.getByRole('heading', { name: 'Add to queue' })).toBeVisible();
  await expect(addDialog.getByText('Search videos', { exact: true })).toBeVisible();
  await expect(addDialog.getByPlaceholder('A movie, trailer, concert, music video…')).toBeVisible();
  await expect(addDialog.getByRole('button', { name: 'YouTube', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await closeDialog(host.page);

  // A YouTube-source video opens in Video view; the embed stays visible at 200x200+.
  await addLink(guest.page, 'https://www.youtube.com/watch?v=e2e00000009');
  await expect(
    host.page.getByRole('heading', { level: 2, name: 'Movie Night Trailer', exact: true }),
  ).toBeVisible();
  await expect(host.page.getByRole('button', { name: 'Video', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const frame = host.page.locator('iframe[title="E2E YouTube player"]');
  await expect(frame).toBeVisible();
  const frameBox = await frame.boundingBox();
  expect(frameBox?.width ?? 0).toBeGreaterThanOrEqual(200);
  expect(frameBox?.height ?? 0).toBeGreaterThanOrEqual(200);
  const playerInstance = await frame.getAttribute('data-player-instance');
  expect(playerInstance).toBeTruthy();

  // Theater covers the room panels; new chat messages from other people pop above it.
  await host.page.getByRole('button', { name: 'Theater', exact: true }).click();
  await expect(host.page.getByRole('button', { name: 'Exit theater' })).toBeVisible();
  // Theater really is full-screen, not boxed into the stage card.
  const theater = host.page.locator('[data-theater="true"]');
  await expect(theater).toBeVisible();
  const theaterBox = await theater.boundingBox();
  const viewport = host.page.viewportSize();
  expect(theaterBox?.width ?? 0).toBeGreaterThanOrEqual((viewport?.width ?? 0) - 1);
  expect(theaterBox?.height ?? 0).toBeGreaterThanOrEqual((viewport?.height ?? 0) - 1);
  // The mounted player survives the mode change instead of going black, and
  // it stays big enough to actually watch.
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('data-player-instance', playerInstance!);
  const theaterFrameBox = await frame.boundingBox();
  expect(theaterFrameBox?.width ?? 0).toBeGreaterThanOrEqual(200);
  expect(theaterFrameBox?.height ?? 0).toBeGreaterThanOrEqual(200);

  // Hosts can still pause and resume the room without leaving Theater.
  await theater.getByRole('button', { name: 'Pause for everyone', exact: true }).click();
  await expect(theater.getByRole('button', { name: 'Resume for everyone', exact: true })).toBeVisible();
  await theater.getByRole('button', { name: 'Resume for everyone', exact: true }).click();
  await expect(theater.getByRole('button', { name: 'Pause for everyone', exact: true })).toBeVisible();
  await openChat(guest.page);
  await sendChat(guest.page, 'popup one');
  const chatToasts = host.page.locator('[data-toast-kind="chat"]');
  const firstToast = chatToasts.filter({ hasText: 'popup one' });
  await expect(firstToast).toBeVisible();
  await expect(firstToast).toContainText('Bela Guest: popup one');
  await sendChat(guest.page, 'popup two');
  await sendChat(guest.page, 'popup three');
  await sendChat(guest.page, 'popup four');
  // Stack is capped at three, newest last.
  await expect(chatToasts).toHaveCount(3);
  await expect(chatToasts.last()).toContainText('Bela Guest: popup four');

  // Leaving theater returns the same live player to the room layout.
  await host.page.getByRole('button', { name: 'Exit theater' }).click();
  await expect(host.page.getByRole('button', { name: 'Exit theater' })).toHaveCount(0);
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('data-player-instance', playerInstance!);

  // Leaving reveals the typed room card in the lobby and the kind filter chips.
  await host.page.getByRole('link', { name: /Leave room/ }).click();
  await expect(host.page).toHaveURL('/rooms');
  const card = host.page.getByRole('button', { name: new RegExp(roomName) });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Watch party');
  await expect(card).toContainText('1 here');

  const typeGroup = host.page.getByRole('group', { name: 'Filter rooms by type' });
  await typeGroup.getByRole('button', { name: 'Listening', exact: true }).click();
  await expect(host.page.getByRole('button', { name: new RegExp(roomName) })).toHaveCount(0);
  await typeGroup.getByRole('button', { name: 'Watch', exact: true }).click();
  await expect(card).toBeVisible();
  await typeGroup.getByRole('button', { name: 'All types', exact: true }).click();
  await expect(card).toBeVisible();

  await guest.context.close();
  await host.context.close();
});

test('fresh visits open on cream paper and legal pages share the frosted footer', async ({
  browser,
}) => {
  const guest = await openGuest(browser, 'Paper Guest');
  const page = guest.page;
  const root = page.locator('html');

  await page.goto('/');
  // No saved choice means the cream-paper palette, not an after-hours flash.
  await expect(root).toHaveAttribute('data-theme', 'light');
  const dayBg = await page.evaluate(() =>
    getComputedStyle(document.body).backgroundColor.trim().toLowerCase(),
  );
  expect(dayBg).toBe('rgb(244, 237, 223)');

  // The landing story keeps its tactile scroll thread, centered hero emblem, and headline.
  await expect(page.locator('.scroll-thread')).toBeVisible();
  await expect(page.locator('.vr-hero-art')).toBeVisible();
  await expect(page.locator('.vr-page-light')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/same moment/i);

  const footer = page.getByRole('contentinfo');
  await expect(footer).toContainText('Built for watching and listening together');
  await footer.getByRole('link', { name: 'Community Guidelines', exact: true }).first().click();
  await expect(page).toHaveURL('/guidelines');
  await expect(page.getByRole('heading', { level: 1, name: 'Community Guidelines' })).toBeVisible();
  await expect(page.getByText(/not legal advice/i)).toBeVisible();

  // The shared footer reaches every legal page.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Contact', exact: true }).click();
  await expect(page).toHaveURL('/contact');
  await expect(page.getByRole('heading', { level: 1, name: 'Contact' })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText(
    'Music & video stay on their original sources',
  );
  await expect(page.getByRole('contentinfo')).not.toContainText('plain-language templates');

  // A chosen night palette survives a reload; the first impression stays light.
  await page.getByRole('switch', { name: 'Night lights' }).first().click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.theme-ripple')).toHaveCount(0, { timeout: 4_000 });
  const nightBg = await page.evaluate(() =>
    getComputedStyle(document.body).backgroundColor.trim().toLowerCase(),
  );
  expect(nightBg).toBe('rgb(14, 25, 24)');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Contact' })).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'dark');

  await guest.context.close();
});

test('lobby identity pill opens the profile popup and saves name and lights', async ({
  browser,
}) => {
  const guest = await openGuest(browser, 'Identity Guest');
  const page = guest.page;
  await page.goto('/rooms');

  const pill = page.getByRole('button', { name: /In the lobby as Identity Guest/i });
  await expect(pill).toBeVisible();
  await pill.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Your corner' })).toBeVisible();
  await dialog.getByLabel('Your nickname').fill('Night Owl');
  await dialog.getByRole('button', { name: /After hours/i }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await dialog.getByRole('button', { name: /Save changes/i }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: /In the lobby as Night Owl/i })).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('viberooms.guest') ?? '{}').nickname as string,
    ),
  ).toBe('Night Owl');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await guest.context.close();
});

test('hidden love note opens after Ctrl+Shift then dumd and closes with Escape', async ({
  browser,
}) => {
  const guest = await openGuest(browser, 'Secret Guest');
  const page = guest.page;
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // Plain typing (even the secret word) stays harmless.
  await page.keyboard.type('dumd');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // A clean Ctrl+Shift tap arms the word for a few seconds.
  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await page.keyboard.type('dumd');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-tier', 'fresh');
  await expect(page.locator('.love-note-heart')).toHaveCount(10);
  await expect(page.locator('.love-note-star')).toHaveCount(8);
  await expect(dialog.locator('.love-note-puff')).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: /Keep this one/ })).toBeVisible();

  // Escape closes it and the page behind stays usable.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // Holding Ctrl+Shift while typing the word works too (and consumes the combo).
  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  for (const code of ['KeyD', 'KeyU', 'KeyM', 'KeyD']) {
    await page.keyboard.press(code, { delay: 40 });
  }
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('data-tier', 'familiar');
  await expect(page.locator('.love-note-heart')).toHaveCount(6);
  await expect(page.locator('.love-note-star')).toHaveCount(5);
  await expect(dialog.locator('.love-note-puff')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close love note' }).click();
  await expect(dialog).toHaveCount(0);

  await guest.context.close();
});

test('Watch night offers a working extension ZIP and a browser install guide', async ({
  browser,
}) => {
  const host = await openGuest(browser, 'Watch Host');
  await createRoom(host.page, {
    name: `Watch Night ${Date.now().toString(36)}`,
    isPublic: false,
  });

  await host.page.getByRole('button', { name: 'Watch night' }).click();
  const dialog = host.page.getByRole('dialog', { name: 'Watch night' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Watch night pairing code')).toBeVisible();

  // The bundled ZIP is linked with a download name, is served, and starts with PK.
  const zipLink = dialog.getByRole('link', { name: 'Download ZIP' });
  await expect(zipLink).toHaveAttribute('href', '/viberooms-netflix-sync.zip');
  await expect(zipLink).toHaveAttribute('download', 'viberooms-netflix-sync.zip');
  const zipUrl = new URL('/viberooms-netflix-sync.zip', host.page.url()).toString();
  const response = await host.page.request.get(zipUrl);
  expect(response.status()).toBe(200);
  const body = await response.body();
  expect(body.subarray(0, 2).toString('utf8')).toBe('PK');
  expect(body.subarray(0, 4).toString('hex')).toBe('504b0304');

  const downloadPromise = host.page.waitForEvent('download');
  await zipLink.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('viberooms-netflix-sync.zip');

  // The guide explains the free sideload install for Chromium and Firefox.
  await dialog.getByRole('button', { name: 'How to install' }).click();
  const guide = host.page.getByRole('dialog', { name: 'Install VibeRooms Sync' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('no browser store account or fee');
  await expect(guide).toContainText('v0.4.2');
  await expect(guide).toContainText(/always downloads the latest version/i);
  await expect(guide.getByText('Load unpacked', { exact: true })).toBeVisible();
  await expect(guide.getByText('chrome://extensions', { exact: true })).toBeVisible();
  await expect(guide.getByText('edge://extensions', { exact: true })).toBeVisible();
  await expect(guide.getByRole('link', { name: 'Download ZIP' })).toBeVisible();
  await expect(guide.getByLabel('Watch night pairing code')).toBeVisible();

  await guide.getByRole('tab', { name: 'Firefox' }).click();
  await expect(guide.getByText(/Load Temporary Add-on/)).toBeVisible();
  await expect(guide.getByText('about:debugging#/runtime/this-firefox', { exact: true })).toBeVisible();
  await expect(guide.getByText(/addons\.mozilla\.org/)).toBeVisible();

  await guide.getByRole('button', { name: 'Back to pairing' }).click();
  await expect(host.page.getByRole('dialog', { name: 'Watch night' })).toBeVisible();
  await expect(
    host.page.getByRole('dialog', { name: 'Watch night' }).getByLabel('Watch night pairing code'),
  ).toBeVisible();
  await host.page.getByRole('dialog', { name: 'Watch night' }).getByRole('button', { name: 'Done' }).click();

  // Desktop-only feature: the entry point is hidden on phone-sized screens.
  await host.page.setViewportSize({ width: 390, height: 844 });
  await host.page.getByRole('button', { name: 'Room menu' }).click();
  const mobileMenu = host.page.getByRole('menu', { name: 'Room menu' });
  await expect(mobileMenu.getByRole('menuitem', { name: 'Copy room link' })).toBeVisible();
  await expect(mobileMenu.getByRole('menuitem', { name: 'Watch night' })).toHaveCount(0);
  await expect(host.page.getByRole('button', { name: 'Watch night' })).toHaveCount(0);

  await host.context.close();
});
