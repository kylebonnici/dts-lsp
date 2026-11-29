import { Hover, MarkupKind } from 'vscode-languageserver-types';
import { ResolveMacroRequest } from '../../../dtMacro/helpers';
import { dtMacroToNode } from '../../../dtMacro/macro/dtMacroToNode';
import { dtNodeExists } from '../../../dtMacro/macro/node/dtNodeExists';

export async function dtNodeExistsHover(
	resolveMacroRequest: ResolveMacroRequest,
): Promise<Hover | undefined> {
	const node = await dtNodeExists(resolveMacroRequest, dtMacroToNode);

	if (node === undefined) {
		return;
	}

	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: !!node ? '1' : '0',
		},
	};
}
