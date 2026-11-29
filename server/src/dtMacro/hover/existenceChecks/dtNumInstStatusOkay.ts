import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtNumInstStatusOkay } from '../../macro/existenceChecks/dtNumInstStatusOkay';

export async function dtNumInstStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNumInstStatusOkay(resolveMacroRequest);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result.toString(),
		},
	};
}
