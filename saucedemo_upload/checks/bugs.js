// Records what standard_user and problem_user actually see, with screenshots.
const { chromium, devices } = require('@playwright/test');
const fs = require('fs');

const setups = { desktop: { viewport: { width: 1280, height: 800 } }, phone: devices['Pixel 5'] };

async function run(browser, device, user) {
  const out = {};
  async function session(name, fn) {
    const context = await browser.newContext(setups[device]);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    try {
      await page.goto('https://www.saucedemo.com/');
      await page.fill('#user-name', user);
      await page.fill('#password', 'secret_sauce');
      await page.click('#login-button');
      await page.waitForSelector('.inventory_item');
      out[name] = await fn(page);
    } catch (e) {
      out[name] = { error: String(e).slice(0, 300) };
    }
    await page.screenshot({ path: `results/${device}-${user}-${name}.png` }).catch(() => {});
    await context.close();
  }
  const badge = async (p) =>
    (await p.locator('.shopping_cart_badge').count()) ? p.locator('.shopping_cart_badge').innerText() : '0';
  const names = (p) => p.locator('.inventory_item_name').allInnerTexts();

  await session('checkout', async (p) => {
    await p.click('[data-test="add-to-cart-sauce-labs-backpack"]');
    await p.click('.shopping_cart_link');
    await p.click('#checkout');
    await p.locator('#first-name').pressSequentially('Asha');
    await p.locator('#last-name').pressSequentially('Kumar');
    await p.locator('#postal-code').pressSequentially('500001');
    const first = await p.inputValue('#first-name');
    const last = await p.inputValue('#last-name');
    await p.click('#continue');
    const err = p.locator('[data-test="error"]');
    return { first, last, error: (await err.count()) ? await err.innerText() : '', url: p.url() };
  });

  await session('addtocart', async (p) => {
    const items = p.locator('.inventory_item');
    const failed = [];
    for (let i = 0; i < (await items.count()); i++) {
      const item = items.nth(i);
      await item.locator('button').click();
      if ((await item.locator('button').innerText()) !== 'Remove') {
        failed.push(await item.locator('.inventory_item_name').innerText());
      }
    }
    return { failed, count: await badge(p) };
  });

  await session('remove', async (p) => {
    await p.click('[data-test="add-to-cart-sauce-labs-backpack"]');
    const before = await badge(p);
    await p.click('[data-test="remove-sauce-labs-backpack"]');
    return { before, after: await badge(p) };
  });

  await session('sort', async (p) => {
    const before = await names(p);
    await p.selectOption('.product_sort_container', 'lohi');
    const after = await names(p);
    const prices = await p.locator('.inventory_item_price').allInnerTexts();
    return { before, after, prices };
  });

  await session('details', async (p) => {
    const list = await names(p);
    const opened = [];
    for (const name of list) {
      await p.locator('.inventory_item_name', { hasText: name }).first().click();
      await p.waitForSelector('.inventory_details_name');
      opened.push({ clicked: name, opened: await p.locator('.inventory_details_name').innerText() });
      await p.click('#back-to-products');
      await p.waitForSelector('.inventory_item');
    }
    await p.locator('.inventory_item_name', { hasText: list[0] }).first().click();
    await p.waitForSelector('.inventory_details_name');
    return opened;
  });

  return out;
}

(async () => {
  fs.mkdirSync('results', { recursive: true });
  const browser = await chromium.launch();
  const results = { browser: 'Chromium ' + browser.version() };
  for (const device of Object.keys(setups)) {
    for (const user of ['standard_user', 'problem_user']) {
      results[`${device}-${user}`] = await run(browser, device, user);
    }
  }
  await browser.close();
  fs.writeFileSync('results/results.json', JSON.stringify(results, null, 2));
})();
