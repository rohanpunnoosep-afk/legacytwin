// The original demo: metadata only. It runs on lib/twin, with sources loaded from samples/.
import type { Template } from "../types";
import { entity } from "./shared";

export const sapP2p: Template = {
  id: "sap-p2p",
  name: "SAP S/4HANA procure-to-pay",
  industry: "Enterprise ERP",
  looksLike: "SAP S/4HANA purchase order OData API (API_PURCHASEORDER_PROCESS_SRV)",
  protocol: "OData v2-style JSON",
  summary:
    "SAP procure-to-pay from supplier to payment, with purchase order approval, three-way match and blocked suppliers. The original LegacyTwin demo, for builders of procurement agents that must be tested without touching the real ERP.",
  engine: "p2p",
  entities: [
    entity("A_Supplier", "Suppliers", "Supplier master.", "Supplier* SupplierName Country IsBlocked!"),
    entity("A_PurchaseOrder", "Purchase orders", "PO headers.", "PurchaseOrder* Supplier>A_Supplier PurchaseOrderDate@ DocumentCurrency NetAmount# ReleaseStatus"),
    entity("A_PurchaseOrderItem", "PO items", "PO lines.", "PurchaseOrderItem* PurchaseOrder>A_PurchaseOrder Material OrderQuantity# NetPriceAmount#"),
    entity("A_GoodsReceipt", "Goods receipts", "Deliveries.", "MaterialDocument* PurchaseOrder>A_PurchaseOrder QuantityReceived# PostingDate@"),
    entity("A_SupplierInvoice", "Supplier invoices", "Invoices.", "SupplierInvoice* PurchaseOrder>A_PurchaseOrder Supplier>A_Supplier InvoiceAmount# Status"),
    entity("A_Payment", "Payments", "Payments of invoices.", "Payment* SupplierInvoice>A_SupplierInvoice Amount# PaymentDate@"),
  ],
  rules: [],
  seed: {},
  cards: [],
  questions: [],
  scenarios: [],
  sampleSources: [],
};
