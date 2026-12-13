# SAP S/4HANA purchase order API (paraphrased from the public API shape)

The service API_PURCHASEORDER_PROCESS_SRV is an OData v2 API.

## Entity sets

- A_PurchaseOrder is the purchase order header. Key: PurchaseOrder. Fields include Supplier, CompanyCode, PurchasingOrganization, PurchasingGroup, DocumentCurrency, NetAmount, CreationDate, ReleaseStatus.
- A_PurchaseOrderItem holds the line items of a purchase order. Keys: PurchaseOrder and PurchaseOrderItem. Fields include Material, OrderQuantity, NetPriceAmount, Plant.

## OData protocol

- OData collection responses wrap rows in d.results, and a single entity comes back in d.
- Queries support $filter, $top, $skip and $select.
- Errors use an error envelope with a code and a message value.
