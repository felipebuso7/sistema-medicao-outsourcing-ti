export function getMilldeskConfig(){
 const url=(process.env.MILLDESK_API_URL??process.env.INVENTORY_API_URL??"").trim();
 const token=(process.env.MILLDESK_API_TOKEN??process.env.INVENTORY_API_TOKEN??"").trim();
 return {url,token};
}
export function hasMilldeskConfig(){const{url,token}=getMilldeskConfig();return Boolean(url && (!url.includes("{token}") || token));}
