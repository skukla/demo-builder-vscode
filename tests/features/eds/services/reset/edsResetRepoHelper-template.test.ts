/**
 * resetRepoToTemplate — what the bulk template reset is handed.
 *
 * Mutation testing (PL-22, batch MUT-07) found these unconstrained: the fstab
 * org/site, whether config.json rides the commit, the LKG pin and its fallback
 * to `main`, when canonical code patches are applied, when a skipped smart-404
 * install is surfaced through `report`, and the shape of the result. Every
 * assertion reads an argument handed to a collaborator or the returned value.
 */

import {
    RESET_RESULT,
    buildParams,
    installDefaults,
    mockGetLatestCommitSha,
    mocks,
    runReset,
} from './edsResetRepoHelper.testUtils';
import { plain } from '@/core/utils/plainText';
import type { CodePatchResult } from '@/features/eds/services/patches/codePatchRegistry';
import type { CodePatchSource } from '@/types/demoPackages';
import { createMockProject } from '../../../../helpers/projectFake';

const PATCH_SOURCE: CodePatchSource = {
    owner: 'adobe',
    repo: 'eds-demo-patches',
    path: 'families/isle5',
    lkgFile: 'families/isle5/last-known-good',
};
const LKG_SHA = 'abcdef0123456789abcdef0123456789abcdef01';
const HEAD_SHA = '0123456789abcdef0123456789abcdef01234567';
const PATCH_RESULT: CodePatchResult = { patchId: 'p1', target: 'head.html', applied: true };
const SMART_404_WARNING =
    '⚠️ Smart-404 handler not installed — product pages may not recover on first visit';

beforeEach(installDefaults);

