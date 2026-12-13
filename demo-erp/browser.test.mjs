import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { openStore } from '../desk/store.mjs'
import { createLab } from '../desk/tasks.mjs'
import { erpConnector } from '../desk/erp.mjs'
import { explore } from '../desk/erp-browser.mjs'
import { assemble } from '../desk/twin.mjs'
import { lists } from './records.mjs'

test('legacy sales inquiries skip layout tables, header controls and pagination', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true, headless: true })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const origin = 'https://inquiry.example'
  const headers = ['Order #', 'Ref', 'Customer', 'Order Date', 'Order Total', 'Currency', '']
  await page.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `
        <table><tr><td>
          ${'<table><tr><td>Menu</td></tr></table>'.repeat(8)}
          <table>
            <tr>${headers.map((h) => '<td class="tableheader"><button>' + h + '</button></td>').join('')}</tr>
            <tr><td>87</td><td>auto</td><td>Studio</td><td>12/08/2026</td>
              <td>1,140.00</td><td>USD</td><td><input type="checkbox"></td></tr>
            <tr class="navibar"><td colspan="7"><table><tr><td>Next</td></tr></table></td></tr>
          </table>
        </td></tr></table>`,
    }),
  )
  await page.goto(origin)
  const source = await explore(page.context(), origin, async () => [], new AbortController().signal, () => {})
  assert.equal(source.tables.length, 1)
  assert.deepEqual(source.tables[0].rows, [['87', 'auto', 'Studio', '12/08/2026', '1,140.00', 'USD', '']])
  const snapshot = assemble(source.tables)
  assert.equal(snapshot.orderCount, 1)
  assert.equal(snapshot.tables[0].records[0].order_total, '1,140.00')
  assert.equal(snapshot.rows.length, 0)
})

test(
  'a demo login discovers the complete linked ERP through Chrome and leaves company data untouched',
  { timeout: 45000 },
  async (t) => {
    const db = openStore()
    db.setup('Test company', 'Reviewer', 'example passphrase')
    const saved = { id: 'real-snapshot', rows: [] }
    db.saveTwin(saved)
    const revision = db.state().revision
    const lab = createLab({ memory: true })
    let page, browser
    const connector = erpConnector({
      db,
      team: lab.team,
      launch: async (url) => {
        browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true, headless: true })
        const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false })
        page = await context.newPage()
        page.setDefaultTimeout(5000)
        await page.goto(url.href)
        return { browser, context }
      },
    })
    const send = (action, args = {}) =>
      connector.handle({ action, ...args }, 'tester', Date.now() + 60000)
    t.after(async () => {
      await connector.disconnect('tester')
      await browser?.close()
      await lab.close()
      db.close()
    })
    async function scan() {
      await send('scan', { confirm: true, ai: false })
      for (let i = 0; i < 400; i++) {
        const status = await send('status')
        if (status.phase !== 'scanning') return status
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      assert.fail('Scan timed out')
    }
    const { origin, demo, twin } = await send('demo', { url: 'https://ignored.invalid' })
    assert.equal(demo, true)
    assert.equal(twin, undefined)
    assert.equal(new URL(origin).hostname, '127.0.0.1')
    await page.goto(origin + '/orders')
    assert.equal(page.url(), origin + '/')
    assert.match((await scan()).error, /sign-in/)
    const signIn = page.getByRole('button', { name: 'Sign in' })
    await page.locator('[name=password]').fill('wrong')
    await signIn.click()
    await page.getByRole('alert').waitFor()
    await signIn.click()
    await page.getByRole('heading', { name: /Control desk/ }).waitFor()
    const result = await scan()
    assert.equal(result.phase, 'ready', result.error)
    const snapshot = result.twin
    assert.deepEqual(snapshot.warnings, [])
    assert.deepEqual(
      [snapshot.pages, snapshot.orderCount, snapshot.products, snapshot.customers],
      [7, 16, 8, 6],
    )
    assert.deepEqual(
      snapshot.tables.map((t) => [t.name, t.records.length]),
      [
        ['Orders', 8],
        ['Orders', 8],
        ['Inventory', 8],
        ['Customers', 6],
        ['Shipments', 6],
        ['Invoices', 6],
      ],
    )
    const orders = lists.orders.rows
    const expected = orders.map(([order_id, customer, sku, , price]) => {
      const [, product, stock] = lists.inventory.rows.find((row) => row[0] === sku)
      return { order_id, customer, sku, product, stock: String(stock), unit_price: price.slice(1) }
    })
    assert.deepEqual(snapshot.rows, expected)
    assert.equal(snapshot.relationships.length, 8)
    for (const key of ['shipments', 'invoices']) {
      const table = snapshot.tables.find((t) => t.name === lists[key].label)
      assert.deepEqual(
        table.records.map((r) => [r.tracking || r.invoice, r.order_id]),
        lists[key].rows.map((row) => row.slice(0, 2)),
      )
    }
    await assert.rejects(
      send('import', { id: snapshot.id, confirm: true, previewRevision: revision }),
      /preview only/,
    )
    assert.deepEqual(db.get('erpTwin'), saved)
    assert.equal(db.state().revision, revision)
    await page.getByRole('link', { name: /Sales orders/ }).click()
    await page.getByRole('link', { name: 'Next' }).click()
    assert.equal(await page.locator('td').first().innerText(), orders[8][0])
    await page.getByRole('searchbox').fill('Backorder')
    await page.getByRole('button', { name: 'Search' }).click()
    assert.equal(await page.locator('tbody tr').count(), 2)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.goto(origin + '/inventory')
    await signIn.waitFor()
    const closed = await send('disconnect')
    assert.deepEqual(closed.twin, saved)
    await assert.rejects(fetch(origin))
  },
)
