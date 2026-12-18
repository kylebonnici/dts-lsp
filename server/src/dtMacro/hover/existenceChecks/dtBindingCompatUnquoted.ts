import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtMacroToNode } from '../../macro/dtMacroToNode';
import { dtBindingCompatUnquoted } from '../../macro/existenceChecks/dtBindingCompatUnquoted';

export async function dtBindingCompatUnquotedHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtBindingCompatUnquoted(
		resolveMacroRequest,
		dtMacroToNode,
	);
	if (result === undefined) return;
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: result,
		},
	};
}
