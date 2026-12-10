/**
 * The inputs a creation is missing, named together (AI-97).
 *
 * An agent used to learn them one refusal at a time: the ids, then the Edge Delivery
 * inputs, then the ACCS endpoint, then the Adobe organization. All of them follow from
 * the stack id, so the first refusal names every one.
 *
 * One rule, two callers: `create_project` asks before it loads anything, so a whole
 * list comes back on the first call; the shared creation path (`createEds`) asks again
 * for the doors that reach it another way, with the endpoint already resolved.
 */

/** The Edge Delivery inputs every `eds-` stack needs. */
const EDS_INPUTS = ['repoName', 'daLiveOrg', 'daLiveSite'] as const;

/** How the missing organization is named: the tool that supplies it. */
export const ORG_INPUT = 'Adobe organization (select_org)';

/** A call's arguments, as the agent sent them. */
type Inputs = Record<string, unknown>;

/** The inputs a stack may need, as a creation's arguments carry them. */
export interface StackInputs {
    repoName?: string;
    daLiveOrg?: string;
    daLiveSite?: string;
    accsEndpoint?: string;
}

/** Is this input present (absent, empty or blank is not)? */
function given(inputs: object, key: string): boolean {
    const value: unknown = Reflect.get(inputs, key);
    return typeof value === 'string' ? value.trim() !== '' : Boolean(value);
}

/**
 * The inputs this stack needs that are missing. The ACCS endpoint is not asked for when
 * it may still arrive: an added demo or a colleague's link can name its own, which the
 * creation reads once the package is resolved.
 *
 * @param stack - the stack id
 * @param inputs - the creation's inputs
 * @param endpointMayArrive - true before the package is resolved, for an added demo or a link
 * @returns the missing input names, in the order the schema lists them
 */
export function missingStackInputs(
    stack: string,
    inputs: StackInputs,
    endpointMayArrive: boolean,
): string[] {
    if (!stack.startsWith('eds-')) return [];
    const missing: string[] = EDS_INPUTS.filter((key) => !given(inputs, key));
    if (stack.endsWith('-accs') && !given(inputs, 'accsEndpoint') && !endpointMayArrive) {
        missing.push('accsEndpoint');
    }
    return missing;
}

/**
 * Whether an Edge Delivery creation's inputs are all there, for the compiler: true exactly when
 * {@link missingStackInputs} names none of them.
 *
 * @param inputs - the creation's inputs
 * @returns whether repoName, daLiveOrg and daLiveSite are all given
 */
export function hasEdsInputs<T extends StackInputs>(
    inputs: T,
): inputs is T & Required<Pick<StackInputs, (typeof EDS_INPUTS)[number]>> {
    return EDS_INPUTS.every((key) => given(inputs, key));
}

/**
 * Every input a create_project call is missing.
 *
 * The organization is named only for a shipped package, which on ACCS deploys nothing, so the
 * creation would refuse it for exactly that. An added demo or a link may deploy, and then the
 * creation uses the machine's selection; that call is left to the creation.
 *
 * @param raw - the tool call's arguments, as the agent sent them
 * @param orgToChoose - whether the session still has to choose an Adobe organization; asked
 *   only for an ACCS stack, the one kind that records it
 * @returns the missing input names; empty when nothing is missing
 */
export async function missingCreateInputs(
    raw: unknown,
    orgToChoose: () => Promise<boolean>,
): Promise<string[]> {
    const args = (raw && typeof raw === 'object' ? raw : {}) as Inputs;
    const missing: string[] = [];
    if (!given(args, 'projectName')) missing.push('projectName');
    if (!given(args, 'package') && !given(args, 'link')) missing.push('package (or link)');
    const stack = given(args, 'stack') ? String(args.stack) : '';
    if (!stack) return [...missing, 'stack'];
    const addedDemo = given(args, 'link') || String(args.package ?? '').startsWith('added:');
    missing.push(...missingStackInputs(stack, args, addedDemo));
    // An ACCS project records its organization, as the wizard's Sign-in step does.
    if (stack.endsWith('-accs') && !addedDemo && (await orgToChoose())) missing.push(ORG_INPUT);
    return missing;
}

/**
 * The refusal that names them.
 *
 * @param missing - the missing input names
 * @returns the answer's fields
 */
export function missingInputsRefusal(missing: string[]): { error: string; missing: string[] } {
    return { error: `Missing inputs: ${missing.join(', ')}.`, missing };
}
