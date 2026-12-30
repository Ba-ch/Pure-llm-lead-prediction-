/** Tab navigation. */
export type TabId = 'guide' | 'settings' | 'data' | 'scoring' | 'results' | 'comparison' | 'errors';
export const TABS: { id: TabId; label: string }[] = [
  { id: 'guide',    label: 'Guide d’utilisation' },
  { id: 'settings', label: 'Settings' },
  { id: 'data',     label: 'Data' },
  { id: 'scoring',  label: 'Scoring' },
  { id: 'results',  label: 'Results' },
  { id: 'comparison', label: 'Model comparison' },
  { id: 'errors',   label: 'Errors' }
];

export function mountTabs(host: HTMLElement, onShow: (id: TabId) => void) {
  const nav = document.createElement('nav');
  nav.className = 'tabs';
  for (const t of TABS) {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.dataset.tab = t.id;
    b.onclick = () => showTab(t.id);
    nav.appendChild(b);
  }
  host.appendChild(nav);
  function showTab(id: TabId): void {
    console.log('[Tabs] showTab called:', id);
    for (const btn of Array.from(nav.querySelectorAll('button'))) {
      const active = btn.dataset.tab === id;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
    // Important: Wait a tick before toggling section visibility so DOM is updated
    queueMicrotask(() => {
      const sections = Array.from(document.querySelectorAll('section.tab'));
      console.log('[Tabs] Found', sections.length, 'sections');
      for (const sec of sections) {
        const isActive = (sec as HTMLElement).dataset.tab === id;
        console.log('[Tabs] Section', (sec as HTMLElement).dataset.tab, '→ active =', isActive);
        sec.classList.toggle('active', isActive);
      }
    });
    onShow(id);
  }
  // Default
  showTab('settings');
  (window as unknown as { __showTab: (id: TabId) => void }).__showTab = showTab;
  return showTab;
}
