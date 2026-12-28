/*
 * Copyright 2025 Kyle Micallef Bonnici
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { CompletionItem, CompletionItemKind } from 'vscode-languageserver';
import { dtMacroToNode } from '../../..//dtMacro/macro/dtMacroToNode';
import { DTMacroInfo, ResolveMacroRequest, toCIdentifier } from '../../helpers';

export async function dtChildCompletions(
	{ document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	return (
		node?.nodes.map(
			(n) =>
				({
					label: toCIdentifier(n.fullName),
					kind: CompletionItemKind.Class,
					documentation: n.toMarkupContent(context.macros),
				}) satisfies CompletionItem,
		) ?? []
	);
}

export async function dtChildAddressCompletions(
	{ document, context, position }: ResolveMacroRequest,
	parentArgs: DTMacroInfo[],
): Promise<CompletionItem[]> {
	const node = await dtMacroToNode({
		document,
		macro: parentArgs[0],
		context,
		position,
	});

	return (
		node?.nodes
			.filter((n) => n.address?.length)
			.map((n) => {
				const intAddress =
					n.address
						?.map((a) => a?.toString().padStart(8, '0'))
						?.join('') ?? '';
				const hexAddress =
					n.address
						?.map((a) => a?.toString(16).padStart(8, '0'))
						?.join('') ?? '';
				return {
					label: `${intAddress} (0x${hexAddress})`,
					insertText: intAddress,
					kind: CompletionItemKind.Value,
					documentation: n.toMarkupContent(context.macros),
				} satisfies CompletionItem;
			}) ?? []
	);
}
