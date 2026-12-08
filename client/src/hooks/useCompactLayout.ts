import { useEffect, useState } from 'react';

const compactLayout = '(max-width: 767px), (pointer: coarse) and (max-width: 1023px)';

export function useCompactLayout() {
  const [compact, setCompact] = useState(() => window.matchMedia(compactLayout).matches);

  useEffect(() => {
    const query = window.matchMedia(compactLayout);
    const update = () => setCompact(query.matches);
    query.addEventListener('change', update);
    update();
    return () => query.removeEventListener('change', update);
  }, []);

  return compact;
}
