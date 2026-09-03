export type AdjustmentType = "DEBIT"|"CREDIT"|"REPLACEMENT"|"DISCOUNT"|"PROPORTIONAL_OVERRIDE"|"LOSS"|"DAMAGE"|"OTHER";
export function adjustmentEffect(type: AdjustmentType, amount: number, quantity=1) {
  if (!Number.isInteger(quantity)||quantity<1||amount<=0) throw new Error("Ajuste inválido.");
  const total=amount*quantity;
  return type==="CREDIT"||type==="DISCOUNT" ? -total : total;
}
export function applyFinancialAdjustment(base:number,type:AdjustmentType,amount:number,quantity=1){
  const effect=adjustmentEffect(type,amount,quantity);
  if(type==="REPLACEMENT"||type==="PROPORTIONAL_OVERRIDE") return Math.max(0,amount*quantity);
  return Math.max(0,base+effect);
}
