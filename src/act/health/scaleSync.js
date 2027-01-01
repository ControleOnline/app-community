import {createScaleSession} from './scaleSession';

/**
 * Search and save in one step: the settled weight is saved without asking. `save` is
 * saveScaleReading; screens only follow `onChange`.
 */
export const createScaleSync = ({radio, save, requestPermission, onChange}) => {
  let session = null;
  let attempt = 0;
  let saved = null;
  let view = {phase: 'idle'};
  const set = next => {
    view = next;
    onChange(view);
  };

  const persist = async state => {
    const current = attempt;
    set({...state, phase: 'saving'});
    let next;
    try {
      const result = await save(state.scale, state.reading);
      const phase = result.error ? 'offline' : result.refused.length ? 'refused' : 'saved';
      next = {...state, phase, reading: result.reading || state.reading};
    } catch {
      next = {...state, phase: 'save_failed'};
    }
    if (current === attempt) set(next);
  };

  const onSession = state => {
    if (state.phase !== 'done') return set(state);
    if (state.reading === saved) return undefined;
    saved = state.reading;
    return persist(state);
  };

  return {
    async start() {
      const current = ++attempt;
      set({phase: 'starting'});
      if (!(await requestPermission())) {
        if (current === attempt) set({phase: 'permission'});
        return;
      }
      if (current !== attempt) return;
      session = session || createScaleSession({radio, onChange: onSession});
      await session.start();
    },
    /** Ends a search; a weight already settled keeps being saved. */
    stop() {
      if (view.phase === 'starting') {
        attempt++;
        set({phase: 'idle'});
      }
      session?.stop();
    },
    retry: () => (view.phase === 'save_failed' ? persist(view) : undefined),
    evidence: () => session?.evidence() || {adverts: [], frames: []},
  };
};

export const isSearching = phase => ['starting', 'searching', 'connecting', 'weighing'].includes(phase);
