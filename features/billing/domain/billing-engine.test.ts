import {describe,expect,it} from "vitest";
import {calculateAssetCharge,roundHalfUpRatio,type AssetChargeInput} from "./billing-engine";
const base:AssetChargeInput={asset:{id:"a",enabled:true,deliveredAt:"2026-08-01"},period:{startDate:"2026-08-01",endDate:"2026-08-31"},pricingRule:{id:"p",billingEnabled:true,monthlyPriceCents:19900},adjustments:[]};
describe("BillingEngine",()=>{
 it("cobra mês integral no primeiro dia e antes do período",()=>{expect(calculateAssetCharge(base)?.finalAmountCents).toBe(19900);expect(calculateAssetCharge({...base,asset:{...base.asset,deliveredAt:"2026-07-10"}})?.billableDays).toBe(31)});
 it("calcula 6 dias em agosto com half-up",()=>{const r=calculateAssetCharge({...base,asset:{...base.asset,deliveredAt:"2026-08-26"}});expect(r).toMatchObject({billableDays:6,totalDaysInPeriod:31,proportionalBaseAmountCents:3852})});
 it.each([["2026-04-01","2026-04-30",30],["2026-02-01","2026-02-28",28],["2028-02-01","2028-02-29",29]])("reconhece calendário %s",(start,end,days)=>{expect(calculateAssetCharge({...base,period:{startDate:start,endDate:end},asset:{...base.asset,deliveredAt:start}})?.totalDaysInPeriod).toBe(days)});
 it("cobra um dia no último dia",()=>{expect(calculateAssetCharge({...base,asset:{...base.asset,deliveredAt:"2026-08-31"}})?.billableDays).toBe(1)});
 it("não cobra entrega posterior nem ativo desativado",()=>{expect(calculateAssetCharge({...base,asset:{...base.asset,deliveredAt:"2026-09-01"}})).toBeNull();expect(calculateAssetCharge({...base,asset:{...base.asset,enabled:false}})).toBeNull()});
 it("aplica débito e crédito",()=>{const r=calculateAssetCharge({...base,adjustments:[{id:"d",type:"DEBIT",amountCents:1000,quantity:1,description:"d"},{id:"c",type:"CREDIT",amountCents:500,quantity:1,description:"c"}]});expect(r?.finalAmountCents).toBe(20400)});
 it("substitui a base e impede múltiplas substituições",()=>{const replacement={id:"r",type:"REPLACEMENT" as const,amountCents:7500,quantity:1,description:"r"};expect(calculateAssetCharge({...base,adjustments:[replacement]})?.finalAmountCents).toBe(7500);expect(()=>calculateAssetCharge({...base,adjustments:[replacement,{...replacement,id:"r2"}]})).toThrow()});
 it("limita crédito excedente a zero e informa saldo limitado",()=>{const r=calculateAssetCharge({...base,adjustments:[{id:"c",type:"CREDIT",amountCents:25000,quantity:1,description:"c"}]});expect(r).toMatchObject({finalAmountCents:0,cappedCreditCents:5100})});
 it("exige data e preço válidos",()=>{expect(()=>calculateAssetCharge({...base,asset:{...base.asset,deliveredAt:null}})).toThrow();expect(()=>calculateAssetCharge({...base,pricingRule:{...base.pricingRule,monthlyPriceCents:0}})).toThrow()});
 it("arredonda exatamente metade para cima",()=>{expect(roundHalfUpRatio(1,1,2)).toBe(1)});
});
