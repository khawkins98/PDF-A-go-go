import { expect, test } from '@playwright/test';

const sourceOrder = [
  'River survey', 'Upper reach', 'Lower reach', 'Rain fills the channel.',
  'Tides shape the banks.', 'Alder roots hold the soil.', 'Reeds shelter small fish.',
];

for (const tagged of [true, false]) {
  const fixture = tagged ? 'tagged' : 'untagged';
  test(`${fixture} river survey exposes each passage once in its reading order`, async ({ page }) => {
    await page.goto(`/tests/${fixture}-headings.html`);
    const layer = page.locator('.pdfagogo-text-layer');
    await expect(layer.locator('span')).toHaveCount(7);
    await expect(layer.getByRole('heading')).toHaveCount(tagged ? 3 : 0);
    if (tagged) {
      await expect(layer.getByRole('heading', { name: 'River survey', level: 1 })).toHaveCount(1);
      await expect(layer.getByRole('heading', { level: 2 })).toHaveText(['Upper reach', 'Lower reach']);
      const lower = layer.getByRole('heading', { name: 'Lower reach' });
      expect(await lower.boundingBox()).toEqual(await lower.locator('span').boundingBox());
    }

    // Chromium's native AX tree distinguishes headings from their text leaves.
    const cdp = await page.context().newCDPSession(page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const text = nodes.filter(node => node.role?.value === 'StaticText')
      .map(node => node.name?.value).filter(name => sourceOrder.includes(name));
    expect(text).toEqual(tagged ? [0, 1, 3, 5, 2, 4, 6].map(i => sourceOrder[i]) : sourceOrder);
    if (tagged) {
      expect(await layer.ariaSnapshot()).toBe(`- heading "River survey" [level=1]
- heading "Upper reach" [level=2]
- paragraph: Rain fills the channel.
- paragraph: Alder roots hold the soil.
- heading "Lower reach" [level=2]
- paragraph: Tides shape the banks.
- paragraph: Reeds shelter small fish.`);
    }
  });
}
