import { Node } from '../../../../context/node';

export async function dtNodeHasClassRaw(
	node: Node | undefined,
	className: string,
): Promise<boolean | undefined> {
	if (!node) return;

	return !!node.nodeType?.class?.includes(className);
}
