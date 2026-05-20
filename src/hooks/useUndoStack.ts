import { useCallback, useState } from 'react';

type Stack<T> = {
  past: T[];
  present: T;
  future: T[];
};

export function useUndoStack<T>(initial: T) {
  const [stack, setStack] = useState<Stack<T>>({
    past: [],
    present: initial,
    future: [],
  });

  const set = useCallback((next: T | ((prev: T) => T)) => {
    setStack(s => {
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(s.present) : next;
      if (Object.is(resolved, s.present)) return s;
      return {
        past: [...s.past, s.present],
        present: resolved,
        future: [],
      };
    });
  }, []);

  /** Replace the current state without pushing onto the undo stack. */
  const replace = useCallback((next: T | ((prev: T) => T)) => {
    setStack(s => {
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(s.present) : next;
      return { ...s, present: resolved };
    });
  }, []);

  const undo = useCallback(() => {
    setStack(s => {
      if (s.past.length === 0) return s;
      const prev = s.past[s.past.length - 1];
      return {
        past: s.past.slice(0, -1),
        present: prev,
        future: [s.present, ...s.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setStack(s => {
      if (s.future.length === 0) return s;
      const next = s.future[0];
      return {
        past: [...s.past, s.present],
        present: next,
        future: s.future.slice(1),
      };
    });
  }, []);

  const reset = useCallback((next: T) => {
    setStack({ past: [], present: next, future: [] });
  }, []);

  return {
    value: stack.present,
    set,
    replace,
    undo,
    redo,
    reset,
    canUndo: stack.past.length > 0,
    canRedo: stack.future.length > 0,
  };
}
