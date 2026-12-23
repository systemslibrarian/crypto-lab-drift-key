import './style.css';
import { renderContextPanel } from './ui/panels/context';
import { renderCostPanel } from './ui/panels/cost';
import { renderEnrollPanel, resetEnrollStep } from './ui/panels/enroll';
import { renderGuided, resetGuided } from './ui/panels/guided';
import { renderReliabilityPanel } from './ui/panels/reliability';
import { renderReusePanel } from './ui/panels/reuse';
import { renderSourcePanel } from './ui/panels/source';
import { scenarioBar } from './ui/scenario';
import { Store } from './ui/state';

/**
 * Two ways to read this lab, under one exhibit strip.
 *
 * GUIDED is the default: five scenes, one button on screen at a time, each
 * scene's result directly beneath its own action. EXPLORE is the six-panel lab,
 * unchanged, for a visitor who wants to drive it themselves. The strip above both
 * is EXPLORE's tab list: pressing a cell opens that exhibit in Explore, and no
 * cell is selected while the guided tour is on screen.
 *
 * Explore's panels render lazily, on first activation, and re-render afterwards
 * whenever the shared state changes. A tab that has never been opened has an
 * empty panel — which is what the accessibility gate asserts, so an empty panel
 * later means a renderer threw rather than "nothing to show yet".
 */
const PANELS: Record<string, (root: HTMLElement, store: Store) => void> = {
  source: renderSourcePanel,
  enroll: renderEnrollPanel,
  reliability: renderReliabilityPanel,
  cost: renderCostPanel,
  reuse: renderReusePanel,
  context: renderContextPanel,
};

const store = new Store();
const rendered = new Set<string>();
let mode: 'guided' | 'explore' = 'guided';
let activePanel = 'source';

function panelRoot(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`#panel-${name}`);
}

function render(name: string): void {
  if (name === 'challenge') {
    void mountChallenge();
    return;
  }
  const root = panelRoot(name);
  if (!root) return;
  PANELS[name](root, store);
  rendered.add(name);
}

function panelId(name: string): string {
  return name === 'challenge' ? 'challenge' : `panel-${name}`;
}

/** A tab is selected only while its panel is the one on screen; the tab stop stays on the active one. */
function markStrip(): void {
  for (const tab of document.querySelectorAll<HTMLButtonElement>('.tab-btn')) {
    const active = tab.dataset.panel === activePanel;
    tab.setAttribute('aria-selected', active && mode === 'explore' ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
  }
}

function activate(name: string): void {
  activePanel = name;
  if (mode !== 'explore') setMode('explore');
  markStrip();
  const activeId = panelId(name);
  for (const panel of document.querySelectorAll<HTMLElement>('.panel')) {
    panel.hidden = panel.id !== activeId;
  }
  if (!rendered.has(name)) render(name);
}

/** The scenario bar is the one surface that must never be stale. */
function renderScenario(): void {
  const slot = document.querySelector<HTMLElement>('#scenario-slot');
  if (!slot) return;
  const s = store.state;
  slot.replaceChildren(
    scenarioBar({
      scenarioId: s.scenarioId,
      codeId: s.codeId,
      skew: s.skew,
      ber: s.ber,
      device: s.device,
      onReset: () => {
        resetGuided();
        resetEnrollStep();
        void store.resetAll();
      },
    }),
  );
}

function renderGuidedRoot(): void {
  const root = document.querySelector<HTMLElement>('#guided');
  if (root) renderGuided(root, store);
}

function setMode(next: 'guided' | 'explore'): void {
  mode = next;
  const guided = document.querySelector<HTMLElement>('#guided');
  const explore = document.querySelector<HTMLElement>('#explore');
  const note = document.querySelector<HTMLElement>('#mode-note');
  if (guided) guided.hidden = next !== 'guided';
  if (explore) explore.hidden = next !== 'explore';
  for (const id of ['guided', 'explore'] as const) {
    const btn = document.querySelector<HTMLButtonElement>(`#mode-${id}`);
    btn?.setAttribute('aria-pressed', id === next ? 'true' : 'false');
  }
  if (note) {
    note.textContent =
      next === 'guided'
        ? 'Five steps, about ninety seconds. One thing to press at a time.'
        : 'Every exhibit, every control. The guided tour is still there if you want the short version.';
  }
  markStrip();
  if (next === 'guided') renderGuidedRoot();
  else if (!rendered.has(activePanel)) render(activePanel);
}

const challenge = document.querySelector<HTMLElement>('#challenge');
const challengeCallout = document.querySelector<HTMLAnchorElement>('.challenge-callout a');
if (!challenge || !challengeCallout) throw new Error('missing Challenge shell');
const challengePanel = challenge;

let challengeMount: Promise<void> | undefined;
function mountChallenge(): Promise<void> {
  if (challengeMount) return challengeMount;
  challengeMount = import('./student-challenge').then(({ mountDriftKeyChallenge }) => {
    challengePanel.replaceChildren();
    mountDriftKeyChallenge(challengePanel);
  });
  return challengeMount;
}

function openChallenge(): void {
  setMode('explore');
  activate('challenge');
}

function routeHash(): void {
  const legacy = location.hash === '#student-adversary' || location.hash === '#attack-challenge';
  if (legacy) history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
  if (legacy || location.hash === '#challenge' || location.hash.startsWith('#share=')) openChallenge();
  // Further reading had the address #lecture-reading before; a link to either one lands on it.
  if (location.hash === '#lecture-reading') history.replaceState(null, '', `${location.pathname}${location.search}#further-reading`);
  if (location.hash === '#further-reading') document.getElementById('further-reading')?.scrollIntoView({ block: 'start' });
}

function wireTabs(): void {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tab-btn')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', (event) => {
      const name = tab.dataset.panel ?? 'source';
      activate(name);
      // A pointer click brings the opened panel to just under the top bar (scroll-margin-top in
      // style.css). Enter, Space (a click with detail 0) and the arrow keys do not scroll, so the
      // focused tab stays in view.
      if (event.detail > 0) document.getElementById(panelId(name))?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
    tab.addEventListener('keydown', (event: KeyboardEvent) => {
      const target = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const next = tabs[target];
      next.focus();
      activate(next.dataset.panel ?? 'source');
    });
  });
}

document.querySelector('#mode-guided')?.addEventListener('click', () => setMode('guided'));
document.querySelector('#mode-explore')?.addEventListener('click', () => setMode('explore'));
challengeCallout.addEventListener('click', () => openChallenge());
window.addEventListener('hashchange', routeHash);

store.subscribe(() => {
  renderScenario();
  if (mode === 'guided') renderGuidedRoot();
  for (const name of rendered) render(name);
});

wireTabs();
resetEnrollStep();
resetGuided();
renderScenario();
renderGuidedRoot();
void store.enrolNow();
store.sampleAgain();
routeHash();
