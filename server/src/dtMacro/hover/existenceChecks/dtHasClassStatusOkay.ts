import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtHasClassStatusOkay } from '../../macro/existenceChecks/dtHasClassStatusOkay';

export async function dtHasClassStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtHasClassStatusOkay(resolveMacroRequest);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result.toString(),
		},
	};
}
