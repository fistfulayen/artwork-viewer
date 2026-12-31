import { useEffect, useState } from 'react';
import { frameSource, needsFrameCheck } from './frame.ts';

// Do not mount twice while verifying an inline edition. A late digest
// must never redirect a new work or a subsequent transport attempt.
export function useFrameSource(uri: string | undefined) {
  const [checked, setChecked] = useState<{ uri: string; src: string }>();
  const check = uri && needsFrameCheck(uri) ? uri : undefined;
  useEffect(() => {
    if (!check) return;
    let active = true;
    frameSource(check)
      .catch(() => check)
      .then((src) => {
        if (active) setChecked({ uri: check, src });
      });
    return () => {
      active = false;
    };
  }, [check]);
  if (!check) return uri;
  return checked?.uri === check ? checked.src : undefined;
}
