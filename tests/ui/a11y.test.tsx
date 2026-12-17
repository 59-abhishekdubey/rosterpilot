import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/ui/App';
import { CellPopover } from '@/ui/components/CellPopover';
import { Modal } from '@/ui/components/Modal';
import { loadAppFromIndexedDb, saveAppToIndexedDb } from '@/ui/indexedDb';
import { rosterStore, type ViewId } from '@/ui/store';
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
    expect(html).toContain('aria-label="Print or export PDF"');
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

  it('UI-1: renders inline SVGs instead of ✕, ★, ●, and ✓ text glyphs across views and dialogs', () => {
    const glyphRe = /[✕★●✓]/;
    const views: ViewId[] = ['roster', 'coverage', 'calendar', 'settings'];
    for (const v of views) {
      rosterStore.getState().setView(v);
      const html = renderToStaticMarkup(
        <StoreProvider>
          <App />
        </StoreProvider>,
      );
      expect(glyphRe.test(html)).toBe(false);
      expect(html).toContain('<svg');
    }

    const modalHtml = renderToStaticMarkup(
      <Modal title="Check glyphs" onClose={() => {}}>
        <p>Body</p>
      </Modal>,
    );
    expect(glyphRe.test(modalHtml)).toBe(false);
    expect(modalHtml).toContain('aria-label="Close dialog"');
    expect(modalHtml).toContain('<svg');

    const popHtml = renderToStaticMarkup(
      <StoreProvider>
        <CellPopover
          target={{ kind: 'emp', employeeId: 'E01', date: '2027-01-04', x: 100, y: 100 }}
          onClose={() => {}}
          onOpenFix={() => {}}
        />
      </StoreProvider>,
    );
    expect(glyphRe.test(popHtml)).toBe(false);
    expect(popHtml).toContain('<svg');
  });

  it('UI-2: top header keeps Generate roster on one row without wrapping when Undo appears', () => {
    rosterStore
      .getState()
      .applyOp({ kind: 'SetStatus', employeeId: 'E01', date: '2027-01-04', status: 'WO' });
    const html = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(html).toContain('Undo');
    expect(html).toContain('Generate roster');
    expect(html).toContain('class="hide-md"');

    const css = readFileSync(join(process.cwd(), 'src/ui/styles.css'), 'utf8');
    expect(css).toMatch(/\.top\s*\{[^}]*flex-wrap:\s*nowrap/);
  });
});
