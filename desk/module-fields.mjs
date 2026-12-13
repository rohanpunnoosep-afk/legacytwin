export const localColumns = {
  cases: ['case', 'status', 'customer', 'product', 'order_id', 'sku', 'opened', 'owner', 'reason'],
  orders: ['order_id', 'customer', 'product', 'sku', 'price'],
  inventory: ['sku', 'product', 'on_hand', 'reserved', 'available'],
  activity: ['date', 'record', 'action', 'operator', 'detail'],
}

export function ledgerSources(state) {
  const money = (n) =>
    (n / 100).toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: n % 100 ? 2 : 0,
    })
  const date = (n) =>
    new Date(n).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      ...(new Date(n).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    })
  const when = (n) =>
    date(n) + ' · ' + new Date(n).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const status = (s) => (s === 'In transit' ? 'Return due' : s)
  return [
    {
      id: 'cases',
      label: 'Replacements',
      columns: localColumns.cases,
      rows: state.cases.map((c) => ({
        case: 'RMA-' + c.num,
        status: status(c.state),
        customer: c.customer,
        product: c.name,
        order_id: c.ref,
        sku: c.sku,
        opened: date(c.created),
        owner: c.owner,
        reason: c.reason,
      })),
    },
    {
      id: 'orders',
      label: 'Orders',
      columns: localColumns.orders,
      rows: state.orders.map((o) => ({
        order_id: o.ref,
        customer: o.customer,
        product: o.name,
        sku: o.sku,
        price: money(o.cents),
      })),
    },
    {
      id: 'inventory',
      label: 'Inventory',
      columns: localColumns.inventory,
      rows: state.products.map((p) => ({
        sku: p.sku,
        product: p.name,
        on_hand: String(p.stock),
        reserved: String(p.stock - p.free),
        available: String(p.free),
      })),
    },
    {
      id: 'activity',
      label: 'Activity',
      columns: localColumns.activity,
      rows: state.events.map((e) => ({
        date: when(e.at),
        record: e.subject,
        action: e.action,
        operator: e.actor,
        detail: e.detail,
      })),
    },
  ]
}
