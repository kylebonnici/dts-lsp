import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtNumClassStatusOkay } from '../../macro/node/dtNumClassStatusOkay';

export async function dtNodeHasClassStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNumClassStatusOkay(resolveMacroRequest);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result ? '1' : '0',
		},
	};
}
