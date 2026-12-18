import { ResolveMacroRequest, toCIdentifier } from '../../helpers';
import { Node } from '../../../context/node';

export async function dtBindingCompatUpperToken(
	{ macro, context, document, position }: ResolveMacroRequest,
	dtMacroToNode: (req: ResolveMacroRequest) => Promise<Node | undefined>,
): Promise<string | undefined> {
	if (
		macro.macro !== 'DT_BINDING_COMPAT_UPPER_TOKEN' ||
		macro.args?.length !== 1
	) {
		return;
	}
	const node = await dtMacroToNode({
		document,
		macro: macro.args[0],
		context,
		position,
	});
	const compat = node?.nodeType?.zephyrBinding?.compatible;
	return compat && toCIdentifier(compat).toUpperCase();
}
