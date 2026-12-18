import { toCIdentifier } from 'src/dtMacro/helpers';
import { Node } from '../../../../context/node';

export function dtNodeHasCompatRaw(
	node: Node | undefined,
	compat: string,
): boolean | undefined {
	if (!node) return;
	const compatProp = node.properties.find((p) => p.name === 'compatible');
	if (!compatProp) {
		return false;
	}

	return compatProp.ast.quickValues?.some(
		(v) => typeof v === 'string' && toCIdentifier(v) === compat,
	);
}
