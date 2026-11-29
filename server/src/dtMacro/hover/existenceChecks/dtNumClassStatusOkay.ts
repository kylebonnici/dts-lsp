import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtNumClassStatusOkay } from '../../macro/existenceChecks/dtNumClassStatusOkay';

export async function dtNumClassStatusOkayHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtNumClassStatusOkay(resolveMacroRequest);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result.toString(),
		},
	};
}
