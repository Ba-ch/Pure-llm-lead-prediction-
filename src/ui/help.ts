import { FIELD_HELP } from '../fieldHelp';

// Outside results tables, reserve icons for settings and concepts that need explanation.
const tooltipFields = new Set([
  'top_logprobs', 'maxTokensParam', 'logprob', 'customPatterns',
  'low', 'high', 'fusion', 'tau', 'w', 'step', 'fusedMass', 'N', 'includeOriginal',
  'expectation', 'margin', 'digit.classRangeMass', 'abc.classRangeMass', 'gap',
  'positionBias', 'kappaQuadratic', 'raterKappa', 'auc', 'brier', 'ece', 'macroF1',
  'interval', 'confusionMatrix', 'reliability'
]);

let nextId = 0;

export function helpIcon(name: string, context: 'field' | 'column' = 'field'): string {
  const help = FIELD_HELP[name];
  if (!help) throw new Error(`Missing field help for ${name}`);
  if (context !== 'column' && !tooltipFields.has(name)) return '';
  const id = `field-help-${++nextId}`;
  return `<button type="button" class="help-icon" data-field="${name}" aria-label="Help for ${help.label}" aria-describedby="${id}">i</button>
    <span role="tooltip" id="${id}" hidden>${help.description}
      ${help.range ? `<span>${help.range}</span>` : ''}
      ${help.example ? `<span>Example · ${help.example}</span>` : ''}
    </span>`;
}

export function fieldLabel(name: string, label = FIELD_HELP[name].label): string {
  const icon = helpIcon(name);
  return icon ? `${label} ${icon}` : label;
}

export function columnHeader(name: string): string {
  return `<th scope="col">${FIELD_HELP[name].label}&nbsp;${helpIcon(name, 'column')}</th>`;
}

/** Link existing form labels and their controls to the same description. */
export function addFormHelp(host: HTMLElement, fields: Record<string, string>): void {
  for (const [id, name] of Object.entries(fields)) {
    const control = host.querySelector<HTMLElement>(`#${id}`)!;
    const label = host.querySelector<HTMLLabelElement>(`label[for="${id}"]`) ??
      control.closest('label') ?? control.parentElement!.querySelector('label');
    if (!label) throw new Error(`Missing label for ${id}`);
    label.htmlFor = id;
    control.dataset.helpKey = name;
    const icon = helpIcon(name);
    if (!icon) continue;
    const wrapper = document.createElement('span');
    wrapper.className = 'field-label';
    label.before(wrapper);
    wrapper.append(label);
    wrapper.insertAdjacentHTML('beforeend', icon);
    const tip = wrapper.querySelector('[role="tooltip"]')!;
    control.setAttribute('aria-describedby', [control.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '));
  }
}

// Fixed placement keeps the description visible inside scrolling tables and dialogs.
let active: HTMLButtonElement | null = null;
function hideHelp(): void {
  const description = active?.nextElementSibling;
  if (description instanceof HTMLElement) description.hidden = true;
  active = null;
}

function showHelp(event: Event): void {
  const button = event.target;
  if (!(button instanceof HTMLButtonElement) || !button.matches('.help-icon')) return;
  hideHelp();
  active = button;
  const tip = button.nextElementSibling as HTMLElement;
  tip.hidden = false;
  const rect = button.getBoundingClientRect();
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - tip.offsetWidth - 8));
  const below = rect.bottom + 6;
  const top = below + tip.offsetHeight < window.innerHeight ? below : Math.max(8, rect.top - tip.offsetHeight - 6);
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
}

document.addEventListener('focusin', showHelp);
document.addEventListener('mouseover', showHelp);
document.addEventListener('click', showHelp);
document.addEventListener('focusout', event => { if (event.target === active) hideHelp(); });
document.addEventListener('mouseout', event => {
  if (event.target === active && active !== document.activeElement) hideHelp();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && active) {
    event.preventDefault();
    hideHelp();
  }
});
document.addEventListener('scroll', hideHelp, true);
window.addEventListener('resize', hideHelp);
