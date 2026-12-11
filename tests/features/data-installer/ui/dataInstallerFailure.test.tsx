/**
 * What a failure says, and whether it offers settings. A failure whose message sends the SC to a
 * setting carries that setting's id and gets an Open Settings button that opens it (owner rule,
 * release test 1.4, 2026-11-16). The surface that speaks for the one list (`unreachableTitle`)
 * names datapacks, never the Data Installer: that failure is the datapack store's.
 */

import '../../../helpers/webviewClientMock';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { renderDataInstallerFailure } from '@/features/data-installer/ui/dataInstallerFailure';
import { ErrorCode } from '@/types/errorCodes';
import { plain, type PlainText } from '@/core/utils/plainText';

const ADDRESS = 'demoBuilder.dataInstaller.apiBaseUrl';
// A handler's answer is plain words already (PL-124 slice 5), so the screen shows it as it is.
const refused = (message: PlainText, setting?: string) => ({ message, code: ErrorCode.AUTH_FORBIDDEN, ...(setting ? { setting } : {}) });
const unconfigured = (message: PlainText, setting?: string) => ({ message, code: ErrorCode.INVALID_OPERATION, ...(setting ? { setting } : {}) });
const TITLE = plain("Datapacks Aren't Available");

describe('renderDataInstallerFailure, a surface about datapacks', () => {
    beforeEach(() => jest.clearAllMocks());

    it('shows a refused sign-in in its own words, with Open Settings opening the setting it names', () => {
        render(renderDataInstallerFailure(refused(plain('Its address in Settings may be wrong.'), ADDRESS), jest.fn()));

        expect(screen.getByText('Sign-In Not Accepted')).toBeInTheDocument();
        expect(screen.getByText('Its address in Settings may be wrong.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
        expect(webviewClient.postMessage).toHaveBeenCalledWith('open-setting', { setting: ADDRESS });
    });

    it('offers no Open Settings for a refusal that names no setting, and no Data Installer advice', () => {
        render(renderDataInstallerFailure(refused(plain("The datapack library didn't accept your Adobe sign-in.")), jest.fn()));

        expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeInTheDocument();
        expect(screen.queryByText(/Data Installer/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });

    it('opens the missing setting from a not-set-up failure', () => {
        render(renderDataInstallerFailure(unconfigured(plain('No Data Installer address is set. Set it in Settings.'), ADDRESS), jest.fn()));

        expect(screen.getByText('Datapacks Not Set Up')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
        expect(webviewClient.postMessage).toHaveBeenCalledWith('open-setting', { setting: ADDRESS });
    });
});

describe('renderDataInstallerFailure, the one list', () => {
    it.each([
        ['a refused sign-in', refused(plain('The store refused the sign-in.'))],
        ['an unusable address', unconfigured(plain('The store has no usable address.'))],
        ['anything else', { message: plain('The store is down.'), code: ErrorCode.UNKNOWN }],
    ])('titles %s as datapacks being unavailable, with its own message and no Data Installer advice', (_name, failure) => {
        render(renderDataInstallerFailure(failure, jest.fn(), { unreachableTitle: TITLE }));

        expect(screen.getByText(TITLE)).toBeInTheDocument();
        expect(screen.getByText(failure.message)).toBeInTheDocument();
        expect(screen.queryByText(/Data Installer/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });

    it('still offers the sign-in, the one failure an SC can fix from here', () => {
        render(renderDataInstallerFailure({ message: plain('Sign in.'), code: ErrorCode.AUTH_REQUIRED }, jest.fn(), { unreachableTitle: TITLE }));

        expect(screen.getByRole('button', { name: 'Sign In with Adobe' })).toBeInTheDocument();
    });
});

/** Retry while a retry can help, Fix with AI once it cannot or two retries have not (PL-106). */
describe('renderDataInstallerFailure, Retry or Fix with AI', () => {
    beforeEach(() => jest.clearAllMocks());

    const down = { message: plain('The service did not answer.'), code: ErrorCode.UNKNOWN };

    it('offers Retry while a retry can help, and it runs the request again', () => {
        const onRetry = jest.fn();
        render(renderDataInstallerFailure({ ...down, retryable: true, retries: 1 }, onRetry));

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['a retry cannot help', { retryable: false }],
        ['two retries have not helped', { retryable: true, retries: 2 }],
    ])('offers Fix with AI when %s, opening the AI on the title and reason', (_name, extra) => {
        const onRetry = jest.fn();
        render(renderDataInstallerFailure({ ...down, ...extra }, onRetry));

        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Fix with AI' }));
        expect(webviewClient.postMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: "Couldn't Load Datapacks",
            reason: 'The service did not answer.',
        });
        expect(onRetry).not.toHaveBeenCalled();
    });

    it('names the surface title in the Fix with AI request when it has its own', () => {
        render(renderDataInstallerFailure({ ...down, retryable: false }, jest.fn(), { unreachableTitle: TITLE }));

        fireEvent.click(screen.getByRole('button', { name: 'Fix with AI' }));
        expect(webviewClient.postMessage).toHaveBeenCalledWith('fixOperationWithAi', expect.objectContaining({ failureTitle: TITLE }));
    });

    it('offers Fix with AI on a refused sign-in a retry cannot help', () => {
        render(renderDataInstallerFailure({ ...refused(plain('Refused.')), retryable: false }, jest.fn()));

        fireEvent.click(screen.getByRole('button', { name: 'Fix with AI' }));
        expect(webviewClient.postMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: 'Sign-In Not Accepted',
            reason: 'Refused.',
        });
    });
});
