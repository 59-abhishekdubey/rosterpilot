import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/ui/App';
import { Modal } from '@/ui/components/Modal';
import { loadAppFromIndexedDb, saveAppToIndexedDb } from '@/ui/indexedDb';
import { rosterStore } from '@/ui/store';
import { StoreProvider } from '@/ui/StoreContext';

describe('Phase 7 hardening: accessibility, print/PDF export, and IndexedDB fallback', () => {
  afterEach(() => {
    rosterStore.getState().resetSample();
    rosterStore.getState().setView('roster');
  });

  it('renders skip-link, ARIA landmarks, aria-current nav state, and Print / PDF export control', () => {
    const html = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );

    expect(html).toContain('class="skip-link" href="#main-content"');
    expect(html).toContain('<main id="main-content" tabindex="-1">');
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('Print / PDF');
  });

  it('renders Modal with accessible dialog semantics (role, aria-modal, aria-labelledby, focus target)', () => {
    const modalHtml = renderToStaticMarkup(
      <Modal title="Confirm action" onClose={() => {}}>
        <p>Body</p>
      </Modal>,
    );

    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('aria-modal="true"');
    expect(modalHtml).toContain('aria-labelledby=');
    expect(modalHtml).toContain('tabindex="-1"');
    expect(modalHtml).toContain('aria-label="Close dialog"');
  });

  it('handles missing indexedDB gracefully in non-browser environments', async () => {
    expect(await loadAppFromIndexedDb()).toBeNull();
    expect(await saveAppToIndexedDb(rosterStore.getState().app)).toBe(false);
  });
});
