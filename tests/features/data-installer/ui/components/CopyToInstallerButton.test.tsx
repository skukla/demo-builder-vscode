/**
 * "Copy to the Data Installer": one request carrying the pack name back as the
 * confirmation, then that the whole pack landed, or which types did not. Import sits
 * beside it in the flyout (`PackActions`): Demo Builder installs a library pack where it is.
 */

import '../../../../helpers/webviewClientMock';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { press, settle } from '../../../../helpers/reactSettle';

// Below the mock import on purpose — see webview-test-authoring §3.
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { CopyToInstallerButton } from '@/features/data-installer/ui/components/CopyToInstallerButton';

const mockRequest = webviewClient.request as jest.Mock;
const ID = { name: 'tailspin', version: 'v1' };

function answer(response: unknown): void {
    mockRequest.mockReset();
    mockRequest.mockResolvedValue(response);
}

async function copyIt() {
    render(<CopyToInstallerButton id={ID} />);
    await press(screen.getByRole('button', { name: 'Copy to the Data Installer' }));
    await settle();
}

it('says the copy is shared and permanent before anything is sent', () => {
    answer({ success: true, data: { stored: [], failed: [] } });
    render(<CopyToInstallerButton id={ID} />);

    expect(screen.getByText(/Other teams will see tailspin/)).toBeInTheDocument();
    expect(screen.getByText(/cannot be removed from here/)).toBeInTheDocument();
    expect(mockRequest).not.toHaveBeenCalled();
});

it('sends the pack with its name back, then says it landed', async () => {
    answer({ success: true, data: { stored: ['categories', 'customer_groups'], failed: [] } });

    await copyIt();

    expect(mockRequest.mock.calls[0].slice(0, 2)).toEqual([
        'copy-library-datapack-to-installer',
        { datapackName: 'tailspin', version: 'v1', confirmName: 'tailspin' },
    ]);
    expect(screen.getByText('Copied into the Data Installer.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
});

// PL-124 slice 5: why in plain words, never the store's own (they go to the log).
it('names what did not land, and why in plain words, when part of the pack did not', async () => {
    answer({
        success: true,
        data: {
            stored: ['categories'],
            failed: [
                {
                    dataType: 'products',
                    reason: 'products: too large to send in one request',
                    shown: "It's too large to send in one request.",
                },
                { dataType: 'customers', reason: 'customers: the library refused it (HTTP 500)' },
                // A known cause says itself, as on the Add File window (the shared `storeRefusal`).
                { dataType: 'companies', reason: 'companies: socket hang up' },
                { dataType: 'coupons', reason: '' },
            ],
        },
    });

    await copyIt();

    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.getByText(/Copied 1 of 5 data types\. Not copied:/)).toBeInTheDocument();
    expect(screen.getByText(/Companies: No answer came in time\./)).toBeInTheDocument();
    expect(screen.getByText(/Coupons: The Data Installer didn't take it\./)).toBeInTheDocument();
    expect(
        screen.getByText(/Products: It's too large to send in one request\./)
    ).toBeInTheDocument();
    expect(screen.getByText(/Customers: The Data Installer didn't take it\./)).toBeInTheDocument();
    expect(screen.queryByText(/HTTP 500|products: too large/)).toBeNull();
});

// DI-29: the handler answers `success: false` when nothing was stored, with each reason still in `data`.
it('names every data type and why when none was copied, and keeps the button', async () => {
    answer({
        success: false,
        error: 'No data type could be copied.',
        data: {
            stored: [],
            failed: [
                { dataType: 'products', reason: 'products: too big', shown: "It's too large to send in one request." },
                { dataType: 'customers', reason: 'customers: the library refused it (HTTP 500)' },
            ],
        },
    });

    await copyIt();

    expect(
        screen.getByText(
            "It was not copied: No data type could be copied. Products: It's too large to send in one request. " +
                "Customers: The Data Installer didn't take it."
        )
    ).toBeInTheDocument();
    expect(screen.queryByText(/HTTP 500|too big/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy to the Data Installer' })).toBeInTheDocument();
});

it('a refusal whose data names no data type says only the refusal', async () => {
    answer({ success: false, error: 'Type the name to copy it.', data: { sharedCatalog: true } });

    await copyIt();

    expect(screen.getByText('It was not copied: Type the name to copy it.')).toBeInTheDocument();
});

it('shows a refusal in the handler words and keeps the button', async () => {
    answer({ success: false, error: 'tailspin@v1 already exists in that store.' });

    await copyIt();

    expect(
        screen.getByText('It was not copied: tailspin@v1 already exists in that store.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy to the Data Installer' })).toBeInTheDocument();
});
