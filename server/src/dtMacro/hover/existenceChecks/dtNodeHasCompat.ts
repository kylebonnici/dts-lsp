import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtNodeHasCompat } from '../../macro/existenceChecks/dtNodeHasCompat';
import { dtMacroToNode } from '../../macro/dtMacroToNode';

export async function dtNodeHasCompatHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNodeHasCompat(resolveMacroRequest, dtMacroToNode);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result ? '1' : '0',
		},
	};
}
