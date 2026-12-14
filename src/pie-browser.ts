import { mountPieWithPresentation } from "./pie-mount.js";
import type { PieBrowserOptions, PieBrowser } from "./pie-mount.js";
import type { PieDiagnostic, PieModel, PieRecord } from "./pie.js";
import type { Result } from "./validation.js";

export type { PieBrowserOptions, PieBrowser } from "./pie-mount.js";

export function mountPie<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options: PieBrowserOptions<R> = {},
): Result<PieBrowser<R>, PieDiagnostic> {
  return mountPieWithPresentation(host, model, options);
}
