import { describe, expect, it } from "vitest";

import {
  assertAssetTransition,
  canTransitionAsset,
  isTerminalAssetState,
  requiresCustodian,
} from "./asset-lifecycle";

describe("asset lifecycle governance", () => {
  it("allows a normal delivery and return lifecycle", () => {
    expect(canTransitionAsset("IN_STOCK", "ASSIGNED")).toBe(true);
    expect(canTransitionAsset("ASSIGNED", "IN_USE")).toBe(true);
    expect(canTransitionAsset("IN_USE", "RETURN_PENDING")).toBe(true);
    expect(canTransitionAsset("RETURN_PENDING", "RETURNED")).toBe(true);
    expect(canTransitionAsset("RETURNED", "IN_STOCK")).toBe(true);
  });

  it("blocks disposal without prior retirement", () => {
    expect(() => assertAssetTransition("IN_USE", "DISPOSED")).toThrow(
      "Transição de ativo inválida",
    );
    expect(canTransitionAsset("RETIRED", "DISPOSED")).toBe(true);
  });

  it("requires custody evidence for states involving a collaborator", () => {
    expect(requiresCustodian("ASSIGNED")).toBe(true);
    expect(requiresCustodian("IN_USE")).toBe(true);
    expect(requiresCustodian("IN_STOCK")).toBe(false);
  });

  it("treats disposed assets as terminal", () => {
    expect(isTerminalAssetState("DISPOSED")).toBe(true);
    expect(canTransitionAsset("DISPOSED", "IN_STOCK")).toBe(false);
  });
});
