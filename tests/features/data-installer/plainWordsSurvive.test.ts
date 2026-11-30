/**
 * PL-124 slice 2a's proof: a sentence the data installer marked plain where it is written survives
 * both translators word for word, whatever raw text it carries, and never becomes "Demo Builder
 * couldn't tell what went wrong." Every error class the slice built on `PlainError` is here, so a
 * class that stops carrying its sentence fails by name.
 */

import { COULDNT_TELL, plain, plainFailure, PlainError, type PlainText } from '@/core/utils/plainText';
import { plainFailure as installerPlainFailure } from '@/features/data-installer/plainFailure';
import { AcoExportError } from '@/features/data-installer/services/acoExport/acoStoreReads';
import { DatapackTransferError } from '@/features/data-installer/services/datapackTransfer';
import { DatapackZipError } from '@/features/data-installer/services/datapackZip';
import { InstallRecordError } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { InstallTargetError } from '@/features/data-installer/services/demoBuilderEngine/installTarget';
import { MissingNameError } from '@/features/data-installer/services/demoBuilderEngine/kindContext';
import { StoreChangesError } from '@/features/data-installer/services/demoBuilderEngine/storeAccess';
import { UrlKeyClashError } from '@/features/data-installer/services/demoBuilderEngine/urlKeyClashes';
import { WipeScopeError } from '@/features/data-installer/services/demoDataWipe/wipeReads';
import { CsvError } from '@/features/data-installer/services/exportPack/csvTable';
import { InstallerFormError } from '@/features/data-installer/services/installerForm';

const SAID = plain("The datapack's categories aren't in the shape Commerce takes.");
/** Raw text a translator would otherwise rewrite: a route and a status. */
const RAW = 'Commerce answered 400 for V1/categories: {"message":"bad"}';

const CLASSES: Array<[string, (said: PlainText, raw: string) => PlainError]> = [
    ['AcoExportError', (s, r) => new AcoExportError(s, r)],
    ['DatapackTransferError', (s, r) => new DatapackTransferError(s, false, r)],
    ['DatapackZipError', (s, r) => new DatapackZipError(s, r)],
    ['InstallRecordError', (s, r) => new InstallRecordError(s, r)],
    ['InstallTargetError', (s, r) => new InstallTargetError(s, r)],
    ['StoreChangesError', (s, r) => new StoreChangesError(s, r)],
    ['WipeScopeError', (s, r) => new WipeScopeError(s, r)],
    ['CsvError', (s, r) => new CsvError(s, r)],
    ['InstallerFormError', (s, r) => new InstallerFormError(s, r)],
    ['PlainError', (s, r) => new PlainError(s, r)],
];

describe('a marked sentence survives both translators word for word (PL-124 2a)', () => {
    it.each(CLASSES)('%s', (_name, make) => {
        const thrown = make(SAID, RAW);

        expect(plainFailure(thrown)).toBe(SAID);
        expect(installerPlainFailure(thrown, { kind: 'categories' })).toBe(SAID);
        expect(plainFailure(thrown)).not.toBe(COULDNT_TELL);
        // The raw text is kept for Debug Logs, not lost.
        expect(thrown.message).toBe(RAW);
    });

    it('MissingNameError, which takes its kind and name first', () => {
        const thrown = new MissingNameError('categories', 'racks', plain('Commerce has no category racks.'));

        expect(plainFailure(thrown)).toBe('Commerce has no category racks.');
        expect(installerPlainFailure(thrown)).toBe('Commerce has no category racks.');
    });

    it('UrlKeyClashError, which words itself from the clashes', () => {
        const thrown = new UrlKeyClashError([{ name: 'Racks', urlKey: 'racks', storeCategory: 'Shelving' }]);

        expect(plainFailure(thrown)).toBe(thrown.plain);
        expect(installerPlainFailure(thrown)).toBe(thrown.plain);
        expect(thrown.plain).toContain('Nothing was installed. Commerce would refuse one of the datapack');
    });

    it('CONTROL: the same raw text thrown as a plain Error is not kept word for word', () => {
        expect(plainFailure(new Error(RAW))).toBe(COULDNT_TELL);
        expect(installerPlainFailure(new Error(RAW))).not.toBe(RAW);
    });
});
