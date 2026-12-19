import { chromium, type Frame } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fixture } from './support/sessionFixture';
import { INITIAL_LANDING_CMS_CONFIG } from '../../src/data/initialLandingCmsData';
// Landing Page CMS: the live preview follows every change (background photo, brightness, pasted
// links), lays the page out at the chosen device width and fits the panel; the media library can
// add a photo by URL, edit and save it, and use it as the background. Draft saves reach the API.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const red = readFileSync('/tmp/printcheck/red.png');
const blue = readFileSync('/tmp/printcheck/blue.png');
const RED = 'https://img.test/red.png';
const BLUE = 'https://img.test/blue.png';

let draft: any = { ...INITIAL_LANDING_CMS_CONFIG, interfaceBackground: { ...INITIAL_LANDING_CMS_CONFIG.interfaceBackground, imageUrl: RED, enabled: true } };
const draftPuts: any[] = [];
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 950 } });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f;');
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
await fixture(page, 'admin', { records: [] });
await context.route('https://img.test/**', r => r.fulfill({ contentType: 'image/png', body: r.request().url().includes('blue') ? blue : red }));
await page.route(/\/api\/(admin\/)?landing-cms\/(draft|published)$/, async r => {
  if (r.request().method() === 'PUT') {
    const body = r.request().postDataJSON(); draftPuts.push(body); draft = body;
    return r.fulfill({ json: { success: true, config: body } });
  }
  return r.fulfill({ json: { success: true, config: draft } });
});

await page.goto(base + '/landing_settings'); await page.waitForTimeout(4000);
await page.getByLabel('Landing page section').selectOption('background');
const iframe = page.locator('[data-testid="landing-live-preview"] iframe');
await iframe.waitFor();
const frame = async (): Promise<Frame> => (await iframe.elementHandle())!.contentFrame() as Promise<Frame>;
const bgState = async () => (await frame()).evaluate(() => {
  const root = document.querySelector('.landing-redesign') as HTMLElement | null;
  const layer = root?.querySelector(':scope > .pointer-events-none') as HTMLElement | null;
  const style = layer ? getComputedStyle(layer) : null;
  return { has: root?.dataset.hasBackground, image: style?.backgroundImage || '', filter: style?.filter || '', opacity: style?.opacity, width: window.innerWidth, content: (root?.querySelector(':scope > .relative') as HTMLElement | null) ? getComputedStyle(root!.querySelector(':scope > .relative')!).backgroundColor : '' };
});
await page.waitForFunction(() => !document.body.innerText.includes('Loading preview…'), null, { timeout: 15000 });
await page.waitForTimeout(800);
let st = await bgState();
console.log('preview shows saved background:', st.has, st.image.includes('red.png'), '| layer opacity:', st.opacity, '| content bg:', st.content, '| frame width:', st.width);

// brightness slider → preview filter
const brightness = page.locator('input[type="range"]').first();
await brightness.fill('150'); await page.waitForTimeout(500);
st = await bgState();
console.log('brightness in preview:', st.filter);
await iframe.screenshot({ path: `${out}/cms-preview-frame.png` });

// paste URL in background tab
await page.getByRole('button', { name: 'Paste URL' }).click();
await page.getByLabel('Background image URL').fill(BLUE);
await page.getByRole('button', { name: 'Apply' }).click();
await page.waitForTimeout(600);
st = await bgState();
console.log('pasted background in preview:', st.image.includes('blue.png'));
await page.getByLabel('Show background on website').uncheck(); await page.waitForTimeout(500);
console.log('turned off → preview:', (await bgState()).has);
await page.getByLabel('Show background on website').check(); await page.waitForTimeout(500);
console.log('turned on → preview:', (await bgState()).has);
await page.screenshot({ path: `${out}/cms-background.png` });

// devices: preview lays out at device width and fits the panel
for (const [mode, title] of [['tablet', /Tablet View/], ['mobile', /Mobile View/], ['desktop', /Desktop View/]] as const) {
  await page.getByTitle(title).last().click(); await page.waitForTimeout(1500);
  const box = await page.locator('[data-testid="landing-live-preview"]').boundingBox();
  const frameBox = await iframe.boundingBox();
  const inner = (await bgState()).width;
  const overflow = await (await frame()).evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(`${mode}: frame layout width ${inner}px, shown ${Math.round(frameBox!.width)}px in panel ${Math.round(box!.width)}px, fits: ${frameBox!.width <= box!.width + 1}, horizontal overflow inside page: ${overflow}`);
  if (mode === 'mobile') await page.screenshot({ path: `${out}/cms-mobile.png` });
}

// media library: paste URL, edit + save, set as background
await page.getByLabel('Landing page section').selectOption('media_library'); await page.waitForTimeout(500);
await page.getByRole('button', { name: 'Paste URL' }).click();
await page.getByLabel('Image URL').fill(RED);
await page.getByLabel('Photo name').fill('Municipal hall');
await page.getByLabel('Photo category').selectOption('Backgrounds');
await page.getByRole('button', { name: 'Add to library' }).click(); await page.waitForTimeout(800);
console.log('added from link:', await page.getByText('Municipal hall').count() > 0, '| size from image:', await page.getByText('64x48').count() > 0);
await page.getByRole('button', { name: 'Edit Municipal hall' }).click();
await page.getByLabel('Edit photo name').fill('Municipal hall (blue)');
await page.getByLabel('Edit photo URL').fill('not a link');
await page.getByRole('button', { name: 'Save changes' }).click();
console.log('bad link refused:', await page.getByText(/must start with https/).count() > 0);
await page.getByLabel('Edit photo URL').fill(BLUE + '?v=2');
await page.getByRole('button', { name: 'Save changes' }).click(); await page.waitForTimeout(400);
console.log('edit saved:', await page.getByText('Municipal hall (blue)').count() > 0);
const card = page.locator('[data-testid="media-grid"] > div', { hasText: 'Municipal hall (blue)' });
await card.getByRole('button', { name: 'Set as Background' }).click(); await page.waitForTimeout(700);
st = await bgState();
console.log('media used as background in preview:', st.image.includes('blue.png?v=2'), '| card says:', await card.getByRole('button', { name: /Background ✓/ }).count() > 0);
console.log('category dropdown:', await page.getByLabel('Media category filter').count(), '| card buttons inside card:',
  await card.evaluate(el => [...el.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); const c = el.getBoundingClientRect(); return r.right <= c.right + 1 && r.left >= c.left - 1; })));
await page.screenshot({ path: `${out}/cms-media.png` });

// delete with confirmation
await card.getByRole('button', { name: /^Delete Municipal hall/ }).click();
await card.getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForTimeout(400);
console.log('deleted after confirm:', await page.getByText('Municipal hall (blue)').count() === 0);

// autosave reached the API
await page.waitForTimeout(1600);
console.log('draft saves:', draftPuts.length, '| last background:', draftPuts.at(-1)?.interfaceBackground?.imageUrl, '| status:', await page.getByTestId('cms-save-state').innerText());
await page.getByRole('button', { name: /^Save$/ }).first().click(); await page.waitForTimeout(600);
console.log('manual save ok, toast:', await page.getByText(/Draft saved/).count() > 0);
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 3));
await browser.close();