describe('resetRepoToTemplate — the bulk template reset', () => {
    it('hands GitHub the template, the repo, fstab for the DA.live site and both config files', async () => {
        mocks.generateProjectConfigJson.mockReturnValue({ success: true, content: '{"cfg":1}' });
        const params = buildParams();

        const { resetMock, overrides, report, context, githubFileOps } = await runReset(params);

        expect(mocks.generateFstabContent).toHaveBeenCalledWith({ daLiveOrg: 'acme', daLiveSite: 'shop' });
        expect(mocks.generateProjectConfigJson).toHaveBeenCalledWith(params.project, context.logger);
        expect(resetMock).toHaveBeenCalledWith(
            'tpl-owner',
            'tpl-repo',
            'me',
            'shop',
            expect.any(Map),
            'main',
        );
        expect(overrides?.get('fstab.yaml')).toBe('mock-fstab');
        expect(overrides?.get('config.json')).toBe('{"cfg":1}');
        expect(overrides?.get('demo-config.json')).toBe('{"cfg":1}');
        expect(report).toHaveBeenCalledWith(1, 'Reset 20 files');
        expect(mocks.installQuickEdit).toHaveBeenCalledWith(githubFileOps, 'me', 'shop', context.logger);
    });

    it('carries the demo package description file through the reset for a project that saved one', async () => {
        // The reset replaces the tree with the template's; the file a Save wrote
        // is Demo Builder's to keep, like fstab.yaml (owner, 2026-09-14).
        const params = buildParams({
            project: createMockProject({ name: 'p', path: '/p', demoPackage: { fileSha: 'blob-1', savedAt: 'x' } }),
        });
        const file = { content: '{"kind":"demo","name":"Bodea"}\n', sha: 'blob-1' };

        const { overrides, getFileContent } = await runReset(params, undefined, file);

        expect(getFileContent).toHaveBeenCalledWith('me', 'shop', 'demo.demo-builder.json');
        expect(overrides?.get('demo.demo-builder.json')).toBe(file.content);
    });

    it('a saved package whose file is gone from the repository adds nothing', async () => {
        const params = buildParams({
            project: createMockProject({ name: 'p', path: '/p', demoPackage: { fileSha: 'blob-1', savedAt: 'x' } }),
        });

        const { overrides } = await runReset(params);

        expect(overrides?.has('demo.demo-builder.json')).toBe(false);
    });

    it('never reads the description file for a project without a package record', async () => {
        // A project built FROM an added demo takes the source's file with the rest of the tree.
        const { overrides, getFileContent } = await runReset(buildParams());

        // Narrowed 2026-10-03 (EDS-13f): the reset now reads package.json back to record
        // the boilerplate, so "no read at all" no longer stands in for "no description read".
        expect(getFileContent.mock.calls.map((call: unknown[]) => call[2])).not.toContain('demo.demo-builder.json');
        expect(overrides?.has('demo.demo-builder.json')).toBe(false);
    });

    it('leaves config.json out of the commit when generation fails, even if stale content is returned', async () => {
        mocks.generateProjectConfigJson.mockReturnValue({
            success: false,
            content: '{"stale":1}',
            error: plain('no backend'),
        });

        const { overrides } = await runReset(buildParams());

        expect(overrides?.has('config.json')).toBe(false);
        expect(overrides?.has('demo-config.json')).toBe(false);
    });

    it('leaves config.json out when generation succeeds without content', async () => {
        mocks.generateProjectConfigJson.mockReturnValue({ success: true });

        const { overrides } = await runReset(buildParams());

        expect(overrides?.has('config.json')).toBe(false);
    });

    it('pins a thin-layer storefront to the LKG sha read from the patches repo', async () => {
        mocks.readLkgSha.mockResolvedValue(LKG_SHA);

        const { resetMock, context } = await runReset(
            buildParams({ codePatchSource: PATCH_SOURCE }),
        );

        expect(mocks.readLkgSha).toHaveBeenCalledWith(
            { owner: 'adobe', repo: 'eds-demo-patches', lkgFile: PATCH_SOURCE.lkgFile },
            context.logger,
        );
        expect(resetMock.mock.calls[0][5]).toBe(LKG_SHA);
    });

    it('falls back to template main when the LKG is unreachable', async () => {
        mocks.readLkgSha.mockResolvedValue(undefined);

        const { resetMock } = await runReset(buildParams({ codePatchSource: PATCH_SOURCE }));

        expect(resetMock.mock.calls[0][5]).toBe('main');
    });

    it('never reads an LKG for a storefront without a code patch source', async () => {
        const { resetMock } = await runReset(buildParams());

        expect(mocks.readLkgSha).not.toHaveBeenCalled();
        expect(resetMock.mock.calls[0][5]).toBe('main');
    });

    it('returns the LKG it pinned to as the commit the repository now matches', async () => {
        mocks.readLkgSha.mockResolvedValue(LKG_SHA);

        const { result, resetMock } = await runReset(buildParams({ codePatchSource: PATCH_SOURCE }));

        expect(result.templateCommitSha).toBe(LKG_SHA);
        expect(resetMock.mock.calls[0][5]).toBe(result.templateCommitSha);
        expect(mockGetLatestCommitSha).not.toHaveBeenCalled();
    });

    it('pins a storefront without a code patch source to the template head it resolved, and returns it', async () => {
        mockGetLatestCommitSha.mockResolvedValue(HEAD_SHA);

        const { result, resetMock } = await runReset(buildParams());

        expect(mockGetLatestCommitSha).toHaveBeenCalledWith('tpl-owner', 'tpl-repo', 'main');
        expect(resetMock.mock.calls[0][5]).toBe(HEAD_SHA);
        expect(result.templateCommitSha).toBe(HEAD_SHA);
    });

    it('pins to the template head when the LKG is unreachable, and returns that head', async () => {
        mocks.readLkgSha.mockResolvedValue(undefined);
        mockGetLatestCommitSha.mockResolvedValue(HEAD_SHA);

        const { result, resetMock } = await runReset(buildParams({ codePatchSource: PATCH_SOURCE }));

        expect(resetMock.mock.calls[0][5]).toBe(HEAD_SHA);
        expect(result.templateCommitSha).toBe(HEAD_SHA);
    });

    it('resets onto main and returns no commit when the template head cannot be fetched', async () => {
        mockGetLatestCommitSha.mockRejectedValue(new Error('network down'));

        const { result, resetMock } = await runReset(buildParams());

        expect(resetMock.mock.calls[0][5]).toBe('main');
        expect(result.templateCommitSha).toBeUndefined();
    });

    it('applies canonical code patches into the override map before the bulk reset', async () => {
        mocks.applyCanonicalCodePatches.mockResolvedValue([PATCH_RESULT]);

        const { result, resetMock, context } = await runReset(
            buildParams({ codePatches: ['p1', 'p2'], codePatchSource: PATCH_SOURCE }),
        );

        expect(mocks.applyCanonicalCodePatches).toHaveBeenCalledWith(
            expect.any(Map),
            'tpl-owner',
            'tpl-repo',
            ['p1', 'p2'],
            PATCH_SOURCE,
            context.logger,
            expect.any(String),
        );
        // Targets read at the SAME ref the reset commits, never Adobe's latest (EDS-51).
        expect(mocks.applyCanonicalCodePatches.mock.calls[0][6]).toBe(resetMock.mock.calls[0][5]);
        // The SAME map, so patched canonical files land in the one atomic commit.
        expect(mocks.applyCanonicalCodePatches.mock.calls[0][0]).toBe(resetMock.mock.calls[0][4]);
        expect(mocks.applyCanonicalCodePatches.mock.invocationCallOrder[0]).toBeLessThan(
            resetMock.mock.invocationCallOrder[0],
        );
        expect(result).toEqual({
            filesReset: RESET_RESULT.fileCount,
            resetCommitSha: RESET_RESULT.commitSha,
            canonicalCodePatchResults: [PATCH_RESULT],
            // Whether the build step's fixes landed is storefrontUpToDate.test's to say.
            buildComplete: expect.any(Boolean),
            publishedConfigs: {},
        });
    });

    it('answers with the settings config.json was generated from, whatever the project is given after', async () => {
        const backend = { SCOPE: 'published' };
        const project = createMockProject({ name: 'p', path: '/p', componentConfigs: { backend } });
        mocks.generateProjectConfigJson.mockImplementation(() => {
            const answer = { success: true, content: JSON.stringify(project.componentConfigs) };
            // A Configure save lands while the reset runs, in place and then by a new object.
            backend.SCOPE = 'saved later';
            project.componentConfigs = {};
            return answer;
        });

        const { result, overrides } = await runReset(buildParams({ project }));

        expect(JSON.parse(overrides?.get('config.json') ?? '')).toEqual({ backend: { SCOPE: 'published' } });
        expect(result.publishedConfigs).toEqual({ backend: { SCOPE: 'published' } });
    });

    it('applies nothing for an empty patch list, even with a source configured', async () => {
        const { result } = await runReset(
            buildParams({ codePatches: [], codePatchSource: PATCH_SOURCE }),
        );

        expect(mocks.applyCanonicalCodePatches).not.toHaveBeenCalled();
        expect(result.canonicalCodePatchResults).toBeUndefined();
    });

    it('applies nothing for patch ids without a source to read them from', async () => {
        const { result } = await runReset(buildParams({ codePatches: ['p1'] }));

        expect(mocks.applyCanonicalCodePatches).not.toHaveBeenCalled();
        expect(result.canonicalCodePatchResults).toBeUndefined();
    });

    it('surfaces a skipped smart-404 install through report when BYOM is on', async () => {
        // No 404.html in this storefront: the script has nowhere to go.
        const { report } = await runReset(
            buildParams({ byomOverlayUrl: 'https://overlay.example.test/render-pdp' }),
        );

        expect(report).toHaveBeenCalledWith(1, SMART_404_WARNING);
    });

    it('says nothing when the smart-404 handler installed', async () => {
        const notFound = '<html><head><script nonce="aem">window.isErrorPage = true;</script></head><body></body></html>';
        const head = '<script nonce="aem" src="/scripts/aem.js" type="module"></script>\n';

        const { report, githubFileOps } = await runReset(
            buildParams({ byomOverlayUrl: 'https://overlay.example.test/render-pdp' }),
            undefined,
            undefined,
            { '404.html': notFound, 'head.html': head },
        );

        expect(report).not.toHaveBeenCalledWith(1, SMART_404_WARNING);
        // Against the configured overlay and the project's DA.live site, and, since reset has
        // just installed inspector tagging, with the Inspector loader in head.html.
        expect(githubFileOps.createOrUpdateFile).toHaveBeenCalledWith(
            'me', 'shop', '404.html',
            expect.stringContaining('https://overlay.example.test/prepublish-pdp?org=acme&site=shop&path='),
            expect.any(String), '404.html-sha',
        );
        expect(githubFileOps.createOrUpdateFile).toHaveBeenCalledWith(
            'me', 'shop', 'head.html', expect.stringContaining('Demo Inspector loader (Demo Builder)'),
            expect.any(String), 'head.html-sha',
        );
    });

    it('says nothing about smart-404 when BYOM is off', async () => {
        const { report } = await runReset(buildParams());

        expect(report).not.toHaveBeenCalledWith(1, SMART_404_WARNING);
    });

    it('carries no boilerplate when the repository has no package.json to read it from', async () => {
        const { result, getFileContent } = await runReset(buildParams());

        expect(getFileContent).toHaveBeenCalledWith('me', 'shop', 'package.json', undefined);
        expect('boilerplate' in result).toBe(false);
    });
});

describe('resetRepoToTemplate — patched files are the version the reset commits (EDS-51)', () => {
    it('reads patch targets at the resolved commit, not the branch', async () => {
        mockGetLatestCommitSha.mockResolvedValue(HEAD_SHA);
        mocks.applyCanonicalCodePatches.mockResolvedValue([]);

        const { resetMock } = await runReset(
            buildParams({ codePatches: ['p1'], codePatchSource: PATCH_SOURCE }),
        );

        expect(resetMock.mock.calls[0][5]).toBe(HEAD_SHA);
        expect(mocks.applyCanonicalCodePatches.mock.calls[0][6]).toBe(HEAD_SHA);
    });
});
