import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cellKey, parseAppState } from '@/domain';
import { generate, validate } from '@/engine';
import sampleJson from '../../data/sample-2027-01.json';
import {
  createProxyAiClient,
  explainIssue,
  isAiEnabled,
  parseChangeRequest,
  previewChangeRequest,
  readAiConfig,
  type AiClient,
} from '@/ai';
import { rosterStore } from '@/ui/store';
import { StoreProvider } from '@/ui/StoreContext';
import { App } from '@/ui/App';

function makeGeneratedSample() {
  return generate(parseAppState(sampleJson), 11);
}

describe('Phase 6.2 AI assist (mocked client)', () => {
  afterEach(() => {
    rosterStore.getState().resetSample();
    rosterStore.getState().setView('roster');
  });

  it('defaults AI disabled unless VITE_AI_ENABLED is explicitly true', () => {
    expect(isAiEnabled({})).toBe(false);
    expect(isAiEnabled({ VITE_AI_ENABLED: 'false' })).toBe(false);
    expect(isAiEnabled({ VITE_AI_ENABLED: 'true' })).toBe(true);
    expect(
      readAiConfig({ VITE_AI_ENABLED: 'false', VITE_AI_PROXY_URL: 'http://localhost:9999' }),
    ).toEqual({
      enabled: false,
      proxyUrl: 'http://localhost:9999',
    });
  });

  it('parseChangeRequest validates Operation[] via Zod and rejects unknown entities or invalid payloads', async () => {
    const state = makeGeneratedSample();
    const validClient: AiClient = {
      parseOperations: vi.fn().mockResolvedValue({
        operations: [{ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' }],
      }),
      explainText: vi.fn(),
    };

    const ops = await parseChangeRequest(
      'Rahul Desai is on leave on 2027-01-13',
      state,
      validClient,
    );
    expect(ops).toEqual([{ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' }]);

    const fencedJsonClient: AiClient = {
      parseOperations: vi
        .fn()
        .mockResolvedValue(
          '```json\n{"operations":[{"kind":"SwapOff","employeeId":"E01","from":"2027-01-05","to":"2027-01-06"}]}\n```',
        ),
      explainText: vi.fn(),
    };
    const swapOps = await parseChangeRequest('Swap E01 off', state, fencedJsonClient);
    expect(swapOps).toEqual([
      { kind: 'SwapOff', employeeId: 'E01', from: '2027-01-05', to: '2027-01-06' },
    ]);

    const badDateClient: AiClient = {
      parseOperations: vi.fn().mockResolvedValue({
        operations: [{ kind: 'AddLeave', employeeId: 'E15', date: '13-01-2027', type: 'L' }],
      }),
      explainText: vi.fn(),
    };
    await expect(parseChangeRequest('bad date', state, badDateClient)).rejects.toThrow();

    const unknownEmpClient: AiClient = {
      parseOperations: vi.fn().mockResolvedValue({
        operations: [{ kind: 'AddLeave', employeeId: 'E999', date: '2027-01-13', type: 'L' }],
      }),
      explainText: vi.fn(),
    };
    await expect(parseChangeRequest('unknown emp', state, unknownEmpClient)).rejects.toThrow(
      /E999/,
    );
  });

  it('previewChangeRequest simulates ops via applyChange on a copy without mutating source state', async () => {
    const state = makeGeneratedSample();
    const snapshotBefore = JSON.stringify(state);

    const client: AiClient = {
      parseOperations: vi.fn().mockResolvedValue({
        operations: [{ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' }],
      }),
      explainText: vi.fn(),
    };

    const ops = await parseChangeRequest('Rahul leave Wed 13 Jan', state, client);
    const preview = previewChangeRequest(ops, state);

    expect(JSON.stringify(state)).toBe(snapshotBefore);
    expect(state.roster[cellKey('E15', '2027-01-13')]).not.toBe('L');
    expect(preview.next.roster[cellKey('E15', '2027-01-13')]).toBe('L');
    expect(preview.affectedDates).toEqual(['2027-01-13']);
    expect(preview.newIssues.filter((i) => i.category === 'Coverage')).toHaveLength(2);
  });

  it('explainIssue returns a 2-sentence plain-language explanation', async () => {
    const state = makeGeneratedSample();
    const withLeave = previewChangeRequest(
      [{ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' }],
      state,
    ).next;
    const issues = validate(withLeave);
    const gap = issues.find((i) => i.category === 'Coverage');
    expect(gap).toBeDefined();

    const client: AiClient = {
      parseOperations: vi.fn(),
      explainText: vi
        .fn()
        .mockResolvedValue(
          'Rahul Desai is on leave on 2027-01-13, leaving Urban Weave below its required headcount of 1. Assign a trained same-pod backup or swap weekly offs to restore mandatory client coverage. Third extra sentence that should be trimmed.',
        ),
    };

    const explanation = await explainIssue(gap!, client);
    expect(explanation).toBe(
      'Rahul Desai is on leave on 2027-01-13, leaving Urban Weave below its required headcount of 1. Assign a trained same-pod backup or swap weekly offs to restore mandatory client coverage.',
    );
  });

  it('createProxyAiClient sends parse and explain requests to proxy without API keys', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        operations: [{ kind: 'RemoveLeave', employeeId: 'E15', date: '2027-01-13' }],
      }),
    }) as unknown as typeof fetch;

    const client = createProxyAiClient('http://localhost:8787', mockFetch);
    const result = await client.parseOperations('Remove leave for E15 on 2027-01-13');
    expect(result).toEqual({
      operations: [{ kind: 'RemoveLeave', employeeId: 'E15', date: '2027-01-13' }],
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8787/api/parse',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('keeps UI identical when AI is disabled (no AI card or Explain button rendered)', () => {
    rosterStore.getState().setView('changes');
    const htmlChangesBase = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(htmlChangesBase).not.toContain('AI change assistant');

    rosterStore
      .getState()
      .applyOp({ kind: 'AddLeave', employeeId: 'E15', date: '2027-01-13', type: 'L' });
    rosterStore.getState().setView('issues');
    const htmlIssuesBase = renderToStaticMarkup(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    expect(htmlIssuesBase).not.toContain('Explain with AI');

    rosterStore.getState().setView('changes');
    const htmlChangesEnabled = renderToStaticMarkup(
      <StoreProvider>
        <App aiEnabled />
      </StoreProvider>,
    );
    expect(htmlChangesEnabled).toContain('AI change assistant');
    expect(htmlChangesEnabled).toContain('Preview AI change');

    rosterStore.getState().setView('issues');
    const htmlIssuesEnabled = renderToStaticMarkup(
      <StoreProvider>
        <App aiEnabled />
      </StoreProvider>,
    );
    expect(htmlIssuesEnabled).toContain('Explain with AI');
  });
});
