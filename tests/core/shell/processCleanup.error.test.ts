/**
 * Unit Tests for ProcessCleanup - Error Handling
 *
 * Tests error handling for permission denied, invalid PIDs,
 * and other error conditions using SAFE MOCKING (no system process killing).
 */

import { ProcessCleanup } from '@/core/shell/processCleanup';
import { spawn } from 'child_process';
import { once } from 'events';

// Mock logger to capture error logs
// Create mock functions inside the factory to avoid hoisting issues

/**
 * These suites drive REAL child processes, and `killProcessTree` observes exits
 * by POLLING on a 100ms (TIMEOUTS.POLL.PROCESS_CHECK) `setTimeout` chain. Node
 * timers fire at *least* after their delay, so under the full suite's worker
 * contention a loop that resolves in one or two ticks when idle can stretch far
 * longer. Jest's default 10s cap then trips on tests that are behaving correctly.
 *
 * Hence the raised timeout — it buys scheduler headroom, it does NOT slow a
 * healthy run (these finish in ~100-200ms in band).
 */
jest.setTimeout(30_000);

describe('ProcessCleanup - Error Handling', () => {
    let processCleanup: ProcessCleanup;
    let originalKill: typeof process.kill;
    const spawnedProcesses: ReturnType<typeof spawn>[] = [];

    beforeEach(() => {
        jest.clearAllMocks();
        processCleanup = new ProcessCleanup();
        originalKill = process.kill;
    });

    afterEach(async () => {
        // Restore original process.kill first
        process.kill = originalKill;

        // Clean up any spawned processes
        for (const child of spawnedProcesses) {
            if (child.pid) {
                try {
                    process.kill(child.pid, 'SIGKILL');
                } catch {
                    // Process already exited - ignore
                }
            }
        }
        // Wait for each child to actually go, rather than giving them 50ms and
        // hoping. A survivor here leaks into the next test's PID space.
        await Promise.all(
            spawnedProcesses.map((child) =>
                child.exitCode !== null || child.signalCode !== null
                    ? Promise.resolve()
                    : once(child, 'exit').catch(() => undefined)
            )
        );
        spawnedProcesses.length = 0;
    });

    describe('Permission Denied Errors (Mocked)', () => {
        it('should handle EPERM error gracefully', async () => {
            // Given: Mock process.kill to throw EPERM
            process.kill = jest.fn().mockImplementation(() => {
                const error: any = new Error('Operation not permitted');
                error.code = 'EPERM';
                throw error;
            });

            const testPid = 12345;

            // When/Then: Should propagate the EPERM error from tree-kill
            await expect(processCleanup.killProcessTree(testPid, 'SIGTERM')).rejects.toThrow(
                /Operation not permitted|EPERM/
            );
        });

        it('should propagate permission error details', async () => {
            // Given: Mock EPERM error
            process.kill = jest.fn().mockImplementation(() => {
                const error: any = new Error('EPERM: operation not permitted');
                error.code = 'EPERM';
                throw error;
            });

            const testPid = 12345;

            // When: Kill fails
            // The REJECTION is the claim. Captured with .then(resolve, reject) and
            // asserted outside any catch, so the assertions always run — inside a
            // catch they are skipped entirely if the call ever stops throwing, and
            // `fail()` in the try is the only thing that was noticing.
            const error = await processCleanup.killProcessTree(testPid, 'SIGTERM').then(
                () => {
                    throw new Error('expected a rejection, but the call resolved');
                },
                (caught: unknown) => caught as NodeJS.ErrnoException,
            );
            // Then: Error should contain EPERM details
            expect(error.message).toMatch(/EPERM|operation not permitted/i);
            expect(error.code).toBe('EPERM');
        });
    });

    describe('Invalid PID Handling', () => {
        // NOTE: PID -1 and 0 are special on Unix:
        // - PID -1: sends signal to ALL processes the user can signal (DANGEROUS)
        // - PID 0: sends signal to current process group (would kill Jest!)
        // These are tested with mocked process.kill to avoid killing the test runner.

        it('should handle negative PID safely', async () => {
            // Given: Negative PID (would kill all processes on Unix!)
            // Mock process.kill to prevent actual signal sending
            process.kill = jest.fn().mockImplementation(() => {
                // Simulate ESRCH (no such process) for safety
                const error: any = new Error('No such process');
                error.code = 'ESRCH';
                throw error;
            });

            const invalidPid = -1;

            // When/Then: Should resolve (implementation handles ESRCH as "already dead")
            await expect(
                processCleanup.killProcessTree(invalidPid)
            ).resolves.toBeUndefined();
        });

        it('should handle zero PID safely', async () => {
            // Given: Zero PID (would kill process group on Unix!)
            // Mock process.kill to prevent actual signal sending
            process.kill = jest.fn().mockImplementation(() => {
                const error: any = new Error('No such process');
                error.code = 'ESRCH';
                throw error;
            });

            const zeroPid = 0;

            // When/Then: Should resolve safely
            await expect(
                processCleanup.killProcessTree(zeroPid)
            ).resolves.toBeUndefined();
        });

        it('should handle very large PID', async () => {
            // Given: Very large PID (likely doesn't exist) - safe to test
            const largePid = 2147483647; // Max 32-bit int

            // When/Then: Should resolve (process doesn't exist)
            await expect(
                processCleanup.killProcessTree(largePid)
            ).resolves.toBeUndefined();
        });
    });

    // When tree-kill is unavailable: processCleanup-decisions.test.ts ('the fallback
    // path'). tree-kill is installed here, so a test in this file cannot reach it.

    describe('Process Exit Race Conditions', () => {
        it('should handle rapid kill calls on same PID', async () => {
            // Given: Single process
            const childProcess = spawn('sleep', ['10']);
            spawnedProcesses.push(childProcess);
            const pid = childProcess.pid!;

            // When: Multiple simultaneous kill attempts
            const promises = [
                processCleanup.killProcessTree(pid),
                processCleanup.killProcessTree(pid),
                processCleanup.killProcessTree(pid),
            ];

            // Then: All should resolve without error
            await expect(Promise.all(promises)).resolves.toBeDefined();

            expect(() => process.kill(pid, 0)).toThrow();
        });
    });

    // Real SIGTERM and SIGKILL kills: processCleanup.test.ts.

    describe('Cleanup During Errors (Mocked)', () => {
        // ONE test where there were two. 'should clean up polling intervals on
        // error' and 'should clean up timeouts on error' had byte-identical bodies
        // and neither asserted anything, so neither could tell an interval from a
        // timeout — or a cleanup from a leak. This suite runs on REAL timers, so
        // `jest.getTimerCount()` is unavailable here; the interval-vs-timeout
        // distinction is checked in processCleanup.mocked.test.ts, which uses fake
        // timers and counts them. What IS checkable here is the error path itself.
        it('rejects with the underlying error when the kill is refused', async () => {
            process.kill = jest.fn().mockImplementation(() => {
                const error: any = new Error('EPERM: permission denied');
                error.code = 'EPERM';
                throw error;
            });

            const testPid = 12345;

            await expect(
                processCleanup.killProcessTree(testPid, 'SIGTERM')
            ).rejects.toThrow(/EPERM/);

            // A leaked interval keeps the event loop alive past the test; jest
            // reports it as an open handle after the run rather than failing here.
            await new Promise(resolve => setTimeout(resolve, 100));
        });
    });

    // The error code is checked by 'should propagate permission error details' above.
    describe('Error Message Quality', () => {
        it('should propagate original error message', async () => {
            // Given: Mock error with specific message
            process.kill = jest.fn().mockImplementation(() => {
                const error: any = new Error('EPERM: operation not permitted');
                error.code = 'EPERM';
                throw error;
            });

            const testPid = 12345;

            // The REJECTION is the claim. Captured with .then(resolve, reject) and
            // asserted outside any catch, so the assertions always run — inside a
            // catch they are skipped entirely if the call ever stops throwing, and
            // `fail()` in the try is the only thing that was noticing.
            const error = await processCleanup.killProcessTree(testPid, 'SIGTERM').then(
                () => {
                    throw new Error('expected a rejection, but the call resolved');
                },
                (caught: unknown) => caught as NodeJS.ErrnoException,
            );
            // Then: Error should contain original message
            expect(error.message).toContain('EPERM');
            expect(error.message).toMatch(/operation not permitted|permission denied/i);
        });
    });
});
