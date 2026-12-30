import { applyFusionWeight, runWeights } from '../fusion';
import type { RowResult } from '../types';
import { addFormHelp } from './help';

export function mountFusionWeights(host: HTMLElement, rows: readonly RowResult[], refresh: () => void): void {
  host.innerHTML = `
    <form class="fusion-weights" aria-label="Fusion weights">
      <strong>Fusion weights</strong>
      <div class="weight-controls">
        <div>
          <label for="r-weight-digit">Method 1 · Digits</label>
          <input id="r-weight-digit" type="number" min="0" max="1" step="any" required />
        </div>
        <div>
          <label for="r-weight-abc">Method 2 · A/B/C</label>
          <input id="r-weight-abc" type="number" min="0" max="1" step="any" required />
        </div>
        <div class="weight-slider">
          <label for="r-weight-slider" data-ui-fr="Part de la méthode 1">Method 1 share</label>
          <input id="r-weight-slider" type="range" min="0" max="1" step="0.01" />
        </div>
        <button type="submit" id="r-apply-weights" data-ui-fr="Appliquer les poids">Apply weights</button>
        <button type="button" id="r-reset-weights" class="secondary" data-ui-fr="Rétablir les poids">Reset weights</button>
      </div>
      <small>Weights add up to 1 and apply to neighboring classes across this run. Opposite classes stay in review. No new model calls.</small>
      <div role="status" id="r-weight-status"></div>
    </form>`;
  addFormHelp(host, { 'r-weight-digit': 'w', 'r-weight-abc': 'abcWeight', 'r-weight-slider': 'fusionWeightOverride' });
  const form = host.querySelector('form')!;
  const input = (id: string) => form.querySelector<HTMLInputElement>('#r-weight-' + id)!;
  const digit = input('digit'), abc = input('abc'), slider = input('slider');
  const status = form.querySelector('#r-weight-status')!;
  const reset = form.querySelector<HTMLButtonElement>('#r-reset-weights')!;
  const apply = form.querySelector<HTMLButtonElement>('#r-apply-weights')!;
  const { original, applied } = runWeights(rows);
  const complement = (value: number) => Number((1 - value).toFixed(15));

  function sync(source: HTMLInputElement, changed?: number) {
    if (!source.validity.valid) {
      status.textContent = 'Enter a weight from 0 to 1.';
      apply.disabled = true;
      reset.disabled = false;
      return;
    }
    const w = source === abc ? complement(abc.valueAsNumber) : source.valueAsNumber;
    if (source !== digit) digit.value = String(w);
    if (source !== abc) abc.value = String(complement(w));
    slider.value = String(w);
    const current = rows[0].fusionWeightOverride ?? original;
    apply.disabled = w === current;
    reset.disabled = w === original && current === original;
    status.textContent = `Applied · Digits ${current} / A/B/C ${complement(current)}` +
      (w !== current ? ' · Changes pending' : changed === undefined ? '' :
        ` · ${changed} final ${changed === 1 ? 'class' : 'classes'} changed`);
  }

  function commit(w: number) {
    const changed = applyFusionWeight(rows, w);
    digit.value = String(w);
    sync(digit, changed);
    refresh();
  }
  for (const control of [digit, abc, slider]) control.oninput = () => sync(control);
  form.onsubmit = event => {
    event.preventDefault();
    if (form.checkValidity()) commit(digit.valueAsNumber);
  };
  reset.onclick = () => commit(original);
  digit.value = String(applied);
  sync(digit);
}
