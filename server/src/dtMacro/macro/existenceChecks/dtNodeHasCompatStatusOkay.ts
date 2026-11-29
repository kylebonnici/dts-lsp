import { ResolveMacroRequest } from '../../helpers';
import { Node } from '../../../context/node';
import { dtNodeHasCompatRaw } from '../raw/existenceChecks/dtNodeHasCompat';
import { dtNodeHasStatusRaw } from '../raw/existenceChecks/dtNodeHasStatus';

export async function dtNodeHasCompatStatusOkay(
	{ macro, context, document, position }: ResolveMacroRequest,
	dtMacroToNode: (req: ResolveMacroRequest) => Promise<Node | undefined>,
): Promise<boolean | undefined> {
	if (
		macro.macro !== 'DT_HAS_COMPAT_STATUS_OKAY' ||
		macro.args?.length !== 2
	) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	const compat = macro.args[1].macro;
	return dtNodeHasCompatRaw(node, compat) && dtNodeHasStatusRaw(node, 'okay');
}
