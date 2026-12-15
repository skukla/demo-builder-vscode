/**
 * useConfigureFieldValues — values saved elsewhere while Configure is open (AI-101).
 *
 * An agent saves the project while the SC has Configure open, and the screen shows the agent's
 * values at once (owner, 2026-12-15). Each field the SC has not edited takes the new value; a field
 * they have edited keeps theirs and still counts as a change Save will send.
 */

import { act } from '@testing-library/react';
import { render, textField, urlField } from './useConfigureFieldValues.testUtils';

const OPENED = {
    headless: { ADOBE_COMMERCE_URL: 'https://opened.test', STORE_CODE: 'default' },
};
const SAVED_ELSEWHERE = {
    headless: { ADOBE_COMMERCE_URL: 'https://agent.test', STORE_CODE: 'agent_store' },
};

describe('useConfigureFieldValues, after a save made elsewhere', () => {
    it('shows the new value in every field the SC has not edited', () => {
        const { result, rerender } = render(OPENED);

        rerender({ existingEnvValues: SAVED_ELSEWHERE });

        expect(result.current.componentConfigs).toStrictEqual(SAVED_ELSEWHERE);
        expect(result.current.configChanges).toStrictEqual({});
    });

    it("keeps the SC's value in a field they edited, still to be saved", () => {
        const { result, rerender } = render(OPENED);
        act(() => result.current.updateField(textField, 'mine'));

        rerender({ existingEnvValues: SAVED_ELSEWHERE });

        expect(result.current.componentConfigs.headless).toStrictEqual({
            ADOBE_COMMERCE_URL: 'https://agent.test',
            STORE_CODE: 'mine',
        });
        expect(result.current.configChanges).toStrictEqual({ headless: { STORE_CODE: 'mine' } });
    });

    it('keeps a field the SC cleared cleared', () => {
        const { result, rerender } = render(OPENED);
        act(() => result.current.updateField(urlField, ''));

        rerender({ existingEnvValues: SAVED_ELSEWHERE });

        expect(result.current.getFieldValue(urlField)).toBe('');
        expect(result.current.configChanges).toStrictEqual({
            headless: { ADOBE_COMMERCE_URL: '' },
        });
    });

    it("has nothing to save when the SC's edit is what was saved elsewhere", () => {
        const { result, rerender } = render(OPENED);
        act(() => result.current.updateField(textField, 'agent_store'));

        rerender({ existingEnvValues: SAVED_ELSEWHERE });

        expect(result.current.configChanges).toStrictEqual({});
    });
});
