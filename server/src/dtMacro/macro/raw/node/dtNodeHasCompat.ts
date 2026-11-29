import { Node } from '../../../../context/node';

export async function dtNodeHasCompatRaw(
	node: Node | undefined,
	compat: string,
): Promise<boolean | undefined> {
	if (!node) return;
	const compatProp = node.properties.find((p) => p.name === 'compatible');
	if (!compatProp) {
		return false;
	}

	return compatProp.ast.quickValues?.some((v) => v === compat);
}
