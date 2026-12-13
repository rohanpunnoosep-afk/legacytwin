import type { ChecklistItem } from "./types";

// Fixed procure-to-pay checklist the input layer covers and the builder scores fidelity against.
export const CHECKLIST: ChecklistItem[] = [
  { id: "p2p.supplier", label: "Supplier master data", weight: 1 },
  { id: "p2p.po", label: "Purchase order header and items", weight: 2 },
  { id: "p2p.po.approval", label: "PO approval rule", weight: 2 },
  { id: "p2p.gr", label: "Goods receipt", weight: 1 },
  { id: "p2p.invoice.match", label: "Invoice three-way match", weight: 2 },
  { id: "p2p.payment", label: "Payment run", weight: 1 },
  { id: "p2p.protocol", label: "OData API protocol", weight: 1 },
  { id: "p2p.faults", label: "Errors and fault behavior", weight: 1 },
];
