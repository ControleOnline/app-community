import {assertAllowed, isAnswerTo, UTE} from './ute';

const ANSWER_MS = 3000;
const IDLE_MS = 5000;

/**
 * Commands of one watch, one at a time: this family ignores a command sent before the previous
 * answer. `receive` gets every notification; it is used only by the command in progress.
 */
export const createChannel = ({radio, address, report, answerMs = ANSWER_MS, idleMs = IDLE_MS}) => {
  let current = null;

  const run = async (frame, limit, handle) => {
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        const arm = () => {
          clearTimeout(timer);
          timer = setTimeout(() => resolve('timeout'), limit);
        };
        current = (characteristic, hex) => {
          const taken = handle(characteristic, hex);
          if (taken === 'end') resolve('end');
          else if (taken) arm();
        };
        arm();
        report.frame('out', UTE.write, assertAllowed(frame));
        radio.write(address, UTE.service, UTE.write, frame).catch(reject);
      });
    } catch (error) {
      report.note(`write ${frame.slice(0, 4)}: ${error?.message}`);
      return 'failed';
    } finally {
      clearTimeout(timer);
      current = null;
    }
  };

  return {
    receive: (characteristic, hex) => current?.(characteristic, hex),
    /** The answer, or null. */
    async ask(frame) {
      let answer = null;
      await run(frame, answerMs, (characteristic, hex) => {
        if (characteristic !== UTE.notify || !isAnswerTo(frame, hex)) return false;
        answer = hex;
        return 'end';
      });
      return answer;
    },
    /** A history: `take` uses each frame, `isEnd` knows the last one. True only when it came whole. */
    async stream(frame, {take, isEnd}) {
      let received = 0;
      const outcome = await run(frame, idleMs, (_characteristic, hex) => {
        if (isEnd(hex)) return 'end';
        if (!take(hex)) return false;
        received++;
        return true;
      });
      return {complete: outcome === 'end', received};
    },
  };
};
