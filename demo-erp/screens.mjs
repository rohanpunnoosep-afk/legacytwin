import { lists } from './records.mjs'
import { style } from './style.mjs'

export const demoUser = 'CLERK'
export const demoPassword = 'demo74'
const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const mark = `<svg viewBox="0 0 112 90" aria-hidden="true"><defs>
<g id="box" stroke="#152f49" stroke-width="1.6" stroke-linejoin="round">
<path d="M1 12L24 1L47 12L24 23Z" fill="#ffe39a"/><path d="M1 12V33L24 45V23Z" fill="#e5a843"/>
<path d="M24 23V45L47 33V12Z" fill="#b87330"/><path d="M10 16L33 5L39 8L16 19V27L10 24Z" fill="#fff8d3" stroke-width="1"/>
<path d="M29 34L38 30M29 38L34 36"/></g></defs>
<use href="#box" x="6" y="39"/><use href="#box" x="58" y="39"/><use href="#box" x="32" y="6"/></svg>`
function frame(title, inside, signIn = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Northline Distribution</title><style>${style}</style></head><body>
<main class="raised ${signIn ? 'login' : 'work'}">
<header><i></i>Northline ERP &nbsp;–&nbsp; ${title}<span>v7.4</span></header>
${inside}
<footer><span>TRAINING / 01</span><span>${signIn ? 'Local connection' : 'CLERK · Inquiry only'}</span><span>USD</span></footer>
</main></body></html>`
}
export function login(error = false) {
  return frame(
    'Operator logon',
    `
    <div class="brand">${mark}<div><b>Northline</b>Distribution Management System</div></div>
    <form action="/login" method="post" class="credentials" autocomplete="off">
      <fieldset><legend>Operator logon</legend>
      <label>Operator ID<input name="user" required value="${demoUser}" maxlength="12"></label>
      <label>Password<input type="password" name="password" required value="${demoPassword}" maxlength="16"></label>
      </fieldset>
      ${error ? '<p role="alert">Sign-in failed. The test credentials have been restored.</p>' : ''}
      <div class="row"><div><strong>Demo only</strong> &nbsp; ${demoUser} / ${demoPassword}<br>Use the prefilled test account.</div>
      <button autofocus>Sign in</button></div>
    </form>`,
    true,
  )
}
function overview() {
  const levels = lists.inventory.rows
  const counts = new Map()
  for (const row of lists.orders.rows) counts.set(row.at(-1), (counts.get(row.at(-1)) || 0) + 1)
  return `<div class="report"><div class="brand">${mark}<div><b>Northline</b>Industrial Supply &nbsp; / &nbsp; Distribution center 01</div></div>
  <div class="overview"><fieldset><legend>Sales order register</legend>
  ${Array.from(counts, ([stage, count]) => `<div class="bar"><span>${stage}</span><div style="width:${(100 * count) / Math.max(...counts.values())}%"></div><b>${count}</b></div>`).join('')}
  </fieldset>
  <fieldset><legend>Stock inquiry · units on hand</legend>
  ${levels.map(([sku, name, n]) => `<div class="level ${n < 3 ? 'low' : ''}"><code>${sku}</code><span>${escape(name)}</span><b>${n}</b></div>`).join('')}
  </fieldset></div>
  <div class="note"><b>Training database</b> &nbsp; All records are fictional. For a full scan, leave this screen open and return to Relay to build the twin.</div></div>`
}
function register(key, params) {
  const { label, headers, rows } = lists[key]
  const query = (params.get('q') || '').trim().slice(0, 48)
  const found = rows.filter((row) => row.join(' ').toLowerCase().includes(query.toLowerCase()))
  const pages = Math.max(1, Math.ceil(found.length / 8))
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.get('page'), 10) || 1))
  const first = (page - 1) * 8
  const link = (n) => '?' + new URLSearchParams({ page: n, ...(query ? { q: query } : {}) }).toString()
  return `<form class="search" method="get"><label>Find <input type="search" name="q" maxlength="48" value="${escape(query)}"></label>
    <button>Search</button><a href="/${key}">Clear</a></form>
    <div class="sheet"><table aria-label="${label}"><thead><tr>${headers.map((h) => '<th>' + h + '</th>').join('')}</tr></thead>
    <tbody>${found
      .slice(first, first + 8)
      .map(
        (row) =>
          '<tr>' +
          row
            .map((cell, i) => {
              const warning = cell === 'Backorder' || cell === 0
              return `<td class="${typeof cell === 'number' || String(cell).startsWith('$') ? 'numeric' : ''} ${warning ? 'low' : ''}">${escape(cell)}</td>`
            })
            .join('') +
          '</tr>',
      )
      .join('')}</tbody></table>
    ${found.length ? '' : '<p>No matching records.</p>'}</div>
    <div class="row pager"><span>${found.length ? 'Records ' + (first + 1) + '–' + Math.min(first + 8, found.length) + ' of ' + found.length : '0 records'}</span>
    ${page > 1 ? `<a class="button" href="${escape(link(page - 1))}">Previous</a>` : ''}
    Page ${page} of ${pages}
    ${page < pages ? `<a class="button" href="${escape(link(page + 1))}">Next</a>` : ''}</div>`
}
export function workspace(url) {
  const key = url.pathname.slice(1)
  if (key && !Object.hasOwn(lists, key)) return
  const { label, code } = key ? lists[key] : { label: 'Control desk', code: 'SYS-001' }
  return frame(
    label,
    `
    <div class="row toolbar"><strong>Northline Industrial Supply</strong><form method="post" action="/logout"><button>Sign out</button></form></div>
    <div class="split"><nav><h2>Company 01</h2>
    ${Object.entries({ '': { label: 'Control desk' }, ...lists })
      .map(
        ([id, item]) =>
          `<a href="/${id}" ${key === id ? 'aria-current="page"' : ''}><i></i>${item.label}${item.rows ? ' <span>(' + item.rows.length + ')</span>' : ''}</a>`,
      )
      .join('')}</nav>
    <section><h1>${label}<code>${code}</code></h1>
    ${key ? register(key, url.searchParams) : overview()}</section></div>`,
  )
}
