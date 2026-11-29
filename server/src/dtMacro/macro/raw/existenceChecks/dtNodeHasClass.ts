import { Node } from '../../../../context/node';

export function dtNodeHasClassRaw(
	node: Node | undefined,
	className: string,
): boolean | undefined {
	if (!node) return;

	return !!node.nodeType?.class?.includes(className);
}
