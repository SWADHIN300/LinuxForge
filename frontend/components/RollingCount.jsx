'use client';

import { memo, useLayoutEffect, useRef } from 'react';
import { useAnimate } from 'motion/react-mini';

const settle = { duration: 0.24, ease: [0.18, 0.78, 0.23, 1] };

export default memo(function RollingCount({ value }) {
  const [scope, animate] = useAnimate();
  const previous = useRef(value);
  const digits = String(value);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (before === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const direction = value > before ? 1 : -1;
    const old = String(before);
    const effects = [];
    for (const column of scope.current.children) {
      const from = old.at(-Number(column.dataset.place));
      const current = column.firstElementChild;
      if (current.dataset.digit === from) continue;
      effects.push(animate(current, {
        transform: [`translateY(${direction * 55}%)`, 'translateY(0%)'],
        opacity: [0, 1],
        filter: ['blur(1.5px)', 'blur(0px)'],
      }, settle));
      if (from) {
        const outgoing = column.lastElementChild;
        outgoing.dataset.digit = from;
        effects.push(animate(outgoing, {
          transform: ['translateY(0%)', `translateY(${direction * -55}%)`],
          opacity: [1, 0],
          filter: ['blur(0px)', 'blur(1.5px)'],
        }, settle));
      }
    }
    return () => effects.forEach(effect => effect.cancel());
  }, [animate, scope, value]);

  return (
    <>
      <span className="sr-only">{value}</span>
      <span className="lf-count" aria-hidden="true" ref={scope} style={{ width: `${digits.length}ch` }}>
        {Array.from(digits, (digit, index) => (
          <span key={digits.length - index} data-place={digits.length - index}>
            <span data-digit={digit} />
            <span />
          </span>
        ))}
      </span>
    </>
  );
});
