/**
 * Why the project's Commerce store could not be opened, in our words (PL-124 slice 5): the signed
 * client's refusal is written for agents, so the SC reads our stem and a cause only when it is known.
 */

import { storeRefused } from '@/features/data-installer/services/demoBuilderEngine/storeAccess';

describe('storeRefused: why the store could not be opened', () => {
    it('tells the SC to sign in when the refusal says sign-in is required, never the agent tool names', () => {
        const said = storeRefused(
            'Error: Adobe sign-in required. Check get_auth_status, then sign_in(provider:"adobe", confirm:true) once the user agrees.'
        );

        expect(said).toBe(
            "Demo Builder couldn't open this project's Commerce store: Sign in to Adobe, then try again."
        );
        expect(said).not.toContain('get_auth_status');
    });

    it("follows the stem with a cause the translator knows (Commerce's own status)", () => {
        expect(storeRefused('Commerce answered 503 for V1/store/websites: {}')).toBe(
            "Demo Builder couldn't open this project's Commerce store: Commerce ran into a problem."
        );
    });

    it('says what failed alone for a refusal it does not know', () => {
        expect(storeRefused('Error: this project has no ACCS Commerce endpoint configured.')).toBe(
            "Demo Builder couldn't open this project's Commerce store."
        );
    });
});
