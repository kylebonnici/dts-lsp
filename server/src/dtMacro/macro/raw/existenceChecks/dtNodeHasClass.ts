import { toCIdentifier } from 'src/dtMacro/helpers';
import { Node } from '../../../../context/node';

export function dtNodeHasClassRaw(
	node: Node | undefined,
	className: string,
): boolean | undefined {
	if (!node) return;

	return !!node.nodeType?.class?.map(toCIdentifier).includes(className);
}
