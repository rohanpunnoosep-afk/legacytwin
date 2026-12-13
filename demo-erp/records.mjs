// Fixed source records make repeated discovery runs comparable. Sales uses item
// codes only, so the reader has to join Inventory to recover names and stock.
const stock = [
  ['NL-104', 'Bench vise, 4 in', 12, 89.5],
  ['NL-116', 'Tool cabinet', 4, 449],
  ['NL-208', 'Inspection lamp', 27, 39.95],
  ['NL-242', 'Cable reel', 0, 79],
  ['NL-310', 'Parts bin set', 18, 24.75],
  ['NL-365', 'Platform trolley', 2, 199],
  ['NL-404', 'Packing station', 5, 625],
  ['NL-520', 'Label printer', 9, 249],
]
const accounts = [
  ['C-001', 'Bayside Tool Co.', 'Portland', 'Net 30'],
  ['C-002', 'Alder & Finch', 'Tacoma', 'Net 15'],
  ['C-003', 'Hawthorn Works', 'Boise', 'Net 30'],
  ['C-004', 'Ridgeway Supply', 'Salem', 'Net 60'],
  ['C-005', 'Juniper Electric', 'Seattle', 'Net 30'],
  ['C-006', 'Cascade Mill', 'Spokane', 'Net 15'],
]
const price = (n) => '$' + n.toFixed(2)
const sales = [
  [0, 6, 'Open'],
  [1, 3, 'Backorder'],
  [2, 5, 'Picking'],
  [3, 2, 'Open'],
  [4, 7, 'Picking'],
  [1, 0, 'Open'],
  [5, 1, 'Packed'],
  [2, 4, 'Packed'],
  [3, 3, 'Backorder'],
  [4, 0, 'Picking'],
  [5, 6, 'Shipped'],
  [2, 7, 'Shipped'],
  [0, 4, 'Shipped'],
  [4, 2, 'Shipped'],
  [1, 5, 'Shipped'],
  [3, 1, 'Shipped'],
].map(([account, item, status], i) => [
  'NL-SO-' + (40816 - i),
  accounts[account][1],
  stock[item][0],
  1,
  price(stock[item][3]),
  status,
])
const shipped = sales.filter((row) => row.at(-1) === 'Shipped')
export const lists = {
  orders: {
    label: 'Sales orders',
    code: 'SO-100',
    headers: ['Order No.', 'Sold to', 'Item code', 'Qty', 'Unit price', 'Status'],
    rows: sales,
  },
  inventory: {
    label: 'Inventory',
    code: 'IC-200',
    headers: ['SKU', 'Description', 'On hand', 'Unit price'],
    rows: stock.map(([sku, name, units, usd]) => [sku, name, units, price(usd)]),
  },
  customers: {
    label: 'Customers',
    code: 'AR-310',
    headers: ['Acct.', 'Customer', 'City', 'Terms'],
    rows: accounts,
  },
  shipments: {
    label: 'Shipments',
    code: 'WH-420',
    headers: ['Tracking', 'Order No.', 'Carrier', 'Item code', 'Qty'],
    rows: shipped.map(([id, , sku], i) => [
      'TRK-' + (87401 - i),
      id,
      i % 2 ? 'Coast' : 'Summit',
      sku,
      1,
    ]),
  },
  invoices: {
    label: 'Invoices',
    code: 'AR-510',
    headers: ['Invoice', 'Order No.', 'Customer', 'Total', 'Status'],
    rows: shipped.map(([id, customer, , , usd], i) => [
      'INV-' + (8590 - i),
      id,
      customer,
      usd,
      i < 4 ? 'Due' : 'Paid',
    ]),
  },
}
