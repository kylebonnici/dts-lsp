import { Node } from '../../../../context/node';

export function dtNodeHasStatusRaw(
	node: Node | undefined,
	status: string,
): boolean | undefined {
	if (!node) return;
	const compatProp = node.properties.find((p) => p.name === 'status');
	if (!compatProp) {
		return false;
	}

	return compatProp.ast.quickValues?.at(0) === status;
}
