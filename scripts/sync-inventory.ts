import {MilldeskInventoryProvider} from "../features/inventory/providers/milldesk-inventory-provider";
import {getMilldeskConfig} from "../features/inventory/milldesk-config";
import {normalizeAsset} from "../features/inventory/domain/normalize-asset";
import {loadEnvFile} from "node:process";

loadEnvFile(".env");

async function main(){
 const{url,token}=getMilldeskConfig();if(!url||(url.includes("{token}")&&!token)){console.error("Validação não executada: credenciais Milldesk ausentes.");process.exitCode=1;return;}
 const result=await new MilldeskInventoryProvider({url,token}).fetchAssets();let valid=0,invalidStableKey=0;const types=new Map<string,number>(),missingTypes=new Map<string,number>(),missingHostnames=new Map<string,number>(),extraFields=new Map<string,number>(),allHostnames=new Map<string,number>();
 for(const asset of result.assets){if(asset.hostname){const hostname=asset.hostname.trim().toLocaleUpperCase("pt-BR");allHostnames.set(hostname,(allHostnames.get(hostname)??0)+1);}}
 for(const asset of result.assets){try{const normalized=normalizeAsset(asset);valid++;types.set(normalized.normalizedSourceType,(types.get(normalized.normalizedSourceType)??0)+1);}catch{invalidStableKey++;const type=asset.sourceType.trim().toLocaleLowerCase("pt-BR")||"não informado";missingTypes.set(type,(missingTypes.get(type)??0)+1);if(asset.hostname){const hostname=asset.hostname.trim().toLocaleUpperCase("pt-BR");missingHostnames.set(hostname,(missingHostnames.get(hostname)??0)+1);}const known=new Set(["id","external_asset_id","enabled","asset","type","comment","cost","purchase","manufacturer","model","identifier","invoice","patrimony","guarantee","expiration_date","serial","location","department","supplier"]);for(const[key,value]of Object.entries(asset.sourcePayload)){if(!known.has(key)&&value!==null&&value!==undefined&&String(value).trim())extraFields.set(key,(extraFields.get(key)??0)+1);}}}
 const hostnames=[...missingHostnames.values()];
 console.log(JSON.stringify({mode:"dry-run",received:result.receivedCount,contractRejected:result.rejected.length,normalizable:valid,withoutStableKey:invalidStableKey,durationMs:result.durationMs,missingStableKeyAnalysis:{withHostname:hostnames.reduce((sum,count)=>sum+count,0),uniqueHostnames:hostnames.filter(count=>count===1).length,recordsWithDuplicatedHostname:hostnames.filter(count=>count>1).reduce((sum,count)=>sum+count,0),hostnameConflictsAcrossFullPayload:[...missingHostnames.keys()].filter(hostname=>(allHostnames.get(hostname)??0)>1).length,types:[...missingTypes.entries()].sort((a,b)=>b[1]-a[1]).map(([type,count])=>({type,count})),extraPopulatedFields:[...extraFields.entries()].sort((a,b)=>b[1]-a[1]).map(([field,count])=>({field,count}))},assetTypes:[...types.entries()].sort((a,b)=>b[1]-a[1]).map(([type,count])=>({type,count}))},null,2));
 console.log("Nenhum dado foi persistido. Use a tela autenticada de importação após revisar este diagnóstico.");
}
main().catch(()=>{console.error("Falha ao consultar o Milldesk. A causa sensível foi omitida.");process.exitCode=1;});
