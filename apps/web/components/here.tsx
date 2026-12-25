'use client';

import { useEffect, useState } from 'react';
import { stopwatch } from '@/lib/format';

// what the clock does, done to whoever is reading about it
export function Here({ className }: { className?: string }) {
  const [gone, setGone] = useState(0);
  useEffect(() => {
    const opened = Date.now();
    const timer = setInterval(() => setGone(Date.now() - opened), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className={className}>
      this page has been open for <span className="marked figures font-medium">{stopwatch(gone)}</span>
    </p>
  );
}
