export const assetLifecycleStates = [
  "DISCOVERED",
  "RECEIVED",
  "IN_STOCK",
  "ASSIGNED",
  "IN_USE",
  "MAINTENANCE",
  "RETURN_PENDING",
  "RETURNED",
  "RETIRED",
  "DISPOSED",
  "LOST",
] as const;

export type AssetLifecycleState = (typeof assetLifecycleStates)[number];

const allowedTransitions: Record<AssetLifecycleState, readonly AssetLifecycleState[]> = {
  DISCOVERED: ["RECEIVED", "IN_STOCK", "ASSIGNED", "IN_USE", "RETIRED", "LOST"],
  RECEIVED: ["IN_STOCK", "ASSIGNED", "RETIRED", "LOST"],
  IN_STOCK: ["ASSIGNED", "MAINTENANCE", "RETIRED", "LOST"],
  ASSIGNED: ["IN_USE", "RETURN_PENDING", "MAINTENANCE", "LOST"],
  IN_USE: ["RETURN_PENDING", "MAINTENANCE", "LOST"],
  MAINTENANCE: ["IN_STOCK", "ASSIGNED", "IN_USE", "RETIRED", "LOST"],
  RETURN_PENDING: ["RETURNED", "LOST"],
  RETURNED: ["IN_STOCK", "MAINTENANCE", "RETIRED"],
  RETIRED: ["DISPOSED"],
  DISPOSED: [],
  LOST: ["IN_STOCK", "RETURNED", "RETIRED"],
};

export function canTransitionAsset(
  from: AssetLifecycleState,
  to: AssetLifecycleState,
): boolean {
  return from !== to && allowedTransitions[from].includes(to);
}

export function assertAssetTransition(
  from: AssetLifecycleState,
  to: AssetLifecycleState,
): void {
  if (!canTransitionAsset(from, to)) {
    throw new Error(`Transição de ativo inválida: ${from} -> ${to}`);
  }
}

export function requiresCustodian(state: AssetLifecycleState): boolean {
  return state === "ASSIGNED" || state === "IN_USE" || state === "RETURN_PENDING";
}

export function isTerminalAssetState(state: AssetLifecycleState): boolean {
  return state === "DISPOSED";
}
