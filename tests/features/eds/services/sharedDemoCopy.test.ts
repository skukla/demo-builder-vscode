/**
 * keepOwnCopy — the one fork the extension makes for a colleague's demo,
 * shared by the add and the change-source commits.
 */

import { COPY_FAILED, isAddedDemo, keepOwnCopy } from '@/features/eds/services/sharedDemoCopy';
import { makeAddedDemo } from '../../../helpers/demoPackageFixtures';
import { createMockLogger } from '../../../helpers/loggerFake';

const ROBIN = makeAddedDemo();
const validateToken = jest.fn();
const createFork = jest.fn();
const setTemplateFlag = jest.fn();
const services = { tokenService: { validateToken }, repoOperations: { createFork, setTemplateFlag } };

beforeEach(() => {
    jest.clearAllMocks();
    validateToken.mockResolvedValue({ valid: true, user: { login: 'steve' } });
    setTemplateFlag.mockResolvedValue(undefined);
});

describe('keepOwnCopy', () => {
    it('forks into the signed-in account, flags the fork as a template, and answers the row that reads from it', async () => {
        createFork.mockResolvedValue({ fullName: 'steve/isle5-demo', defaultBranch: 'main' });

        const outcome = await keepOwnCopy(ROBIN, services, createMockLogger());

        expect(createFork).toHaveBeenCalledWith('robin', 'isle5-demo');
        expect(setTemplateFlag).toHaveBeenCalledWith('steve', 'isle5-demo');
        expect(outcome).toEqual({
            row: { ...ROBIN, source: { owner: 'steve', repo: 'isle5-demo', branch: 'main' } },
            forkedTo: 'steve/isle5-demo',
        });
    });

    it("answers the SC's own repository unchanged, whatever the case of the login", async () => {
        validateToken.mockResolvedValue({ valid: true, user: { login: 'ROBIN' } });

        expect(await keepOwnCopy(ROBIN, services, createMockLogger())).toEqual({ row: ROBIN });
        expect(createFork).not.toHaveBeenCalled();
    });

    it('shrugs when the template flag is refused, and reports a fork GitHub refused', async () => {
        createFork.mockResolvedValueOnce({ fullName: 'steve/isle5-demo', defaultBranch: 'main' });
        setTemplateFlag.mockRejectedValueOnce(new Error('nope'));
        expect('row' in (await keepOwnCopy(ROBIN, services, createMockLogger()))).toBe(true);

        createFork.mockRejectedValueOnce(new Error('403'));
        expect(await keepOwnCopy(ROBIN, services, createMockLogger())).toEqual({ error: COPY_FAILED });
    });
});

describe('isAddedDemo', () => {
    it('accepts a row with a kind, a name, a source and a storefront kind, and nothing less', () => {
        expect(isAddedDemo(ROBIN)).toBe(true);
        expect(isAddedDemo({ ...ROBIN, storefrontKind: 'weird' })).toBe(false);
        expect(isAddedDemo({ ...ROBIN, source: { owner: 'robin' } })).toBe(false);
        expect(isAddedDemo(null)).toBe(false);
    });
});
