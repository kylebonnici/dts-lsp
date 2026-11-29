import { Node } from '../../../context/node';
import { ResolveMacroRequest } from '../../helpers';

export async function dtNodeExists(
	{ document, macro, context, position }: ResolveMacroRequest,
	dtMacroToNode: (
		resolveMacroRequest: ResolveMacroRequest,
	) => Promise<Node | undefined>,
) {
	if (macro.macro !== 'DT_NODE_EXISTS' || macro.args?.length !== 1) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	return node;
}
