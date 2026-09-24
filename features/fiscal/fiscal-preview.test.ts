import { describe, expect, it } from "vitest";
import { buildFiscalPreviewSnapshot, fiscalPreviewHash } from "./fiscal-preview";

const billings=[
 {id:"b",billingNumber:"BM-02",status:"SENT",company:"Zigurate",billingUnit:"Obra B",assetCount:2,finalAmount:200,calculationHash:"b"},
 {id:"a",billingNumber:"BM-01",status:"READY",company:"Servicia",billingUnit:"Obra A",assetCount:3,finalAmount:300,calculationHash:"a"},
];
describe("prévia fiscal",()=>{it("consolida os BMs e tem hash estável",()=>{const snapshot=buildFiscalPreviewSnapshot(billings);expect(snapshot.billingCount).toBe(2);expect(snapshot.assetCount).toBe(5);expect(snapshot.finalAmount).toBe(500);expect(snapshot.billings[0].company).toBe("Servicia");expect(fiscalPreviewHash(snapshot)).toBe(fiscalPreviewHash(buildFiscalPreviewSnapshot([...billings].reverse())));});it("muda o hash quando o BM é recalculado",()=>{const before=fiscalPreviewHash(buildFiscalPreviewSnapshot(billings));const after=fiscalPreviewHash(buildFiscalPreviewSnapshot([{...billings[0],finalAmount:201},billings[1]]));expect(after).not.toBe(before);});it("congela o detalhamento dos ativos no hash",()=>{const asset={billingId:billings[0].id,hostname:"NOTE-01",serial:"S-1",employee:"Ana",patrimony:"CC 1 | Patrim. 2",model:"Modelo - Item 3",finalAmount:100};const before=fiscalPreviewHash(buildFiscalPreviewSnapshot(billings,[asset]));const after=fiscalPreviewHash(buildFiscalPreviewSnapshot(billings,[{...asset,employee:"Bruno"}]));expect(after).not.toBe(before);});});
