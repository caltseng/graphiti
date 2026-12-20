import assert from "node:assert/strict";
import test from "node:test";
import { assertUbuntuLayout } from "./browser/layout-advisory.mjs";

const item = "1234567890abcdef1234567890abcdef";
const failure = () => assert.fail("one name did not fit");
test("only the hosted Ubuntu opt-in makes tracked layout assertion failures advisory", () => {
  const diagnostics = [];
  const t = { diagnostic: (message) => diagnostics.push(message) };
  const previous = process.env.GRAPHITI_HOSTED_UBUNTU_LAYOUT;
  try {
    delete process.env.GRAPHITI_HOSTED_UBUNTU_LAYOUT;
    assert.throws(() => assertUbuntuLayout(t, item, failure), /one name did not fit/);

    process.env.GRAPHITI_HOSTED_UBUNTU_LAYOUT = "1";
    assertUbuntuLayout(t, item, () => assert.equal(1, 1));
    assertUbuntuLayout(t, item, failure);
    assert.throws(() => assertUbuntuLayout(t, "", failure), /follow-up item ID/);
    assert.throws(() => assertUbuntuLayout(t, item, () => { throw new Error("browser disconnected"); }),
      /browser disconnected/);
    assert.deepEqual(diagnostics, [`Hosted Ubuntu layout advisory (Phalanx ${item}): one name did not fit`]);
  } finally {
    if (previous === undefined) delete process.env.GRAPHITI_HOSTED_UBUNTU_LAYOUT;
    else process.env.GRAPHITI_HOSTED_UBUNTU_LAYOUT = previous;
  }
});
