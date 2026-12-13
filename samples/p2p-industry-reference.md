# Procure-to-pay: general ERP architecture

1. Supplier master: one supplier record per vendor, with payment terms and a block indicator.
2. Purchase order: a header plus line items, sent to the supplier once released.
3. Approval: orders above a configured limit are held until an approver signs off.
4. Goods receipt: records the quantity that actually arrived.
5. Invoice verification: a three-way match compares invoice, purchase order and goods receipt.
6. Payment run: a scheduled batch pays the cleared invoices.

Integrations should expect rate limits (HTTP 429) and short outages (HTTP 503).
