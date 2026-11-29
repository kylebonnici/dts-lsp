import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtHasCompatStatusOkay } from '../../macro/node/dtHasCompatStatusOkay';

export async function dtHasCompatStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtHasCompatStatusOkay(resolveMacroRequest);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result.toString(),
		},
	};
}
