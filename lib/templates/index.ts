// The template library. Order matters: the hero comes first.
import { epicEhr } from "./catalog/epic-ehr";
import { frontaccounting } from "./catalog/frontaccounting";
import { sapP2p } from "./catalog/sap-p2p";
import type { Template } from "./types";

// Live templates. core-banking, insurance-claims and wms-edi are written and pass their tests (catalog/),
// parked until we want them in the library: add them back here to ship them.
export const TEMPLATES: Template[] = [frontaccounting, sapP2p, epicEhr];

export const getTemplate = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id);
