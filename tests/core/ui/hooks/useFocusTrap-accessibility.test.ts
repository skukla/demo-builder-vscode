import { renderHook } from '@testing-library/react';
import { useFocusTrap } from '@/core/ui/hooks/useFocusTrap';
import {
    createTestContainer,
    cleanupTestContainer,
    waitForEffectExecution,
    createTabEvent,
    cleanupTests,
} from './useFocusTrap.testUtils';

/**
 * Tests for useFocusTrap hook - Accessibility
 *
 * Coverage:
 * - ✅ Focusable element detection (disabled, tabindex, custom selectors)
 * - ✅ Real-world scenarios (modal-like structures)
 */
describe('useFocusTrap - Accessibility', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
        ({ container } = createTestContainer());
    });

    afterEach(() => {
        cleanupTestContainer(container);
        cleanupTests();
    });

    describe('focusable elements', () => {
        /**
         * Turns the trap on with auto-focus over `container` and returns the
         * element it focused, which is the first one it counts as focusable.
         */
        async function firstFocused(focusableSelector?: string): Promise<Element | null> {
            const { result, rerender } = renderHook(
                ({ enabled }) => useFocusTrap({ enabled, autoFocus: true, focusableSelector }),
                { initialProps: { enabled: false } },
            );
            result.current.current = container;
            rerender({ enabled: true });
            await waitForEffectExecution();
            return document.activeElement;
        }

        function button(label: string): HTMLButtonElement {
            const el = document.createElement('button');
            el.textContent = label;
            return el;
        }

        it('excludes disabled buttons', async () => {
            container.innerHTML = '';
            const disabledButton = button('Disabled');
            disabledButton.disabled = true;
            const next = button('Next');
            container.append(disabledButton, next);

            expect(await firstFocused()).toBe(next);
        });

        it('excludes elements with tabindex="-1"', async () => {
            container.innerHTML = '';
            const excludedButton = button('Skipped');
            excludedButton.setAttribute('tabindex', '-1');
            const next = button('Next');
            container.append(excludedButton, next);

            expect(await firstFocused()).toBe(next);
        });

        it('includes input elements', async () => {
            container.innerHTML = '';
            const input = document.createElement('input');
            container.append(input, button('After'));

            expect(await firstFocused()).toBe(input);
        });

        it('respects custom focusable selector', async () => {
            container.innerHTML = '';
            const customElement = document.createElement('div');
            customElement.setAttribute('data-focusable', 'true');
            customElement.setAttribute('tabindex', '0');
            // The default selector would pick this button first.
            container.append(button('Default pick'), customElement);

            expect(await firstFocused('[data-focusable="true"]')).toBe(customElement);
        });
    });

    describe('real-world scenarios', () => {
        it('works with modal-like structure', async () => {
            container.innerHTML = '';

            // Modal with header, body, footer
            const closeButton = document.createElement('button');
            closeButton.textContent = 'Close';

            const input = document.createElement('input');
            input.type = 'text';

            const cancelButton = document.createElement('button');
            cancelButton.textContent = 'Cancel';

            const confirmButton = document.createElement('button');
            confirmButton.textContent = 'Confirm';

            container.appendChild(closeButton);
            container.appendChild(input);
            container.appendChild(cancelButton);
            container.appendChild(confirmButton);

            const { result, rerender } = renderHook(
                ({ enabled }) => useFocusTrap({ enabled, autoFocus: true }),
                { initialProps: { enabled: false } }
            );

            result.current.current = container;

            // Force effect to re-run with container now set by toggling enabled
            rerender({ enabled: true });

            // Wait for effect to execute
            await waitForEffectExecution();

            // Focus last button (Confirm)
            confirmButton.focus();

            const tabEvent = createTabEvent(false);

            const preventDefaultSpy = jest.spyOn(tabEvent, 'preventDefault');

            container.dispatchEvent(tabEvent);

            // Should trap focus
            expect(preventDefaultSpy).toHaveBeenCalled();
        });
    });
});
