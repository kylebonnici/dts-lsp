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

	if (status === 'okay') {
		return !node.disabled;
	}

	return compatProp.ast.quickValues?.at(0) === status;
}
