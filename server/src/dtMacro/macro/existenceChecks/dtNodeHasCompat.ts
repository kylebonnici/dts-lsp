import { ResolveMacroRequest } from '../../helpers';
import { Node } from '../../../context/node';
import { dtNodeHasCompatRaw } from '../raw/existenceChecks/dtNodeHasCompat';

export async function dtNodeHasCompat(
	{ macro, context, document, position }: ResolveMacroRequest,
	dtMacroToNode: (req: ResolveMacroRequest) => Promise<Node | undefined>,
): Promise<boolean | undefined> {
	if (macro.macro !== 'DT_NODE_HAS_COMPAT' || macro.args?.length !== 2) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	const compat = macro.args[1].macro;
	return dtNodeHasCompatRaw(node, compat);
}
