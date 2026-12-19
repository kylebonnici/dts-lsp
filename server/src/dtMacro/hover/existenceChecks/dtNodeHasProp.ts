import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtMacroToNode } from '../../macro/dtMacroToNode';
import { dtNodeHasProp } from '../../macro/existenceChecks/dtNodeHasProp';

export async function dtNodeHasPropHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const node = await dtNodeHasProp(resolveMacroRequest, dtMacroToNode);

	if (node === undefined) {
		return;
	}

	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: !!node ? '1' : '0',
		},
	};
}
