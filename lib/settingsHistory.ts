/** Earlier states of the style settings, for "Undo". */
const LIMIT = 20;
/** Changes of the same setting that follow this closely are one step, such as a dragged slider. */
const SAME_STEP_MS = 800;

export class SettingsHistory<T> {
  private states: T[] = [];
  private last = { what: '', time: 0 };

  get size() {
    return this.states.length;
  }

  /** `previous` is the state before the change, `what` names the changed settings. */
  record(previous: T, what: string, time = Date.now()) {
    const sameStep = this.states.length > 0 && what === this.last.what && time - this.last.time < SAME_STEP_MS;
    this.last = { what, time };
    if (sameStep) return;
    this.states.push(previous);
    if (this.states.length > LIMIT) this.states.shift();
  }

  undo(): T | undefined {
    this.last = { what: '', time: 0 };
    return this.states.pop();
  }
}
