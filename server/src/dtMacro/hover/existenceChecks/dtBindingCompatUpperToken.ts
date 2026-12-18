import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../helpers';
import { dtMacroToNode } from '../../macro/dtMacroToNode';
import { dtBindingCompatUpperToken } from '../../macro/existenceChecks/dtBindingCompatUpperToken';

export async function dtBindingCompatUpperTokenHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const result = await dtBindingCompatUpperToken(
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
