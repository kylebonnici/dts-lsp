import { ResolveMacroRequest } from '../../helpers';
import { Node } from '../../../context/node';
import { dtNodeHasStatusRaw } from '../raw/existenceChecks/dtNodeHasStatus';

export async function dtNodeHasStatusOkay(
	{ macro, context, document, position }: ResolveMacroRequest,
	dtMacroToNode: (req: ResolveMacroRequest) => Promise<Node | undefined>,
): Promise<boolean | undefined> {
	if (macro.macro !== 'DT_NODE_HAS_STATUS_OKAY' || macro.args?.length !== 1) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	return dtNodeHasStatusRaw(node, 'okay');
}
