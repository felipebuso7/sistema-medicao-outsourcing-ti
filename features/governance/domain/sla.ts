export type SlaOperator="GTE"|"LTE";
export type SlaCompliance={compliant:boolean;deviation:number};
export function calculateSlaCompliance(operator:SlaOperator,target:number,measured:number):SlaCompliance{
 if(!Number.isFinite(target)||!Number.isFinite(measured))throw new Error("Meta e medição devem ser números finitos.");
 return operator==="GTE"?{compliant:measured>=target,deviation:measured-target}:{compliant:measured<=target,deviation:target-measured};
}
