import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtMacroToNode } from '../../macro/dtMacroToNode';
import { dtNodeHasStatusOkay } from '../../macro/existenceChecks/dtNodeHasStatusOkay';

export async function dtNodeHasStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNodeHasStatusOkay(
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
