import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtNodeHasCompatStatusOkay } from '../../macro/node/dtNodeHasCompatStatusOkay';
import { dtMacroToNode } from '../../macro/dtMacroToNode';

export async function dtNodeHasCompatStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNodeHasCompatStatusOkay(
		resolveMacroRequest,
		dtMacroToNode,
	);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result ? '1' : '0',
		},
	};
}
