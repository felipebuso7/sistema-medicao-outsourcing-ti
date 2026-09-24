import { describe, expect, it } from "vitest";
import { buildFiscalPreviewSnapshot, fiscalPreviewHash } from "./fiscal-preview";

const billings=[
 {id:"b",billingNumber:"BM-02",status:"SENT",company:"Zigurate",billingUnit:"Obra B",assetCount:2,finalAmount:200,calculationHash:"b"},
 {id:"a",billingNumber:"BM-01",status:"READY",company:"Servicia",billingUnit:"Obra A",assetCount:3,finalAmount:300,calculationHash:"a"},
];
describe("prévia fiscal",()=>{it("consolida os BMs e tem hash estável",()=>{const snapshot=buildFiscalPreviewSnapshot(billings);expect(snapshot.billingCount).toBe(2);expect(snapshot.assetCount).toBe(5);expect(snapshot.finalAmount).toBe(500);expect(snapshot.billings[0].company).toBe("Servicia");expect(fiscalPreviewHash(snapshot)).toBe(fiscalPreviewHash(buildFiscalPreviewSnapshot([...billings].reverse())));});it("muda o hash quando o BM é recalculado",()=>{const before=fiscalPreviewHash(buildFiscalPreviewSnapshot(billings));const after=fiscalPreviewHash(buildFiscalPreviewSnapshot([{...billings[0],finalAmount:201},billings[1]]));expect(after).not.toBe(before);});});
