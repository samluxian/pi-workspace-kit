import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Only use a skill resolved by Pi at project scope, never a global fallback.
export function projectSkill(pi: ExtensionAPI, name: string) {
  const entry = pi.getCommands().find(c => c.name === name);
  if (entry?.source === 'skill' && entry.sourceInfo?.scope === 'project') return entry.sourceInfo.path;
}
