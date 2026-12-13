// Only controlled vocabulary crosses the model boundary. URLs, row values,
// customer names, credentials and HTML are never part of the model input.
const words = new Set(
  (
    'order orders sales so number no id reference ref line item product name title sku code part article material ' +
    'customer client buyer company account sold to contact unit net price rate usd amount each cost total quantity qty available stock on hand inventory ' +
    'balance count location warehouse status state stage fulfillment shipping shipment tracking carrier currency description identifier ' +
    'eur gbp cad aud jpy mxn cny inr brl chf purchase date created updated invoiced return invoice supplier vendor serial document external itemcode style goods uom per ' +
    'pedido numero cliente producto precio unitario existencia cantidad disponible nombre codigo articulo estado moneda'
  ).split(' '),
)

export const fields = [
  'order_id',
  'sku',
  'product',
  'customer',
  'unit_price',
  'stock',
  'status',
  'quantity',
  'currency',
  'warehouse',
  'tracking',
  'invoice',
  'ignore',
]
const aliases = {
  order_id: [
    'order id',
    'order',
    'order number',
    'order no',
    'sales order',
    'sales order number',
    'so number',
    'order ref',
    'order reference',
    'pedido',
    'numero pedido',
  ],
  sku: ['sku', 'item code', 'product code', 'item id', 'material', 'part number', 'codigo articulo'],
  product: [
    'product',
    'product name',
    'item',
    'item name',
    'description',
    'article',
    'producto',
    'nombre producto',
  ],
  customer: ['customer', 'customer name', 'client', 'buyer', 'sold to', 'cliente', 'company'],
  unit_price: ['unit price', 'unit price usd', 'price', 'price usd', 'rate', 'precio unitario'],
  stock: [
    'on hand',
    'qty on hand',
    'quantity on hand',
    'stock',
    'inventory',
    'stock on hand',
    'existencia',
  ],
  status: ['status', 'state', 'stage', 'order status', 'estado'],
  quantity: ['quantity', 'qty', 'cantidad'],
  currency: ['currency', 'moneda'],
  // Order summaries are useful in snapshots but cannot supply line prices.
  order_total: ['order total'],
  order_date: ['order date'],
  reference: ['ref', 'reference'],
  warehouse: ['warehouse', 'location'],
  tracking: ['tracking', 'tracking number'],
  invoice: ['invoice', 'invoice number', 'invoice id'],
}
export function heading(label) {
  const clean = label
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/#/g, ' number ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  const tokens = clean.split(' ')
  return tokens.length <= 6 && tokens.every((w) => words.has(w)) ? clean : ''
}

export const sections = [
  'Orders',
  'Inventory',
  'Products',
  'Customers',
  'Returns',
  'Shipments',
  'Invoices',
]
const menus = [
  /^(?:sales |customer |all |open )?orders$|^pedidos$/,
  /^(inventory|stock|stock levels|inventory levels|inventory overview|inventario)$/,
  /^(products|items|product catalog|products and services|articulos|productos)$/,
  /^(customers|clients|accounts|clientes)$/,
  /^(returns|rmas|replacements|devoluciones)$/,
  /^(shipments|deliveries|shipping|envios)$/,
  /^(invoices|sales invoices|facturas)$/,
]
export function section(label) {
  const normalized = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[\d()]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return sections[menus.findIndex((re) => re.test(normalized))]
}
const hazardous =
  /(^|[^a-z])(delete|del|destroy|remove|void|post|send|save|reset|logout|signout|sign-out|approve|cancel|pay|update|create|new|edit|confirm|submit|execute|run|process|close|openfile|download|export|import|print|token|password|secret|key|session|login|auth|callback|action|write|unsubscribe|revoke|disable|enable|add)([^a-z]|$)/i
export function safeLink(candidate, origin) {
  try {
    const u = new URL(candidate, origin)
    if (u.origin !== origin || u.username || u.password || u.href.length > 480) return
    const path = decodeURIComponent(u.pathname + u.search + u.hash)
    if (hazardous.test(path) || /%|\\|[<>]/.test(path)) return
    if (
      [...u.searchParams.keys()].some(
        (k) => !/^(page|offset|limit|view|module|tab|sort|list|model|menu_id|pageSize)$/i.test(k),
      )
    )
      return
    return u.href
  } catch {
    return
  }
}

