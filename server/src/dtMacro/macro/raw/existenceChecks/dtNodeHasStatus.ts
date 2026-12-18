import { Node } from '../../../../context/node';

export function dtNodeHasStatusRaw(
	node: Node | undefined,
	status: string,
): boolean | undefined {
	if (!node) return;

	if (status === 'okay') {
		return !node.disabled;
	}

	const compatProp = node.properties.find((p) => p.name === 'status');

	return compatProp?.ast.quickValues?.at(0) === status;
}
