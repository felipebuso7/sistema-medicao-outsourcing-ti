import {z} from "zod";
import {parseBrlInput} from "../features/pricing/domain/pricing";
export const adjustmentSchema=z.object({
 competence:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), scope:z.enum(["ASSET","BILLING_UNIT","BILLING"]),
 type:z.enum(["DEBIT","CREDIT","REPLACEMENT","DISCOUNT","PROPORTIONAL_OVERRIDE","LOSS","DAMAGE","OTHER"]),
 companyId:z.string().uuid().nullable(),billingUnitId:z.string().uuid().nullable(),assetId:z.string().uuid().nullable(),
 reason:z.string().trim().min(2).max(160),description:z.string().trim().min(2).max(2000),amount:z.string(),quantity:z.coerce.number().int().min(1).max(100000)
}).superRefine((v,c)=>{try{parseBrlInput(v.amount)}catch(e){c.addIssue({code:z.ZodIssueCode.custom,path:["amount"],message:e instanceof Error?e.message:"Valor inválido."})}if(v.scope==="ASSET"&&!v.assetId)c.addIssue({code:z.ZodIssueCode.custom,path:["assetId"],message:"Selecione o ativo."});if(v.scope!=="ASSET"&&!v.billingUnitId)c.addIssue({code:z.ZodIssueCode.custom,path:["billingUnitId"],message:"Selecione a unidade da cobrança."});if(v.scope!=="ASSET"&&!v.companyId)c.addIssue({code:z.ZodIssueCode.custom,path:["companyId"],message:"Selecione a empresa."});if(["REPLACEMENT","PROPORTIONAL_OVERRIDE"].includes(v.type)&&v.scope!=="ASSET")c.addIssue({code:z.ZodIssueCode.custom,path:["scope"],message:"Substituição e override exigem um ativo."})});
