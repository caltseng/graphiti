import { AssertionError } from "node:assert";

export function assertUbuntuLayout(t, item, assertion) {
  if (typeof item !== "string" || !/^[0-9a-f]{32}$/.test(item)) {
    throw new Error("Ubuntu layout advisories require a full Phalanx follow-up item ID");
  }
  try {
    assertion();
  } catch (error) {
    if (process.env.GRAPHITI_HOSTED_UBUNTU_LAYOUT !== "1" || !(error instanceof AssertionError)) {
      throw error;
    }
    t.diagnostic(`Hosted Ubuntu layout advisory (Phalanx ${item}): ${error.message}`);
  }
}
