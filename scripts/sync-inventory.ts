import {MilldeskInventoryProvider} from "../features/inventory/providers/milldesk-inventory-provider";
import {getMilldeskConfig} from "../features/inventory/milldesk-config";
import {normalizeAsset} from "../features/inventory/domain/normalize-asset";
import {loadEnvFile} from "node:process";

loadEnvFile(".env");

async function main(){
 const{url,token}=getMilldeskConfig();if(!url||!token){console.error("Validação não executada: credenciais Milldesk ausentes.");process.exitCode=1;return;}
 const result=await new MilldeskInventoryProvider({url,token}).fetchAssets();let valid=0,invalidStableKey=0;const types=new Map<string,number>();
 for(const asset of result.assets){try{const normalized=normalizeAsset(asset);valid++;types.set(normalized.normalizedSourceType,(types.get(normalized.normalizedSourceType)??0)+1);}catch{invalidStableKey++;}}
 console.log(JSON.stringify({mode:"dry-run",received:result.receivedCount,contractRejected:result.rejected.length,normalizable:valid,withoutStableKey:invalidStableKey,durationMs:result.durationMs,assetTypes:[...types.entries()].sort((a,b)=>b[1]-a[1]).map(([type,count])=>({type,count}))},null,2));
 console.log("Nenhum dado foi persistido. Use a tela autenticada de importação após revisar este diagnóstico.");
}
main().catch(()=>{console.error("Falha ao consultar o Milldesk. A causa sensível foi omitida.");process.exitCode=1;});
