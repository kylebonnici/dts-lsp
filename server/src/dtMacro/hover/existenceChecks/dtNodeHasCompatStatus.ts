import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtNodeHasCompatStatus } from '../../macro/existenceChecks/dtNodeHasCompatStatus';
import { dtMacroToNode } from '../../macro/dtMacroToNode';

export async function dtNodeHasCompatStatusHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNodeHasCompatStatus(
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
