import { Node } from '../../../context/node';
import { ResolveMacroRequest } from '../../helpers';
import { dtNodeHasPropRaw } from '../raw/existenceChecks/dtNodeHasProp';

export async function dtNodeHasProp(
	{ document, macro, context, position }: ResolveMacroRequest,
	dtMacroToNode: (
		resolveMacroRequest: ResolveMacroRequest,
	) => Promise<Node | undefined>,
) {
	if (macro.macro !== 'DT_NODE_HAS_PROP' || macro.args?.length !== 2) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	return dtNodeHasPropRaw(node, macro.args[1].macro);
}
