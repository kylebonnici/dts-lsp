import { Node } from '../../../../context/node';

export function dtNodeHasPropRaw(
	node: Node | undefined,
	prop: string,
): boolean | undefined {
	if (!node) return;

	return !!node.properties.find((p) => p.name === prop);
}
