import { mountPieWithPresentation } from "./pie-mount.js";
import type { PieBrowserOptions, PieBrowser } from "./pie-mount.js";
import type { PieDiagnostic, PieModel, PieRecord } from "./pie.js";
import type { Result } from "./validation.js";
import type { MotionDiagnostic, MotionOption } from "./motion.js";

export type { PieBrowserOptions, PieBrowser, PieStoryStep } from "./pie-mount.js";

export function mountPie<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options?: PieBrowserOptions<R> & { readonly motion?: never },
): Result<PieBrowser<R>, PieDiagnostic>;
export function mountPie<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options?: PieBrowserOptions<R> & MotionOption,
): Result<PieBrowser<R>, PieDiagnostic | MotionDiagnostic>;
export function mountPie<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options: PieBrowserOptions<R> & MotionOption = {},
): Result<PieBrowser<R>, PieDiagnostic | MotionDiagnostic> {
  return mountPieWithPresentation(host, model, options);
}
