import { trackValidation } from './tracker.ts';

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function validationTracker(pi: ExtensionAPI) {
  trackValidation(pi);
}
