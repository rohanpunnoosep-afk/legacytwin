# Founder notes: our procurement flow (all names and numbers are made up)

We run purchasing on an SAP-style ERP. Nobody outside the finance team may touch it.

- Every vendor has a supplier record. Purchasing staff pick the supplier from the supplier master before raising an order.
- A purchase order has a header and one or more line items.
- Any purchase order over $10,000 needs manager approval before it can be released.
- We never create purchase orders for a blocked supplier.
- The warehouse books a goods receipt when the delivery arrives.
- Invoices go through a three-way match against the PO and the goods receipt, with a 2% tolerance.
- A blocked invoice is never paid until someone clears it.
- Finance does a payment run every Friday.
- The system gets slow and flaky at month end, and calls sometimes time out.
