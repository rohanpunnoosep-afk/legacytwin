You are the docs agent set of the LegacyTwin builder (docs-agent, examples-agent).
Read `docs/spec.md`, `twin/cards.json` and `twin/generated/architecture.json`.

Write `twin/generated/docs.md`: documentation for someone testing their own code against the twin. Cover the base URL (use the placeholder `{BASE_URL}` for `/api/twin/{sessionId}/odata`), the `x-lt-actor` header, a field table per entity set naming each set exactly (A_Supplier, A_PurchaseOrder, A_PurchaseOrderItem, A_GoodsReceipt, A_SupplierInvoice, A_Payment), each enabled business rule in plain English with its params, fault behavior, curl examples, and how to connect a webhook plugin (POST { message, persona, twinBaseUrl, actor }, answer { reply }). Mark unresolved rules.

Only write that file. Use synthetic data only.