function mapped(header, guess) {
  if (!header) return 'ignore'
  if (/\b(eur|gbp|cad|aud|jpy|mxn|cny|inr|brl|chf)\b/.test(header)) return 'ignore'
  const local = Object.keys(aliases).find((k) => aliases[k].includes(header))
  if (local) return local
  if (!fields.includes(guess) || /total|cost|amount|available|balance/.test(header)) return 'ignore'
  return guess
}
function money(v) {
  const clean = v
    ?.trim()
    .replace(/^USD\s*/i, '')
    .replace(/^\$\s*/, '')
    .replace(/\s*USD$/i, '')
  if (!/^(?:\d{1,7}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(clean)) return
  return clean.replaceAll(',', '')
}
const numeric = (v) => /^\d{1,6}$/.test(v) && Number(v) <= 100000
export function assemble(sources, mappings = []) {
  const tables = [],
    warnings = new Set(),
    stock = new Map(),
    names = new Map(),
    customers = new Set(),
    states = new Map(),
    orders = [],
    counts = new Map()
  function merge(map, key, value) {
    if (key && value) map.set(key, map.has(key) && map.get(key) !== value ? null : value)
  }
  for (const [i, source] of sources.entries()) {
    const columns = source.headers.map((h, j) => mapped(h, mappings[i]?.[j]))
    const keys = columns.filter((k) => k !== 'ignore')
    if (!keys.length) continue
    if (new Set(keys).size !== keys.length) {
      warnings.add(source.name + ' has ambiguous columns and was skipped.')
      continue
    }
    const records = []
    for (const row of source.rows) {
      if (row.length !== columns.length) {
        warnings.add('Skipped an irregular table row.')
        continue
      }
      const record = {}
      columns.forEach((k, j) => {
        if (k !== 'ignore') record[k] = row[j].trim()
      })
      if (!Object.values(record).some(Boolean)) continue
      records.push(record)
      const sku = record.sku?.toUpperCase()
      if (record.customer) customers.add(record.customer)
      if (record.status) states.set(record.status, (states.get(record.status) || 0) + 1)
      merge(names, sku, record.product)
      if (sku && record.stock) {
        if (record.warehouse || !numeric(record.stock)) stock.set(sku, null)
        else merge(stock, sku, record.stock)
      }
      if (record.order_id && ['Orders', 'Current page'].includes(source.name)) {
        orders.push(record)
        counts.set(record.order_id, (counts.get(record.order_id) || 0) + 1)
      }
    }
    tables.push({ name: source.name, columns: keys, records })
  }
  const rows = []
  for (const r of orders) {
    const sku = r.sku?.toUpperCase(),
      price = money(r.unit_price),
      product = r.product || names.get(sku)
    if (counts.get(r.order_id) > 1) {
      warnings.add('Repeated order IDs need a unique ID per line.')
      continue
    }
    if (!price && r.order_total && !r.unit_price) {
      warnings.add('Order totals are for review only. Import requires item details and unit prices.')
      continue
    }
    if (
      (r.quantity && Number(r.quantity) !== 1) ||
      (r.currency && r.currency.toUpperCase() !== 'USD') ||
      !price
    ) {
      warnings.add('Only single-unit orders with a supported USD unit price can be imported.')
      continue
    }
    if (!sku || !product || !r.customer || names.get(sku) === null) {
      warnings.add('Some orders lack a unique product, SKU or customer.')
      continue
    }
    rows.push({
      order_id: r.order_id,
      sku,
      product,
      customer: r.customer,
      unit_price: price,
      stock: stock.get(sku) ?? '',
    })
  }
  if (rows.some((r) => r.stock === ''))
    warnings.add(
      'Unknown or ambiguous stock starts at zero for new products. Existing stock is unchanged.',
    )
  const links = new Map()
  for (const order of orders) {
    const sku = order.sku?.toUpperCase()
    if (!sku) continue
    const item = links.get(sku) ?? {
      sku,
      product: names.get(sku) || '—',
      orders: 0,
      customers: new Set(),
      stock: stock.get(sku) ?? '—',
    }
    item.orders++
    if (order.customer) item.customers.add(order.customer)
    links.set(sku, item)
  }
  const relationships = [...links.values()].map((item) => ({
    ...item,
    orders: String(item.orders),
    customers: String(item.customers.size),
  }))
  return {
    tables,
    rows,
    relationships,
    warnings: [...warnings],
    customers: customers.size,
    products: new Set([
      ...stock.keys(),
      ...names.keys(),
      ...orders.map((r) => r.sku?.toUpperCase()).filter(Boolean),
    ]).size,
    stages: [...states].map(([name, count]) => ({ name, count })),
    orderCount: orders.length,
  }
}
