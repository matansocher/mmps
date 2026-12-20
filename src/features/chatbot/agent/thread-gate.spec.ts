import { ThreadGate } from './thread-gate';

function deferred() {
  let resolve = () => {};
  let reject = (_err: Error) => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ThreadGate', () => {
  it('should hold an append until the running turn ends, and new turns until the append ends', async () => {
    const gate = new ThreadGate();
    const log: string[] = [];
    const turn = deferred();
    const append = deferred();

    const first = gate.runTurn('a', async () => {
      await turn.promise;
      log.push('turn 1');
    });
    await flush();
    const appending = gate.runAppend('a', async () => {
      await append.promise;
      log.push('append');
    });
    const second = gate.runTurn('a', async () => log.push('turn 2'));
    append.resolve();
    await flush();
    expect(log).toEqual([]);

    turn.resolve();
    await Promise.all([first, appending, second]);
    expect(log).toEqual(['turn 1', 'append', 'turn 2']);
  });

  it('should not hold other threads', async () => {
    const gate = new ThreadGate();
    const turn = deferred();
    const running = gate.runTurn('a', () => turn.promise);

    expect(await gate.runAppend('b', async () => 'done')).toEqual('done');

    turn.resolve();
    await running;
  });

  it('should go on after a turn or an append fails', async () => {
    const gate = new ThreadGate();
    const turn = deferred();
    const failing = gate.runTurn('a', () => turn.promise);
    await flush();
    const appending = gate.runAppend('a', async () => {
      throw new Error('append failed');
    });
    const next = gate.runTurn('a', async () => 'ok');

    turn.reject(new Error('turn failed'));

    await expect(failing).rejects.toThrow('turn failed');
    await expect(appending).rejects.toThrow('append failed');
    expect(await next).toEqual('ok');
  });
});
