import { Node } from '../../../../context/node';

export async function dtNodeHasStatusRaw(
	node: Node | undefined,
	status: string,
): Promise<boolean | undefined> {
	if (!node) return;
	const compatProp = node.properties.find((p) => p.name === 'status');
	if (!compatProp) {
		return false;
	}

	return compatProp.ast.quickValues?.at(0) === status;
}
