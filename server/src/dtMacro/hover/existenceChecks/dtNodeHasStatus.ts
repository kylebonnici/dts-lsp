import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtMacroToNode } from '../../macro/dtMacroToNode';
import { dtNodeHasStatus } from '../../macro/existenceChecks/dtNodeHasStatus';

export async function dtNodeHasStatusHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNodeHasStatus(resolveMacroRequest, dtMacroToNode);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result ? '1' : '0',
		},
	};
}
