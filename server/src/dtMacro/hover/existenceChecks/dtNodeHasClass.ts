import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtMacroToNode } from '../../macro/dtMacroToNode';
import { dtNodeHasClass } from '../../macro/existenceChecks/dtNodeHasClass';

export async function dtNodeHasClassHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNodeHasClass(resolveMacroRequest, dtMacroToNode);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result ? '1' : '0',
		},
	};
}
