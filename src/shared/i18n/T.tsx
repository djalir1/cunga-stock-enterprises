import { useT } from './I18nProvider';
import type { MessageKey } from './messages';

/** Translated text as a component, for places where calling the hook is awkward (UI kit internals). */
export function T({ k }: { k: MessageKey }) {
  return <>{useT()(k)}</>;
}
