import {describe,expect,it} from "vitest";
import {adjustmentEffect,applyFinancialAdjustment} from "./adjustments";
describe("ajustes financeiros",()=>{
 it("soma débitos e danos",()=>{expect(adjustmentEffect("DEBIT",50,2)).toBe(100);expect(applyFinancialAdjustment(199,"DAMAGE",40)).toBe(239)});
 it("subtrai crédito sem total negativo",()=>{expect(adjustmentEffect("CREDIT",20)).toBe(-20);expect(applyFinancialAdjustment(10,"CREDIT",20)).toBe(0)});
 it("substitui o valor recorrente",()=>{expect(applyFinancialAdjustment(199,"REPLACEMENT",75)).toBe(75)});
 it("rejeita quantidade inválida",()=>{expect(()=>adjustmentEffect("DEBIT",10,0)).toThrow()});
});
