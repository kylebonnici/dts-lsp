import { ResolveMacroRequest } from '../../helpers';
import { Node } from '../../../context/node';
import { dtNodeHasCompatRaw } from '../raw/existenceChecks/dtNodeHasCompat';
import { dtNodeHasStatusRaw } from '../raw/existenceChecks/dtNodeHasStatus';

export async function dtNodeHasCompatStatus(
	{ macro, context, document, position }: ResolveMacroRequest,
	dtMacroToNode: (req: ResolveMacroRequest) => Promise<Node | undefined>,
): Promise<boolean | undefined> {
	if (
		macro.macro !== 'DT_NODE_HAS_COMPAT_STATUS' ||
		macro.args?.length !== 3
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
	const status = macro.args[2].macro;
	return dtNodeHasCompatRaw(node, compat) && dtNodeHasStatusRaw(node, status);
}
