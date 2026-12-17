import assert from "node:assert/strict";

export async function assertCitations(line, markers) {
  const links = line.locator(".graphiti-citations a");
  assert.deepEqual(await links.allTextContents(), markers.map(([marker]) => `[${marker}]`));
  const text = await line.textContent();
  assert.ok(text.endsWith(markers.map(([marker]) => `[${marker}]`).join("")));
  assert.doesNotMatch(text, /\bSource:/);
  for (const [marker, name, href] of markers) {
    const link = line.getByRole("link", { name: `Source ${marker}: ${name}`, exact: true });
    assert.equal(await link.getAttribute("href"), href);
    assert.ok(await link.isVisible());
    assert.equal(await link.locator("xpath=ancestor::button").count(), 0);
  }
  assert.ok(await links.first().evaluate((link) => {
    const before = link.parentElement.previousSibling;
    if (!before) return false;
    const text = before.nodeType === Node.ELEMENT_NODE ? before : before.previousSibling;
    if (!text) return false;
    const range = document.createRange();
    range.selectNodeContents(text);
    const last = Array.from(range.getClientRects()).at(-1);
    const marker = link.getBoundingClientRect();
    return last && last.top < marker.bottom && marker.top < last.bottom;
  }), "the first marker shares a rendered line with the end of the cited text");
}
